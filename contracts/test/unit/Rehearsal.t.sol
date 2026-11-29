// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";
import {RugtellExecutor} from "../../src/core/RugtellExecutor.sol";
import {RugtellReactive} from "../../src/core/RugtellReactive.sol";
import {RehearsalPonsFactory, RehearsalCurve, RugStage} from "../../src/rehearsal/RehearsalPons.sol";
import {RugtellEvents as E} from "../../src/libraries/RugtellEvents.sol";
import {MockSystem} from "../mocks/MockSystem.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice The whole Phase 3 rehearsal in one EVM: the staged rug runs on the "origin chain", every log that
///         matches a live subscription is fed to RugtellReactive (like Reactive Network does), and every callback
///         it requests is delivered to RugtellExecutor through the "proxy". Same script as the testnet run.
contract RehearsalTest is Test {
    address constant SYS = 0x8888888888888888888888888888888888888888;
    uint256 constant IGNORE = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;
    uint256 constant PRICE = 1e6; // wei per 1e18 tokens → whole supply = 0.001 ETH

    address proxy = makeAddr("callbackProxy");
    address user = makeAddr("user");
    MockSystem sys;
    RehearsalPonsFactory factory;
    RugtellExecutor ex;
    RugtellReactive rc;
    RugStage stage;
    address token;
    address curve;
    uint256 reacts;

    function setUp() public {
        vm.etch(SYS, address(new MockSystem()).code);
        sys = MockSystem(payable(SYS));
        factory = new RehearsalPonsFactory();

        // executor needs the reactive address and vice versa → predict it
        address predicted = vm.computeCreateAddress(address(this), vm.getNonce(address(this)) + 1);
        ex = new RugtellExecutor(
            IPayable(payable(proxy)), predicted, address(factory), address(0xdead), address(0xbeef)
        );
        rc = new RugtellReactive(block.chainid, address(ex), address(factory), address(0xdead));
        assertEq(address(rc), predicted);

        stage = new RugStage(factory);
        vm.deal(address(this), 1 ether);
        vm.deal(user, 1 ether);
    }

    receive() external payable {}

    // ── relay: origin logs → react() → callbacks → executor ──────────────────────

    function _matches(Vm.Log memory l) internal view returns (bool) {
        uint256 n = sys.subCount();
        for (uint256 i = 0; i < n; i++) {
            (, uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) = sys.subs(i);
            if (c != block.chainid || (a != address(0) && a != l.emitter)) continue;
            if (t0 != IGNORE && (l.topics.length < 1 || uint256(l.topics[0]) != t0)) continue;
            if (t1 != IGNORE && (l.topics.length < 2 || uint256(l.topics[1]) != t1)) continue;
            if (t2 != IGNORE && (l.topics.length < 3 || uint256(l.topics[2]) != t2)) continue;
            if (t3 != IGNORE && (l.topics.length < 4 || uint256(l.topics[3]) != t3)) continue;
            return true;
        }
        return false;
    }

    function _relay() internal {
        for (uint256 round = 0; round < 10; round++) {
            Vm.Log[] memory logs = vm.getRecordedLogs();
            uint256 cbBefore = sys.callbackCount();
            for (uint256 i = 0; i < logs.length; i++) {
                if (!_matches(logs[i])) continue;
                IReactive.LogRecord memory r;
                r.chainId = block.chainid;
                r.contractAddress = logs[i].emitter;
                if (logs[i].topics.length > 0) r.topic0 = uint256(logs[i].topics[0]);
                if (logs[i].topics.length > 1) r.topic1 = uint256(logs[i].topics[1]);
                if (logs[i].topics.length > 2) r.topic2 = uint256(logs[i].topics[2]);
                if (logs[i].topics.length > 3) r.topic3 = uint256(logs[i].topics[3]);
                r.data = logs[i].data;
                r.txHash = 0x1000 + i;
                vm.prank(SYS);
                rc.react(r);
                reacts++;
            }
            uint256 cbAfter = sys.callbackCount();
            vm.recordLogs(); // the callbacks' own logs (ExitBatchDone…) go into the next round
            if (cbAfter == cbBefore && logs.length == 0) return;
            for (uint256 k = cbBefore; k < cbAfter; k++) {
                ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(k);
                assertEq(cb.recipient, address(ex));
                assertLe(cb.gasLimit, 1_000_000, "callback gas must stay at the Omni-safe 1M");
                bytes memory p = cb.payload;
                address rvm = address(rc);
                assembly {
                    mstore(add(p, 36), rvm) // Reactive overwrites the first arg with the RVM id
                }
                vm.prank(proxy);
                (bool ok,) = address(ex).call{gas: cb.gasLimit}(p);
                assertTrue(ok, "callback reverted");
            }
        }
    }

    // ── the story ────────────────────────────────────────────────────────────────

    function test_rehearsal_stagedRug_userExitsBeforeTheBigDump() public {
        vm.recordLogs();
        (token, curve) = stage.launch("RUG1", PRICE);
        stage.insidersBuy{value: 0.0003 ether}(); // insiders take 30% of supply
        _relay();
        assertEq(rc.insidersOf(token).length, 5, "creator + 4 exempt snipers known before any watch");

        // user buys 2% and sets a 1% trigger
        vm.startPrank(user);
        RehearsalCurve(curve).buy{value: 0.00002 ether}(user);
        IERC20(token).approve(address(ex), type(uint256).max);
        ex.createWatch(token, curve, 100, (PRICE * 90) / 100, new address[](0));
        vm.stopPrank();
        _relay();
        uint256 userTokens = IERC20(token).balanceOf(user);
        assertGt(userTokens, 0);

        // stage 1: a sniper hops to a fresh wallet, small sells (0.6%) → user stays in
        stage.hop(1, 5, 300);
        uint256[] memory who = new uint256[](2);
        uint256[] memory bps = new uint256[](2);
        (who[0], bps[0], who[1], bps[1]) = (2, 30, 3, 30);
        stage.dumpMany(who, bps);
        _relay();
        assertTrue(rc.isInsider(token, stage.puppet(5)), "fresh wallet tainted");
        assertEq(IERC20(token).balanceOf(user), userTokens, "below trigger: no exit");

        // stage 2: the tainted wallet sells 0.5% → cumulative 1.1% ≥ 1% → exit
        uint256 ethBefore = user.balance;
        stage.dump(5, 50);
        _relay();
        assertEq(IERC20(token).balanceOf(user), 0, "user sold");
        assertEq(user.balance - ethBefore, (userTokens * PRICE) / 1e18, "user got the ETH");
        assertEq(IERC20(token).balanceOf(address(ex)), 0, "executor holds nothing");
        (,, bool subscribed,,,,,) = rc.tokens(token);
        assertFalse(subscribed, "unsubscribed after the last watcher exited");

        // stage 3: the big dump — no more reacts for this token
        uint256 r = reacts;
        stage.dump(4, 500);
        _relay();
        assertEq(reacts, r, "no reacts after unsubscribe");

        stage.sweep();
    }

    function test_rehearsal_creatorDump_firesEveryone() public {
        vm.recordLogs();
        (token, curve) = stage.launch("RUG2", PRICE);
        stage.insidersBuy{value: 0.0003 ether}();
        vm.startPrank(user);
        RehearsalCurve(curve).buy{value: 0.00002 ether}(user);
        IERC20(token).approve(address(ex), type(uint256).max);
        ex.createWatch(token, curve, 5_000, 0, new address[](0)); // huge trigger
        vm.stopPrank();
        _relay();

        stage.dump(0, 10); // creator sells 0.1% → creator rule fires
        _relay();
        assertEq(IERC20(token).balanceOf(user), 0);
    }
}
