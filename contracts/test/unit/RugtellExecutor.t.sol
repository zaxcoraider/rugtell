// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {RugtellExecutor} from "../../src/core/RugtellExecutor.sol";
import {MockToken, MockCurve, MockPoolManager} from "../mocks/MockPons.sol";
import {PoolKey} from "../../src/interfaces/IPoolManagerMinimal.sol";
import {RugtellEvents as E} from "../../src/libraries/RugtellEvents.sol";
import {Vm} from "forge-std/Vm.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {AbstractPayer} from "reactive-lib/base/AbstractPayer.sol";
import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";

contract RugtellExecutorTest is Test {
    address proxy = makeAddr("proxy");
    address rvm = makeAddr("rugtellReactive");
    address factory = makeAddr("ponsFactory");
    address hook = makeAddr("memeHook");
    address creator = makeAddr("creator");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    MockToken token;
    MockCurve curve;
    MockPoolManager pm;
    RugtellExecutor ex;

    uint256 constant PRICE = 1e12; // 1e18 tokens = 0.000001 ETH
    uint256 constant AMT = 1_000_000e18;

    event Exited(
        address indexed user,
        address indexed token,
        uint256 amountIn,
        uint256 ethOut,
        uint8 reason,
        uint256 triggerTx,
        bool viaV4
    );

    function setUp() public {
        token = new MockToken();
        curve = new MockCurve{value: 100 ether}(address(token), factory, creator, PRICE);
        pm = new MockPoolManager{value: 100 ether}(PRICE / 2);
        ex = new RugtellExecutor(IPayable(payable(proxy)), rvm, factory, address(pm), hook);
        token.mint(alice, AMT);
        token.mint(bob, AMT);
    }

    function _watch(address user, uint16 bps, uint256 floor) internal {
        vm.startPrank(user);
        token.approve(address(ex), type(uint256).max);
        ex.createWatch(address(token), address(curve), bps, floor, new address[](0));
        vm.stopPrank();
    }

    function _exit(address[] memory users) internal {
        vm.prank(proxy);
        ex.exit(rvm, address(token), users, 1, 0xabc);
    }

    function _one(address u) internal pure returns (address[] memory a) {
        a = new address[](1);
        a[0] = u;
    }

    // ── createWatch ──────────────────────────────────────────────────────────────

    function test_createWatch_storesAndEmits() public {
        _watch(alice, 100, 0);
        (bool active, uint16 bps,) = ex.watches(alice, address(token));
        assertTrue(active);
        assertEq(bps, 100);
        assertEq(ex.curveOf(address(token)), address(curve));
    }

    function test_createWatch_rejectsWrongToken() public {
        MockToken other = new MockToken();
        vm.expectRevert(RugtellExecutor.BadCurve.selector);
        ex.createWatch(address(other), address(curve), 100, 0, new address[](0));
    }

    function test_createWatch_rejectsWrongFactory() public {
        MockCurve fake = new MockCurve(address(token), makeAddr("evilFactory"), creator, PRICE);
        vm.expectRevert(RugtellExecutor.BadCurve.selector);
        ex.createWatch(address(token), address(fake), 100, 0, new address[](0));
    }

    function test_createWatch_rejectsBadTrigger() public {
        vm.expectRevert(RugtellExecutor.BadTrigger.selector);
        ex.createWatch(address(token), address(curve), 0, 0, new address[](0));
        vm.expectRevert(RugtellExecutor.BadTrigger.selector);
        ex.createWatch(address(token), address(curve), 5001, 0, new address[](0));
    }

    function test_createWatch_rejectsNonNativeQuote() public {
        curve.setNativeQuote(false);
        vm.expectRevert(RugtellExecutor.NotNativeQuote.selector);
        ex.createWatch(address(token), address(curve), 100, 0, new address[](0));
    }

    function test_createWatch_rejectsTooManyInsiders() public {
        vm.expectRevert(RugtellExecutor.TooManyInsiders.selector);
        ex.createWatch(address(token), address(curve), 100, 0, new address[](33));
    }

    function test_cancelWatch() public {
        _watch(alice, 100, 0);
        vm.prank(alice);
        ex.cancelWatch(address(token));
        (bool active,,) = ex.watches(alice, address(token));
        assertFalse(active);
        vm.prank(alice);
        vm.expectRevert(RugtellExecutor.NoWatch.selector);
        ex.cancelWatch(address(token));
    }

    // ── exit guards ──────────────────────────────────────────────────────────────

    function test_exit_onlyProxy() public {
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), proxy));
        ex.exit(rvm, address(token), _one(alice), 1, 0);
    }

    function test_exit_onlyOurReactive() public {
        address evil = makeAddr("evil");
        vm.prank(proxy);
        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, evil, rvm));
        ex.exit(evil, address(token), _one(alice), 1, 0);
    }

    function test_sellFor_onlySelf() public {
        vm.expectRevert(RugtellExecutor.OnlySelf.selector);
        ex.sellFor(alice, address(token), 1, 0);
    }

    function test_unlockCallback_onlyPoolManager() public {
        vm.expectRevert(RugtellExecutor.OnlyPoolManager.selector);
        ex.unlockCallback(abi.encode(address(token), 1, alice));
    }

    // ── exit: curve path ─────────────────────────────────────────────────────────

    function test_exit_curve_sellsAllAndPaysUser() public {
        _watch(alice, 100, 0);
        uint256 ethBefore = alice.balance;
        vm.expectEmit(true, true, false, true);
        emit Exited(alice, address(token), AMT, (AMT * PRICE) / 1e18, 1, 0xabc, false);
        _exit(_one(alice));
        assertEq(token.balanceOf(alice), 0);
        assertEq(alice.balance - ethBefore, (AMT * PRICE) / 1e18);
        assertEq(token.balanceOf(address(ex)), 0, "executor must not keep tokens");
        assertEq(address(ex).balance, 0, "executor must not keep ETH");
    }

    function test_exit_isOneShot() public {
        _watch(alice, 100, 0);
        _exit(_one(alice));
        token.mint(alice, AMT);
        _exit(_one(alice)); // second callback must not sell again
        assertEq(token.balanceOf(alice), AMT);
    }

    function test_exit_respectsAllowanceCap() public {
        vm.startPrank(alice);
        token.approve(address(ex), AMT / 4);
        ex.createWatch(address(token), address(curve), 100, 0, new address[](0));
        vm.stopPrank();
        _exit(_one(alice));
        assertEq(token.balanceOf(alice), AMT - AMT / 4);
    }

    function test_exit_skipsWithoutApproval() public {
        vm.prank(alice);
        ex.createWatch(address(token), address(curve), 100, 0, new address[](0));
        _exit(_one(alice));
        assertEq(token.balanceOf(alice), AMT);
    }

    function test_exit_skipsUnwatchedUser() public {
        vm.prank(bob);
        token.approve(address(ex), type(uint256).max); // approved but never watched
        _exit(_one(bob));
        assertEq(token.balanceOf(bob), AMT);
    }

    function test_exit_floorBlocksBadPrice_andKeepsTokens() public {
        _watch(alice, 100, PRICE * 2); // floor above market
        _exit(_one(alice));
        assertEq(token.balanceOf(alice), AMT, "failed sale must leave tokens with user");
    }

    function test_exit_oneFailureDoesNotBlockOthers() public {
        _watch(alice, 100, PRICE * 2); // will fail on floor
        _watch(bob, 100, 0);
        address[] memory both = new address[](2);
        both[0] = alice;
        both[1] = bob;
        _exit(both);
        assertEq(token.balanceOf(alice), AMT);
        assertEq(token.balanceOf(bob), 0);
    }

    function test_exit_brokenCurveFailsGracefully() public {
        _watch(alice, 100, 0);
        curve.setBroken(true);
        _exit(_one(alice));
        assertEq(token.balanceOf(alice), AMT);
    }

    // ── exit: V4 path (after graduation) ─────────────────────────────────────────

    function test_exit_v4_afterGraduation() public {
        _watch(alice, 100, 0);
        curve.setGraduated(true);
        uint256 ethBefore = alice.balance;
        _exit(_one(alice));
        assertEq(token.balanceOf(alice), 0);
        assertEq(alice.balance - ethBefore, (AMT * (PRICE / 2)) / 1e18);
        assertEq(token.balanceOf(address(ex)), 0);
    }

    function test_poolKey_matchesPonsV2() public view {
        (address c0, address c1, uint24 fee, int24 ts, address h) = _key();
        assertEq(c0, address(0));
        assertEq(c1, address(token));
        assertEq(fee, 0);
        assertEq(ts, 200);
        assertEq(h, hook);
    }

    function _key() internal view returns (address, address, uint24, int24, address) {
        PoolKey memory k = ex.poolKeyFor(address(token));
        return (k.currency0, k.currency1, k.fee, k.tickSpacing, k.hooks);
    }

    // ── event topics must match what RugtellReactive subscribes to ─────────────────

    function test_eventTopics_matchReactiveSubscriptions() public {
        address[] memory seed = new address[](1);
        seed[0] = creator;
        vm.recordLogs();
        vm.startPrank(alice);
        token.approve(address(ex), type(uint256).max);
        ex.createWatch(address(token), address(curve), 100, 0, seed);
        ex.cancelWatch(address(token));
        ex.createWatch(address(token), address(curve), 100, 0, new address[](0));
        vm.stopPrank();
        _exit(_one(alice));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bool created;
        bool seeded;
        bool cancelled;
        bool done;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != address(ex)) continue;
            uint256 t = uint256(logs[i].topics[0]);
            if (t == E.WATCH_CREATED) created = true;
            if (t == E.INSIDERS_SEEDED) seeded = true;
            if (t == E.WATCH_CANCELLED) cancelled = true;
            if (t == E.EXIT_BATCH_DONE) done = true;
        }
        assertTrue(created && seeded && cancelled && done);
    }

    // ── fuzz ─────────────────────────────────────────────────────────────────────

    function testFuzz_exit_neverKeepsFunds(uint96 amount, uint64 price, bool graduated) public {
        vm.assume(amount > 0);
        price = uint64(bound(price, 1, 1e15));
        token.mint(alice, amount);
        curve.setPrice(price);
        curve.setGraduated(graduated);
        _watch(alice, 100, 0);
        _exit(_one(alice));
        assertEq(token.balanceOf(address(ex)), 0);
        assertEq(address(ex).balance, 0);
    }

    function testFuzz_floorMath(uint96 amount, uint64 floor) public {
        amount = uint96(bound(amount, 1e18, 1e25)); // keep ETH out within the mock curve's 100 ETH
        token.mint(alice, amount);
        _watch(alice, 100, floor);
        uint256 total = uint256(amount) + AMT;
        _exit(_one(alice));
        bool shouldSell = (total * PRICE) / 1e18 >= (total * uint256(floor)) / 1e18;
        assertEq(token.balanceOf(alice) == 0, shouldSell);
    }
}
