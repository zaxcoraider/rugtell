// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractReactive} from "reactive-lib/base/AbstractReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";

/// @title PingReactive — Phase 1 test reactive contract (lives on Reactive / Lasna).
/// @notice Ping on origin chain → callback `pong` on destination chain.
///         Watch(target) on origin chain → subscribe to Ping events of `target` from inside react().
contract PingReactive is AbstractReactive {
    /// keccak256("Ping(uint256,uint256)")
    uint256 public constant PING_TOPIC = uint256(keccak256("Ping(uint256,uint256)"));
    /// keccak256("Watch(address)")
    uint256 public constant WATCH_TOPIC = uint256(keccak256("Watch(address)"));
    uint64 public constant CALLBACK_GAS = 1_000_000;

    uint256 public immutable ORIGIN_CHAIN;
    uint256 public immutable DEST_CHAIN;
    address public immutable ORIGIN;
    address public immutable CALLBACK;

    uint256 public reacts;
    mapping(address => bool) public watched;

    event Reacted(uint256 indexed topic0, address indexed from, uint256 originTx);
    event Subscribed(address indexed target);

    constructor(uint256 originChain, address origin, uint256 destChain, address callback) payable {
        ORIGIN_CHAIN = originChain;
        DEST_CHAIN = destChain;
        ORIGIN = origin;
        CALLBACK = callback;
        SYSTEM.subscribe(originChain, origin, PING_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(originChain, origin, WATCH_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function react(LogRecord calldata log) external onlySystem {
        reacts++;
        emit Reacted(log.topic0, log.contractAddress, log.txHash);

        if (log.topic0 == WATCH_TOPIC) {
            address target = address(uint160(log.topic1));
            if (!watched[target]) {
                watched[target] = true;
                SYSTEM.subscribe(ORIGIN_CHAIN, target, PING_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
                emit Subscribed(target);
            }
            return;
        }

        if (log.topic0 == PING_TOPIC) {
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({
                    chainId: DEST_CHAIN,
                    recipient: CALLBACK,
                    gasLimit: CALLBACK_GAS,
                    payload: abi.encodeWithSignature(
                        "pong(address,address,uint256,uint256,uint256)",
                        address(0), // overwritten with this contract's address by Reactive
                        log.contractAddress,
                        log.topic1, // ping id
                        log.blockNumber,
                        log.txHash
                    )
                })
            );
        }
    }

    /// @notice Anyone can trigger paying off debt from this contract's balance.
    function coverDebt() external {
        _coverDebt();
    }
}
