# Deployments

Addresses only, never keys. The `*.env` files here are read by the scripts in [`../scripts`](../scripts).

## Testnet: Base Sepolia (84532) ↔ Reactive Lasna (5318007)

### Rugtell ([`testnet/rugtell.env`](testnet/rugtell.env))

| Contract | Chain | Address |
|---|---|---|
| `RugtellReactive` (the watcher) | Lasna | [`0x90eCFBeBCe24CC8fea1FA0407eC0FC7BEB9Cf83f`](https://lasna.reactscan.net/address/0x90eCFBeBCe24CC8fea1FA0407eC0FC7BEB9Cf83f) |
| `RugtellExecutor` (the seller) | Base Sepolia | [`0xf4ed35868BDCb976E463ef5E103a13827Cbd1253`](https://sepolia.basescan.org/address/0xf4ed35868BDCb976E463ef5E103a13827Cbd1253) |
| `RehearsalPonsFactory` (Pons V2 stand-in) | Base Sepolia | [`0xe8dE211242383FA65b4AC1dc5EeB2Caf75ce07dE`](https://sepolia.basescan.org/address/0xe8dE211242383FA65b4AC1dc5EeB2Caf75ce07dE) |
| `RugStage` (scripted insiders) | Base Sepolia | [`0x19BED9d74ED55780A0368261DCE4383623A8243f`](https://sepolia.basescan.org/address/0x19BED9d74ED55780A0368261DCE4383623A8243f) |

Each staged rug's token and curve: [`testnet/rehearsal-runs.csv`](testnet/rehearsal-runs.csv).

### Hello loop ([`testnet/hello-loop.env`](testnet/hello-loop.env))

The first event → `react()` → callback proof, plus subscribing to a new contract from inside `react()`.

| Contract | Chain | Address |
|---|---|---|
| `PingReactive` | Lasna | [`0x7CA1167AFFDb6e013BFbC218b72F37Cc3D9B5B92`](https://lasna.reactscan.net/address/0x7CA1167AFFDb6e013BFbC218b72F37Cc3D9B5B92) |
| `PingOrigin` | Base Sepolia | [`0x90eCFBeBCe24CC8fea1FA0407eC0FC7BEB9Cf83f`](https://sepolia.basescan.org/address/0x90eCFBeBCe24CC8fea1FA0407eC0FC7BEB9Cf83f) |
| `PingCallback` | Base Sepolia | [`0x27fc81c4ECE50AD90ACEb2B8CDd95789A1531872`](https://sepolia.basescan.org/address/0x27fc81c4ECE50AD90ACEb2B8CDd95789A1531872) |
| Second origin (subscribed live from `react()`) | Base Sepolia | [`0xb4AE7A51a9A7Dd7274410Fafcb8178fDe5e54032`](https://sepolia.basescan.org/address/0xb4AE7A51a9A7Dd7274410Fafcb8178fDe5e54032) |

## Mainnet: Robinhood Chain (4663) ↔ Reactive (1597)

Not deployed yet. Addresses go in `mainnet/` and in [`../web/src/config.ts`](../web/src/config.ts).

## Every loop: [`loops.csv`](loops.csv)

One row per full loop: origin tx, callback tx, both block times in milliseconds, and the gap.
`base-sepolia/lasna:rugtell` rows are real exits (insider sale → your sale). The other rows are hello-loop pings.
