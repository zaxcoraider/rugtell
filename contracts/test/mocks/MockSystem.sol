// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";

/// @notice Minimal stand-in for the Reactive SYSTEM contract (0x8888…8888) in unit tests.
/// Records subscriptions and callback requests so tests can assert on them.
contract MockSystem {
    struct Sub {
        address subscriber;
        uint256 chainId;
        address target;
        uint256 topic0;
        uint256 topic1;
        uint256 topic2;
        uint256 topic3;
    }

    Sub[] public subs;
    ISystemContract.CallbackConfiguration_V_1_0[] internal _callbacks;
    mapping(address => uint256) public debts;

    receive() external payable {}

    function subscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        subs.push(Sub(msg.sender, c, a, t0, t1, t2, t3));
    }

    function unsubscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        for (uint256 i = 0; i < subs.length; i++) {
            Sub storage s = subs[i];
            if (
                s.subscriber == msg.sender && s.chainId == c && s.target == a && s.topic0 == t0 && s.topic1 == t1
                    && s.topic2 == t2 && s.topic3 == t3
            ) {
                subs[i] = subs[subs.length - 1];
                subs.pop();
                return;
            }
        }
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory cfg) external {
        _callbacks.push(cfg);
    }

    function debt(address c) external view returns (uint256) {
        return debts[c];
    }

    function setDebt(address c, uint256 d) external {
        debts[c] = d;
    }

    function subCount() external view returns (uint256) {
        return subs.length;
    }

    function callbackCount() external view returns (uint256) {
        return _callbacks.length;
    }

    function callbackAt(uint256 i) external view returns (ISystemContract.CallbackConfiguration_V_1_0 memory) {
        return _callbacks[i];
    }
}
