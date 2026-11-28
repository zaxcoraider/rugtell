// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";

/// @title PingCallback — Phase 1 test destination contract.
/// @notice Receives `pong` from the Reactive callback proxy and records when it landed.
contract PingCallback is AbstractCallback {
    event Pong(address indexed origin, uint256 indexed id, uint256 originBlock, uint256 originTx, uint256 landedAt);

    uint256 public pongs;

    constructor(IPayable callbackProxy, address reactive) payable AbstractCallback(callbackProxy, reactive) {}

    function pong(address rvm, address origin, uint256 id, uint256 originBlock, uint256 originTx)
        external
        onlyServiceProvider
        onlyCallbackSender(rvm)
    {
        pongs++;
        emit Pong(origin, id, originBlock, originTx, block.timestamp);
    }

    function coverDebt() external {
        _coverDebt();
    }
}
