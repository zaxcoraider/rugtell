// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IPonsCurve} from "../interfaces/IPonsCurve.sol";
import {IPoolManagerMinimal, IUnlockCallback, PoolKey, SwapParams} from "../interfaces/IPoolManagerMinimal.sol";

/// @title RugtellExecutor — "the hands" (lives on Robinhood Chain).
/// @notice Users register an exit rule for a Pons V2 token and approve the token to this contract.
///         When RugtellReactive (on Reactive Network) sees insiders dumping, it calls `exit()` through the
///         Reactive callback proxy, and this contract sells each user's tokens and sends the ETH straight to them.
/// @dev Non-custodial: tokens are pulled from the user only inside the exit transaction and sold in the same call.
contract RugtellExecutor is AbstractCallback, ReentrancyGuard, IUnlockCallback {
    using SafeERC20 for IERC20;

    // ── Config ───────────────────────────────────────────────────────────────────
    uint16 public constant MAX_TRIGGER_BPS = 5_000; // trigger at most at 50% of supply sold by insiders
    uint24 public constant V4_FEE = 0; // Pons V2 pools: fee 0 (hook takes fees)
    int24 public constant V4_TICK_SPACING = 200;
    uint160 internal constant MAX_SQRT_PRICE_MINUS_ONE = 1461446703485210103287273052203988822378723970341;

    address public immutable PONS_FACTORY;
    IPoolManagerMinimal public immutable POOL_MANAGER;
    address public immutable MEME_HOOK;

    // ── State ────────────────────────────────────────────────────────────────────
    struct Watch {
        bool active;
        uint16 triggerBps; // insider cumulative sells as bps of total supply (100 = 1%)
        uint256 minOutPerToken; // floor: wei of ETH per 1e18 tokens (0 = no floor)
    }

    mapping(address user => mapping(address token => Watch)) public watches;
    mapping(address token => address curve) public curveOf;

    // ── Events (RugtellReactive subscribes to the first three) ───────────────────
    event WatchCreated(
        address indexed token, address indexed user, address curve, uint16 triggerBps, uint256 minOutPerToken
    );
    event WatchCancelled(address indexed token, address indexed user);
    event InsidersSeeded(address indexed token, address indexed user, address[] insiders);
    event Exited(
        address indexed user,
        address indexed token,
        uint256 amountIn,
        uint256 ethOut,
        uint8 reason,
        uint256 triggerTx,
        bool viaV4
    );
    event ExitSkipped(address indexed user, address indexed token, string why);
    /// @notice RugtellReactive listens for this to send the next batch of exits (keeps each react() small).
    event ExitBatchDone(address indexed token, uint256 users);
    event ExitFailed(address indexed user, address indexed token, bytes err);

    // ── Errors ───────────────────────────────────────────────────────────────────
    error BadCurve();
    error NotNativeQuote();
    error BadTrigger();
    error NoWatch();
    error OnlySelf();
    error OnlyPoolManager();
    error BelowFloor(uint256 out, uint256 minOut);
    error TooManyInsiders();

    constructor(
        IPayable callbackProxy,
        address rugtellReactive,
        address ponsFactory,
        address poolManager,
        address memeHook
    ) payable AbstractCallback(callbackProxy, rugtellReactive) {
        PONS_FACTORY = ponsFactory;
        POOL_MANAGER = IPoolManagerMinimal(poolManager);
        MEME_HOOK = memeHook;
    }

    // ── User actions ─────────────────────────────────────────────────────────────

    /// @notice Start watching `token`. Also call `token.approve(this, amount)` so Rugtell can sell on exit.
    /// @param curve The token's Pons V2 bonding curve.
    /// @param triggerBps Exit when insiders have sold this share of total supply (bps, 100 = 1%).
    /// @param minOutPerToken Price floor in wei of ETH per 1e18 tokens (0 = sell at any price).
    /// @param extraInsiders Optional extra insider wallets (only needed for tokens launched before Rugtell existed).
    function createWatch(
        address token,
        address curve,
        uint16 triggerBps,
        uint256 minOutPerToken,
        address[] calldata extraInsiders
    ) external {
        if (triggerBps == 0 || triggerBps > MAX_TRIGGER_BPS) revert BadTrigger();
        if (IPonsCurve(curve).token() != token || IPonsCurve(curve).factory() != PONS_FACTORY) revert BadCurve();
        if (!IPonsCurve(curve).isNativeQuote()) revert NotNativeQuote();
        if (extraInsiders.length > 32) revert TooManyInsiders();

        curveOf[token] = curve;
        watches[msg.sender][token] = Watch({active: true, triggerBps: triggerBps, minOutPerToken: minOutPerToken});
        emit WatchCreated(token, msg.sender, curve, triggerBps, minOutPerToken);
        if (extraInsiders.length > 0) emit InsidersSeeded(token, msg.sender, extraInsiders);
    }

    /// @notice Stop watching `token`. (Also revoke the approval in your wallet if you like.)
    function cancelWatch(address token) external {
        if (!watches[msg.sender][token].active) revert NoWatch();
        delete watches[msg.sender][token];
        emit WatchCancelled(token, msg.sender);
    }

    // ── Reactive callback ────────────────────────────────────────────────────────

    /// @notice Called by the Reactive callback proxy. `rvm` is injected by Reactive and must be our reactive contract.
    function exit(address rvm, address token, address[] calldata users, uint8 reason, uint256 triggerTx)
        external
        onlyServiceProvider
        onlyCallbackSender(rvm)
        nonReentrant
    {
        for (uint256 i = 0; i < users.length; i++) {
            _exitOne(users[i], token, reason, triggerTx);
        }
        emit ExitBatchDone(token, users.length);
    }

    function _exitOne(address user, address token, uint8 reason, uint256 triggerTx) internal {
        Watch memory w = watches[user][token];
        if (!w.active) {
            emit ExitSkipped(user, token, "no active watch");
            return;
        }
        delete watches[user][token]; // one-shot: never sells twice

        uint256 bal = IERC20(token).balanceOf(user);
        uint256 allow = IERC20(token).allowance(user, address(this));
        uint256 amount = bal < allow ? bal : allow;
        if (amount == 0) {
            emit ExitSkipped(user, token, "nothing to sell");
            return;
        }

        try this.sellFor(user, token, amount, w.minOutPerToken) returns (uint256 out, bool viaV4) {
            emit Exited(user, token, amount, out, reason, triggerTx, viaV4);
        } catch (bytes memory err) {
            emit ExitFailed(user, token, err);
        }
    }

    /// @dev External so that a failing sale can be caught per user. Only callable by this contract.
    function sellFor(address user, address token, uint256 amount, uint256 minOutPerToken)
        external
        returns (uint256 out, bool viaV4)
    {
        if (msg.sender != address(this)) revert OnlySelf();

        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(user, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - before; // fee-on-transfer safe

        uint256 minOut = (received * minOutPerToken) / 1e18;
        uint256 ethBefore = user.balance;

        address curve = curveOf[token];
        if (!IPonsCurve(curve).graduated()) {
            IERC20(token).forceApprove(curve, received);
            IPonsCurve(curve).sell(received, minOut, user);
        } else {
            viaV4 = true;
            POOL_MANAGER.unlock(abi.encode(token, received, user));
        }

        // never keep tokens: anything not sold goes back to the user
        uint256 left = IERC20(token).balanceOf(address(this)) - before;
        if (left > 0) IERC20(token).safeTransfer(user, left);

        out = user.balance - ethBefore;
        if (out < minOut) revert BelowFloor(out, minOut);
    }

    /// @inheritdoc IUnlockCallback
    /// @dev Sells `amountIn` of `token` (currency1) for native ETH (currency0) on the Pons V2 V4 pool.
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(POOL_MANAGER)) revert OnlyPoolManager();
        (address token, uint256 amountIn, address recipient) = abi.decode(data, (address, uint256, address));

        PoolKey memory key = poolKeyFor(token);
        int256 delta = POOL_MANAGER.swap(
            key,
            SwapParams({
                zeroForOne: false, amountSpecified: -int256(amountIn), sqrtPriceLimitX96: MAX_SQRT_PRICE_MINUS_ONE
            }),
            ""
        );
        int128 amount0 = int128(delta >> 128); // ETH, positive = owed to us
        int128 amount1 = int128(delta); // token, negative = we owe

        // pay the tokens we owe
        uint256 owed = uint256(uint128(-amount1));
        POOL_MANAGER.sync(token);
        IERC20(token).safeTransfer(address(POOL_MANAGER), owed);
        POOL_MANAGER.settle();

        // take the ETH straight to the user
        uint256 ethOut = uint256(uint128(amount0));
        POOL_MANAGER.take(address(0), recipient, ethOut);
        return abi.encode(ethOut);
    }

    /// @notice The Pons V2 pool key for `token` after graduation: ETH/token, fee 0, tick spacing 200, meme hook.
    /// @dev Verified 2026-11-28: computed poolId matched the on-chain Initialize event for token 0xa5af…3a16.
    function poolKeyFor(address token) public view returns (PoolKey memory) {
        return
            PoolKey({
                currency0: address(0), currency1: token, fee: V4_FEE, tickSpacing: V4_TICK_SPACING, hooks: MEME_HOOK
            });
    }

    /// @notice Anyone can pay off this contract's callback debt from its ETH balance.
    function coverDebt() external {
        _coverDebt();
    }
}
