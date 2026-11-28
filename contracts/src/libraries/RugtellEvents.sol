// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Shared constants: event topics (origin side) and exit reasons.
library RugtellEvents {
    // ── Origin events Rugtell reacts to ─────────────────────────────────────────
    /// ERC-20 Transfer(address indexed from, address indexed to, uint256 value)
    uint256 internal constant TRANSFER = uint256(keccak256("Transfer(address,address,uint256)"));
    /// Pons V2 factory: TokenLaunched(token indexed, curve indexed, creator indexed, ...)
    /// topic0 verified on-chain: 0x8d4aad49…89607
    uint256 internal constant PONS_TOKEN_LAUNCHED = 0x8d4aad4953d0ca700d468f3753aa14432d1b35b43ec6409f051fb6aa43a89607;
    /// Pons V2 curve: SnipeTaxExempted(address indexed wallet)
    /// topic0 verified on-chain: 0xe4b7e48f…a8c7
    uint256 internal constant PONS_SNIPE_TAX_EXEMPTED =
        0xe4b7e48fbd47c2f602bacadee76ad33b16542ddb4997cfc0de04c311adcfa8c7;

    // ── RugtellExecutor events (also reacted to) ────────────────────────────────
    uint256 internal constant WATCH_CREATED =
        uint256(keccak256("WatchCreated(address,address,address,uint16,uint256)"));
    uint256 internal constant WATCH_CANCELLED = uint256(keccak256("WatchCancelled(address,address)"));
    uint256 internal constant INSIDERS_SEEDED = uint256(keccak256("InsidersSeeded(address,address,address[])"));
    /// Emitted by the executor after each exit batch → reactive continues with the next batch.
    uint256 internal constant EXIT_BATCH_DONE = uint256(keccak256("ExitBatchDone(address,uint256)"));

    // ── Exit reasons ────────────────────────────────────────────────────────────
    uint8 internal constant REASON_INSIDER_SELL = 1;
    uint8 internal constant REASON_CREATOR_SELL = 2;
}
