// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Minimal interface of a Pons V2 bonding curve (one per token) on Robinhood Chain.
/// @dev Selectors verified against mainnet bytecode on 2026-11-28 (e.g. curve 0x3a2a…deb5).
interface IPonsCurve {
    /// @notice Sell `tokensIn` for the quote asset; quote is sent to `recipient`. Pulls tokens from msg.sender.
    function sell(uint256 tokensIn, uint256 minQuoteOut, address recipient) external;

    function token() external view returns (address);
    function factory() external view returns (address);
    function deployer() external view returns (address);
    function graduated() external view returns (bool);
    function isNativeQuote() external view returns (bool);
}
