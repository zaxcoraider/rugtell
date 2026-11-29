// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractReactive} from "reactive-lib/base/AbstractReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {RugtellEvents as E} from "../libraries/RugtellEvents.sol";

/// @title RugtellReactive — "the brain" (lives on Reactive Network).
/// @notice 1. Learns every Pons V2 launch's insiders on-chain: the creator + every wallet the creator exempted
///            from the snipe tax (the pattern behind the $18.43M Robinhood Chain rug ring).
///         2. When someone watches a token, subscribes to that token's transfers.
///         3. Follows insiders: tokens sent to a fresh wallet make that wallet an insider too ("taint").
///         4. Counts insider sales (transfers into the curve / V4 PoolManager / known routers). When a user's
///            trigger is crossed — or the creator sells — asks RugtellExecutor to sell that user's tokens.
contract RugtellReactive is AbstractReactive {
    // ── Limits (keep every react() well under the 900k gas cap) ──────────────────
    uint256 public constant SUPPLY = 1e27; // Pons V2 tokens: fixed 1,000,000,000 × 1e18
    uint256 public constant CREATOR_DUST_BPS = 5; // a creator sale ≥ 0.05% of supply fires everyone
    uint256 public constant MAX_INSIDERS = 64;
    uint256 public constant MAX_WATCHERS = 50;
    uint256 public constant USERS_PER_CALLBACK = 4;
    uint256 public constant MAX_USERS_PER_REACT = 8; // 2 callbacks; the rest continue on ExitBatchDone
    /// @dev Omni-safe flat limit. Measured on a Robinhood mainnet fork: 4 users = 468k gas (curve) / 553k (V4).
    uint64 public constant CALLBACK_GAS = 1_000_000;

    uint256 public immutable CHAIN; // origin + destination chain (Robinhood 4663, or Base Sepolia for rehearsal)
    address public immutable EXECUTOR;
    address public immutable FACTORY;
    address public immutable POOL_MANAGER;
    address public owner;

    // ── State ────────────────────────────────────────────────────────────────────
    struct TokenState {
        address curve;
        address creator;
        bool subscribed;
        bool creatorDumped; // once the creator dumps, every watcher exits
        uint16 insiderCount;
        uint16 activeWatchers;
        uint256 insiderSold;
        uint256 lastTriggerTx; // origin tx of the latest insider sale (for latency + continuation)
    }

    struct Watcher {
        address user;
        uint16 triggerBps;
        bool done; // fired or cancelled
    }

    mapping(address token => TokenState) public tokens;
    mapping(address curve => address token) public tokenOfCurve;
    mapping(address token => mapping(address wallet => bool)) public isInsider;
    mapping(address token => address[]) internal _insiders;
    mapping(address curve => address[]) internal _exemptBuffer; // exempt wallets seen before TokenLaunched
    mapping(address token => Watcher[]) internal _watchers;
    mapping(address token => mapping(address user => uint256 indexPlusOne)) internal _watcherIdx;
    mapping(address => bool) public isRouterSink;

    // ── Events (on Reactive Network; for dashboards + debugging) ─────────────────
    event Launch(address indexed token, address indexed curve, address indexed creator);
    event InsiderAdded(address indexed token, address indexed wallet, uint8 source); // 1 creator, 2 exempt, 3 taint, 4 seeded
    event InsiderSale(address indexed token, address indexed insider, uint256 amount, uint256 totalSoldBps);
    event ExitRequested(address indexed token, uint8 reason, uint256 users, uint256 triggerTx);
    event TokenSubscribed(address indexed token, bool on);

    error NotOwner();

    constructor(uint256 chain, address executor, address factory, address poolManager) payable {
        CHAIN = chain;
        EXECUTOR = executor;
        FACTORY = factory;
        POOL_MANAGER = poolManager;
        owner = msg.sender;

        SYSTEM.subscribe(chain, factory, E.PONS_TOKEN_LAUNCHED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(
            chain, address(0), E.PONS_SNIPE_TAX_EXEMPTED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        SYSTEM.subscribe(chain, executor, E.WATCH_CREATED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(chain, executor, E.WATCH_CANCELLED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(chain, executor, E.INSIDERS_SEEDED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(chain, executor, E.EXIT_BATCH_DONE, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    // ── Admin ────────────────────────────────────────────────────────────────────

    /// @notice Mark an address as a sell path (e.g. Universal Router, a popular trading bot).
    function setRouterSink(address router, bool on) external {
        if (msg.sender != owner) revert NotOwner();
        isRouterSink[router] = on;
    }

    function transferOwnership(address next) external {
        if (msg.sender != owner) revert NotOwner();
        owner = next;
    }

    function coverDebt() external {
        _coverDebt();
    }

    // ── React ────────────────────────────────────────────────────────────────────

    function react(LogRecord calldata log) external onlySystem {
        if (log.chainId != CHAIN) return;
        address src = log.contractAddress;
        uint256 t0 = log.topic0;

        if (t0 == E.TRANSFER) {
            _onTransfer(src, _addr(log.topic1), _addr(log.topic2), abi.decode(log.data, (uint256)), log.txHash);
        } else if (t0 == E.PONS_SNIPE_TAX_EXEMPTED) {
            _onExempt(src, _addr(log.topic1));
        } else if (src == FACTORY && t0 == E.PONS_TOKEN_LAUNCHED) {
            _onLaunch(_addr(log.topic1), _addr(log.topic2), _addr(log.topic3));
        } else if (src == EXECUTOR) {
            if (t0 == E.WATCH_CREATED) {
                (address curve, uint16 bps,) = abi.decode(log.data, (address, uint16, uint256));
                _onWatch(_addr(log.topic1), _addr(log.topic2), curve, bps);
            } else if (t0 == E.WATCH_CANCELLED) {
                _onCancel(_addr(log.topic1), _addr(log.topic2));
            } else if (t0 == E.EXIT_BATCH_DONE) {
                address token = _addr(log.topic1);
                TokenState storage s = tokens[token];
                if (s.activeWatchers > 0) _fire(token, (s.insiderSold * 10_000) / SUPPLY);
            } else if (t0 == E.INSIDERS_SEEDED) {
                address token = _addr(log.topic1);
                address[] memory list = abi.decode(log.data, (address[]));
                for (uint256 i = 0; i < list.length; i++) {
                    _addInsider(token, list[i], 4);
                }
            }
        }
    }

    // ── Handlers ─────────────────────────────────────────────────────────────────

    function _onLaunch(address token, address curve, address creator) internal {
        TokenState storage s = tokens[token];
        s.curve = curve;
        s.creator = creator;
        tokenOfCurve[curve] = token;
        emit Launch(token, curve, creator);
        _addInsider(token, creator, 1);

        address[] storage buf = _exemptBuffer[curve];
        for (uint256 i = 0; i < buf.length; i++) {
            _addInsider(token, buf[i], 2);
        }
        delete _exemptBuffer[curve];
    }

    function _onExempt(address curve, address wallet) internal {
        address token = tokenOfCurve[curve];
        if (token != address(0)) {
            _addInsider(token, wallet, 2);
        } else if (_exemptBuffer[curve].length < MAX_INSIDERS) {
            _exemptBuffer[curve].push(wallet);
        }
    }

    function _onWatch(address token, address user, address curve, uint16 bps) internal {
        TokenState storage s = tokens[token];
        if (s.curve == address(0)) {
            // launched before Rugtell was deployed: trust the executor-verified curve
            s.curve = curve;
            tokenOfCurve[curve] = token;
        }

        uint256 idx = _watcherIdx[token][user];
        if (idx == 0) {
            if (_watchers[token].length >= MAX_WATCHERS) return;
            _watchers[token].push(Watcher({user: user, triggerBps: bps, done: false}));
            _watcherIdx[token][user] = _watchers[token].length;
            s.activeWatchers++;
        } else {
            Watcher storage w = _watchers[token][idx - 1];
            if (w.done) s.activeWatchers++;
            w.triggerBps = bps;
            w.done = false;
        }

        if (!s.subscribed) _setSubscribed(token, true);
    }

    function _onCancel(address token, address user) internal {
        uint256 idx = _watcherIdx[token][user];
        if (idx == 0) return;
        Watcher storage w = _watchers[token][idx - 1];
        if (w.done) return;
        w.done = true;
        TokenState storage s = tokens[token];
        s.activeWatchers--;
        if (s.activeWatchers == 0 && s.subscribed) _setSubscribed(token, false);
    }

    function _onTransfer(address token, address from, address to, uint256 value, uint256 txHash) internal {
        TokenState storage s = tokens[token];
        if (!s.subscribed || !isInsider[token][from] || to == address(0)) return;

        if (to == s.curve || to == POOL_MANAGER || isRouterSink[to]) {
            s.insiderSold += value;
            uint256 soldBps = (s.insiderSold * 10_000) / SUPPLY;
            emit InsiderSale(token, from, value, soldBps);
            if (from == s.creator && value * 10_000 >= SUPPLY * CREATOR_DUST_BPS) s.creatorDumped = true;
            s.lastTriggerTx = txHash;
            _fire(token, soldBps);
        } else if (!isInsider[token][to] && to != EXECUTOR) {
            _addInsider(token, to, 3); // taint: insider moved tokens to a fresh wallet
        }
    }

    function _fire(address token, uint256 soldBps) internal {
        Watcher[] storage ws = _watchers[token];
        TokenState storage s = tokens[token];
        uint8 reason = s.creatorDumped ? E.REASON_CREATOR_SELL : E.REASON_INSIDER_SELL;
        uint256 txHash = s.lastTriggerTx;
        address[] memory batch = new address[](USERS_PER_CALLBACK);
        uint256 n;
        uint256 total;

        for (uint256 i = 0; i < ws.length && total < MAX_USERS_PER_REACT; i++) {
            Watcher storage w = ws[i];
            if (w.done) continue;
            if (reason != E.REASON_CREATOR_SELL && w.triggerBps > soldBps) continue;
            w.done = true;
            s.activeWatchers--;
            batch[n++] = w.user;
            total++;
            if (n == USERS_PER_CALLBACK) {
                _requestExit(token, batch, n, reason, txHash);
                n = 0;
            }
        }
        if (n > 0) _requestExit(token, batch, n, reason, txHash);
        if (total > 0) emit ExitRequested(token, reason, total, txHash);
        if (s.activeWatchers == 0 && s.subscribed) _setSubscribed(token, false);
    }

    function _requestExit(address token, address[] memory batch, uint256 n, uint8 reason, uint256 txHash) internal {
        address[] memory users = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            users[i] = batch[i];
        }
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: CHAIN,
                recipient: EXECUTOR,
                gasLimit: CALLBACK_GAS,
                payload: abi.encodeWithSignature(
                    "exit(address,address,address[],uint8,uint256)",
                    address(0), // replaced by Reactive with this contract's address
                    token,
                    users,
                    reason,
                    txHash
                )
            })
        );
    }

    // ── Helpers ──────────────────────────────────────────────────────────────────

    function _addInsider(address token, address wallet, uint8 source) internal {
        TokenState storage s = tokens[token];
        if (wallet == address(0) || isInsider[token][wallet] || s.insiderCount >= MAX_INSIDERS) return;
        if (wallet == s.curve || wallet == POOL_MANAGER || wallet == EXECUTOR || isRouterSink[wallet]) return;
        isInsider[token][wallet] = true;
        _insiders[token].push(wallet);
        s.insiderCount++;
        emit InsiderAdded(token, wallet, source);
    }

    function _setSubscribed(address token, bool on) internal {
        tokens[token].subscribed = on;
        if (on) {
            SYSTEM.subscribe(CHAIN, token, E.TRANSFER, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        } else {
            SYSTEM.unsubscribe(CHAIN, token, E.TRANSFER, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        }
        emit TokenSubscribed(token, on);
    }

    function _addr(uint256 topic) internal pure returns (address) {
        return address(uint160(topic));
    }

    // ── Views ────────────────────────────────────────────────────────────────────

    function insidersOf(address token) external view returns (address[] memory) {
        return _insiders[token];
    }

    function watchersOf(address token) external view returns (Watcher[] memory) {
        return _watchers[token];
    }
}
