// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {PingReactive} from "../../src/ping/PingReactive.sol";
import {PingCallback} from "../../src/ping/PingCallback.sol";
import {PingOrigin} from "../../src/ping/PingOrigin.sol";
import {MockSystem} from "../mocks/MockSystem.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {AbstractPayer} from "reactive-lib/base/AbstractPayer.sol";
import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";

contract PingTest is Test {
    address constant SYS = 0x8888888888888888888888888888888888888888;
    uint256 constant ORIGIN_CHAIN = 84532;
    uint256 constant DEST_CHAIN = 84532;

    MockSystem sys;
    PingReactive reactive;
    PingOrigin origin;
    address callbackAddr = address(0xCA11);
    address proxy = address(0x9999);

    function setUp() public {
        vm.etch(SYS, address(new MockSystem()).code);
        sys = MockSystem(payable(SYS));
        origin = new PingOrigin();
        reactive = new PingReactive(ORIGIN_CHAIN, address(origin), DEST_CHAIN, callbackAddr);
    }

    function _log(uint256 topic0, address from, uint256 topic1) internal pure returns (IReactive.LogRecord memory l) {
        l.chainId = ORIGIN_CHAIN;
        l.contractAddress = from;
        l.topic0 = topic0;
        l.topic1 = topic1;
        l.blockNumber = 123;
        l.txHash = 0xabc;
    }

    function test_constructorSubscribesPingAndWatch() public view {
        assertEq(sys.subCount(), 2);
    }

    function test_pingRequestsCallbackWith1MGasAndZeroFirstArg() public {
        IReactive.LogRecord memory l_ = _log(reactive.PING_TOPIC(), address(origin), 7);
        vm.prank(SYS);
        reactive.react(l_);
        assertEq(sys.callbackCount(), 1);
        _checkCallback();
    }

    function _checkCallback() internal view {
        (uint256 chainId, address recipient, uint64 gasLimit, bytes memory payload) = _cb(0);
        assertEq(chainId, DEST_CHAIN);
        assertEq(recipient, callbackAddr);
        assertEq(gasLimit, 1_000_000);
        // first argument (after 4-byte selector) must be address(0)
        address first;
        assembly {
            first := mload(add(payload, 36))
        }
        assertEq(first, address(0));
    }

    function _cb(uint256 i) internal view returns (uint256, address, uint64, bytes memory) {
        ISystemContract.CallbackConfiguration_V_1_0 memory cfg = sys.callbackAt(i);
        return (cfg.chainId, cfg.recipient, cfg.gasLimit, cfg.payload);
    }

    function test_watchSubscribesNewTargetFromReact() public {
        address target = address(0xBEEF);
        IReactive.LogRecord memory l_ = _log(reactive.WATCH_TOPIC(), address(origin), uint256(uint160(target)));
        vm.prank(SYS);
        reactive.react(l_);
        assertEq(sys.subCount(), 3);
        assertTrue(reactive.watched(target));
        // second Watch for the same target must not subscribe twice
        l_ = _log(reactive.WATCH_TOPIC(), address(origin), uint256(uint160(target)));
        vm.prank(SYS);
        reactive.react(l_);
        assertEq(sys.subCount(), 3);
    }

    function test_reactOnlySystem() public {
        IReactive.LogRecord memory l = _log(reactive.PING_TOPIC(), address(origin), 1);
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYS));
        reactive.react(l);
    }

    function test_callbackGuards() public {
        PingCallback cb = new PingCallback(IPayable(payable(proxy)), address(reactive));
        // wrong caller
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), proxy));
        cb.pong(address(reactive), address(origin), 1, 1, 1);
        // right caller, wrong rvm id
        vm.prank(proxy);
        vm.expectRevert(
            abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, address(0xBAD), address(reactive))
        );
        cb.pong(address(0xBAD), address(origin), 1, 1, 1);
        // both right
        vm.prank(proxy);
        cb.pong(address(reactive), address(origin), 1, 1, 1);
        assertEq(cb.pongs(), 1);
    }
}
