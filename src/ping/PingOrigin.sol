// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title PingOrigin — Phase 1 test origin contract.
/// @notice Emits events that PingReactive listens to.
///  - `Ping`  : asks for a callback (measures loop latency).
///  - `Watch` : asks the reactive contract to subscribe to a NEW contract from inside react()
///              (proves dynamic subscriptions work on Omni — needed for Rugtell's insider "taint").
contract PingOrigin {
    event Ping(uint256 indexed id, uint256 sentAt);
    event Watch(address indexed target);

    uint256 public nextId;

    function ping() external returns (uint256 id) {
        id = ++nextId;
        emit Ping(id, block.timestamp);
    }

    function watch(address target) external {
        emit Watch(target);
    }
}
