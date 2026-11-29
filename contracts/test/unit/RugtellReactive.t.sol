// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {RugtellReactive} from "../../src/core/RugtellReactive.sol";
import {RugtellEvents as E} from "../../src/libraries/RugtellEvents.sol";
import {MockSystem} from "../mocks/MockSystem.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {AbstractPayer} from "reactive-lib/base/AbstractPayer.sol";

contract RugtellReactiveTest is Test {
    address constant SYS = 0x8888888888888888888888888888888888888888;
    uint256 constant CHAIN = 4663;
    uint256 constant SUPPLY = 1e27;

    address executor = makeAddr("executor");
    address factory = makeAddr("ponsFactory");
    address pm = makeAddr("poolManager");
    address token = makeAddr("token");
    address curve = makeAddr("curve");
    address creator = makeAddr("creator");
    address sniper1 = makeAddr("sniper1");
    address sniper2 = makeAddr("sniper2");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    MockSystem sys;
    RugtellReactive rc;

    function setUp() public {
        vm.etch(SYS, address(new MockSystem()).code);
        sys = MockSystem(payable(SYS));
        rc = new RugtellReactive(CHAIN, executor, factory, pm);
    }

    // ── log builders ─────────────────────────────────────────────────────────────

    function _log(address src, uint256 t0, uint256 t1, uint256 t2, uint256 t3, bytes memory data)
        internal
        pure
        returns (IReactive.LogRecord memory l)
    {
        l.chainId = CHAIN;
        l.contractAddress = src;
        l.topic0 = t0;
        l.topic1 = t1;
        l.topic2 = t2;
        l.topic3 = t3;
        l.data = data;
        l.txHash = 0x7777;
    }

    function _u(address a) internal pure returns (uint256) {
        return uint256(uint160(a));
    }

    function _react(IReactive.LogRecord memory l) internal {
        vm.prank(SYS);
        rc.react(l);
    }

    function _launch() internal {
        _react(_log(factory, E.PONS_TOKEN_LAUNCHED, _u(token), _u(curve), _u(creator), ""));
    }

    function _exempt(address wallet) internal {
        _react(_log(curve, E.PONS_SNIPE_TAX_EXEMPTED, _u(wallet), 0, 0, ""));
    }

    function _watch(address user, uint16 bps) internal {
        _react(_log(executor, E.WATCH_CREATED, _u(token), _u(user), 0, abi.encode(curve, bps, uint256(0))));
    }

    function _cancel(address user) internal {
        _react(_log(executor, E.WATCH_CANCELLED, _u(token), _u(user), 0, ""));
    }

    function _batchDone() internal {
        _react(_log(executor, E.EXIT_BATCH_DONE, _u(token), 0, 0, abi.encode(uint256(4))));
    }

    function _transfer(address from, address to, uint256 amount) internal {
        _react(_log(token, E.TRANSFER, _u(from), _u(to), 0, abi.encode(amount)));
    }

    function _pct(uint256 bps) internal pure returns (uint256) {
        return (SUPPLY * bps) / 10_000;
    }

    function _decodeExit(uint256 i) internal view returns (address token_, address[] memory users, uint8 reason) {
        ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(i);
        bytes memory p = cb.payload;
        bytes memory args = new bytes(p.length - 4);
        for (uint256 k = 0; k < args.length; k++) {
            args[k] = p[k + 4];
        }
        address first;
        (first, token_, users, reason,) = abi.decode(args, (address, address, address[], uint8, uint256));
        assertEq(first, address(0), "first arg must be address(0)");
        assertEq(cb.recipient, executor);
        assertEq(cb.chainId, CHAIN);
        assertEq(cb.gasLimit, 1_000_000);
    }

    // ── constructor / guards ─────────────────────────────────────────────────────

    function test_constructor_subscribes6() public view {
        assertEq(sys.subCount(), 6);
    }

    function test_react_onlySystem() public {
        IReactive.LogRecord memory l = _log(factory, E.PONS_TOKEN_LAUNCHED, _u(token), _u(curve), _u(creator), "");
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYS));
        rc.react(l);
    }

    function test_react_ignoresOtherChains() public {
        IReactive.LogRecord memory l = _log(factory, E.PONS_TOKEN_LAUNCHED, _u(token), _u(curve), _u(creator), "");
        l.chainId = 1;
        _react(l);
        assertFalse(rc.isInsider(token, creator));
    }

    // ── insider discovery ────────────────────────────────────────────────────────

    function test_launch_addsCreatorAsInsider() public {
        _launch();
        assertTrue(rc.isInsider(token, creator));
        (address c, address cr,,,,,,) = rc.tokens(token);
        assertEq(c, curve);
        assertEq(cr, creator);
    }

    function test_exempt_afterLaunch_addsInsider() public {
        _launch();
        _exempt(sniper1);
        assertTrue(rc.isInsider(token, sniper1));
    }

    function test_exempt_beforeLaunch_isBufferedThenAdded() public {
        _exempt(sniper1);
        _exempt(sniper2);
        assertFalse(rc.isInsider(token, sniper1));
        _launch();
        assertTrue(rc.isInsider(token, sniper1));
        assertTrue(rc.isInsider(token, sniper2));
        assertEq(rc.insidersOf(token).length, 3);
    }

    function test_insiderCap() public {
        _launch();
        for (uint256 i = 0; i < 100; i++) {
            _exempt(address(uint160(0x1000 + i)));
        }
        assertEq(rc.insidersOf(token).length, rc.MAX_INSIDERS());
    }

    function test_seededInsiders() public {
        address[] memory list = new address[](2);
        list[0] = sniper1;
        list[1] = sniper2;
        _react(_log(executor, E.INSIDERS_SEEDED, _u(token), _u(alice), 0, abi.encode(list)));
        assertTrue(rc.isInsider(token, sniper1));
        assertTrue(rc.isInsider(token, sniper2));
    }

    // ── watch / subscribe ────────────────────────────────────────────────────────

    function test_watch_subscribesTokenOnce() public {
        _launch();
        _watch(alice, 100);
        _watch(bob, 100);
        assertEq(sys.subCount(), 7);
        (,, bool subscribed,,, uint16 active,,) = rc.tokens(token);
        assertTrue(subscribed);
        assertEq(active, 2);
    }

    function test_cancel_lastWatcher_unsubscribes() public {
        _launch();
        _watch(alice, 100);
        _cancel(alice);
        assertEq(sys.subCount(), 6);
    }

    function test_transfers_ignoredWhenNotSubscribed() public {
        _launch();
        _transfer(creator, curve, _pct(100));
        (,,,,,, uint256 sold,) = rc.tokens(token);
        assertEq(sold, 0);
    }

    // ── triggers ─────────────────────────────────────────────────────────────────

    function test_insiderSell_belowTrigger_noExit() public {
        _launch();
        _exempt(sniper1);
        _watch(alice, 100); // 1%
        _transfer(sniper1, curve, _pct(50)); // 0.5%
        assertEq(sys.callbackCount(), 0);
    }

    function test_insiderSells_cumulative_crossTrigger_exits() public {
        _launch();
        _exempt(sniper1);
        _exempt(sniper2);
        _watch(alice, 100);
        _transfer(sniper1, curve, _pct(60));
        _transfer(sniper2, curve, _pct(60)); // total 1.2%
        assertEq(sys.callbackCount(), 1);
        (address t, address[] memory users, uint8 reason) = _decodeExit(0);
        assertEq(t, token);
        assertEq(users.length, 1);
        assertEq(users[0], alice);
        assertEq(reason, E.REASON_INSIDER_SELL);
    }

    function test_differentTriggers_fireInOrder() public {
        _launch();
        _exempt(sniper1);
        _watch(alice, 50); // 0.5%
        _watch(bob, 300); // 3%
        _transfer(sniper1, curve, _pct(100)); // 1%: alice only
        assertEq(sys.callbackCount(), 1);
        (, address[] memory u1,) = _decodeExit(0);
        assertEq(u1[0], alice);
        _transfer(sniper1, curve, _pct(250)); // 3.5%: bob
        assertEq(sys.callbackCount(), 2);
        (, address[] memory u2,) = _decodeExit(1);
        assertEq(u2[0], bob);
    }

    function test_creatorSell_firesEveryone() public {
        _launch();
        _watch(alice, 1000);
        _watch(bob, 5000);
        _transfer(creator, curve, _pct(10)); // 0.1% ≥ 0.05% dust
        assertEq(sys.callbackCount(), 1);
        (, address[] memory users, uint8 reason) = _decodeExit(0);
        assertEq(users.length, 2);
        assertEq(reason, E.REASON_CREATOR_SELL);
    }

    function test_creatorDust_doesNotFireEveryone() public {
        _launch();
        _watch(alice, 1000);
        _transfer(creator, curve, _pct(1)); // 0.01% < dust
        assertEq(sys.callbackCount(), 0);
    }

    function test_sellIntoPoolManager_counts() public {
        _launch();
        _exempt(sniper1);
        _watch(alice, 100);
        _transfer(sniper1, pm, _pct(150));
        assertEq(sys.callbackCount(), 1);
    }

    function test_sellViaRouterSink_counts() public {
        address router = makeAddr("universalRouter");
        rc.setRouterSink(router, true);
        _launch();
        _exempt(sniper1);
        _watch(alice, 100);
        _transfer(sniper1, router, _pct(150));
        assertEq(sys.callbackCount(), 1);
    }

    function test_nonInsiderSells_ignored() public {
        _launch();
        _watch(alice, 100);
        _transfer(carol, curve, _pct(2000));
        assertEq(sys.callbackCount(), 0);
    }

    function test_exitOnce_thenUnsubscribes() public {
        _launch();
        _exempt(sniper1);
        _watch(alice, 100);
        _transfer(sniper1, curve, _pct(200));
        _transfer(sniper1, curve, _pct(200));
        assertEq(sys.callbackCount(), 1, "must not fire twice");
        assertEq(sys.subCount(), 6, "token unsubscribed after all exits");
    }

    function test_cancelledWatcher_notExited() public {
        _launch();
        _exempt(sniper1);
        _watch(alice, 100);
        _watch(bob, 100);
        _cancel(alice);
        _transfer(sniper1, curve, _pct(200));
        (, address[] memory users,) = _decodeExit(0);
        assertEq(users.length, 1);
        assertEq(users[0], bob);
    }

    // ── taint ────────────────────────────────────────────────────────────────────

    function test_taint_freshWalletBecomesInsider_andItsSellCounts() public {
        address fresh = makeAddr("freshWallet");
        _launch();
        _exempt(sniper1);
        _watch(alice, 100);
        _transfer(sniper1, fresh, _pct(500)); // move, not a sell
        assertTrue(rc.isInsider(token, fresh));
        assertEq(sys.callbackCount(), 0);
        _transfer(fresh, curve, _pct(150)); // the fresh wallet dumps
        assertEq(sys.callbackCount(), 1);
    }

    function test_taint_neverMarksSinksOrExecutor() public {
        _launch();
        _watch(alice, 5000);
        _transfer(creator, executor, 1);
        assertFalse(rc.isInsider(token, executor));
    }

    // ── batching / gas ───────────────────────────────────────────────────────────

    function test_batching_10users_3callbacks() public {
        _launch();
        _exempt(sniper1);
        for (uint256 i = 0; i < 10; i++) {
            _watch(address(uint160(0xA000 + i)), 100);
        }
        _transfer(sniper1, curve, _pct(200));
        assertEq(sys.callbackCount(), 2, "first react: 8 users in 2 callbacks");
        _batchDone();
        assertEq(sys.callbackCount(), 3, "continuation sends the rest");
        (, address[] memory last,) = _decodeExit(2);
        assertEq(last.length, 2);
        _batchDone();
        assertEq(sys.callbackCount(), 3, "nothing left: no more callbacks");
    }

    function test_gas_worstCaseReact_under900k() public {
        _launch();
        for (uint256 i = 0; i < 63; i++) {
            _exempt(address(uint160(0x1000 + i)));
        }
        for (uint256 i = 0; i < 50; i++) {
            _watch(address(uint160(0xA000 + i)), 100);
        }
        IReactive.LogRecord memory l = _log(token, E.TRANSFER, _u(creator), _u(curve), 0, abi.encode(_pct(100)));
        vm.prank(SYS);
        uint256 g = gasleft();
        rc.react(l);
        uint256 used = g - gasleft();
        emit log_named_uint("worst-case react gas", used);
        assertLt(used, 900_000);
    }

    function test_creatorDump_continuationKeepsCreatorReason() public {
        _launch();
        for (uint256 i = 0; i < 12; i++) {
            _watch(address(uint160(0xB000 + i)), 5000);
        }
        _transfer(creator, curve, _pct(10));
        assertEq(sys.callbackCount(), 2);
        _batchDone();
        assertEq(sys.callbackCount(), 3);
        (, address[] memory u, uint8 reason) = _decodeExit(2);
        assertEq(u.length, 4);
        assertEq(reason, E.REASON_CREATOR_SELL);
    }

    function test_onlyOwner_setRouterSink() public {
        vm.prank(alice);
        vm.expectRevert(RugtellReactive.NotOwner.selector);
        rc.setRouterSink(alice, true);
    }

    function testFuzz_trigger(uint16 bps, uint256 sold) public {
        bps = uint16(bound(bps, 1, 5000));
        sold = bound(sold, 0, SUPPLY / 2);
        _launch();
        _exempt(sniper1);
        _watch(alice, bps);
        _transfer(sniper1, curve, sold);
        bool shouldFire = (sold * 10_000) / SUPPLY >= bps;
        assertEq(sys.callbackCount() == 1, shouldFire);
    }
}
