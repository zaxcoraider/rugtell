// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Uniswap V4 PoolKey (ABI-identical to v4-core).
struct PoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

/// @notice Uniswap V4 swap params (ABI-identical to v4-core).
struct SwapParams {
    bool zeroForOne;
    int256 amountSpecified; // negative = exact input
    uint160 sqrtPriceLimitX96;
}

/// @notice The subset of Uniswap V4 PoolManager that Rugtell uses to sell after graduation.
interface IPoolManagerMinimal {
    function unlock(bytes calldata data) external returns (bytes memory);
    /// @return swapDelta BalanceDelta packed as int256: amount0 = high 128 bits, amount1 = low 128 bits.
    function swap(PoolKey memory key, SwapParams memory params, bytes calldata hookData)
        external
        returns (int256 swapDelta);
    function sync(address currency) external;
    function settle() external payable returns (uint256 paid);
    function take(address currency, address to, uint256 amount) external;
}

interface IUnlockCallback {
    function unlockCallback(bytes calldata data) external returns (bytes memory);
}
