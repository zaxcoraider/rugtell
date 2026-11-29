# Deployments

One file per network and phase, written by the deploy scripts. Addresses only, never keys.

| Folder | Networks |
|---|---|
| `testnet/` | Reactive Lasna (5318007) + Base Sepolia (84532) |
| `mainnet/` | Reactive (1597) + Robinhood Chain (4663) |

Every live loop (origin tx → reactive tx → callback tx, seconds) also goes in `loops.csv` here.

## Phase 3 — testnet rehearsal (2026-11-29)

| Contract | Network | Address |
|---|---|---|
| RehearsalPonsFactory | Base Sepolia | `0xe8dE211242383FA65b4AC1dc5EeB2Caf75ce07dE` |
| RugtellExecutor | Base Sepolia | `0xf4ed35868BDCb976E463ef5E103a13827Cbd1253` |
| RugStage (puppet insiders) | Base Sepolia | `0x19BED9d74ED55780A0368261DCE4383623A8243f` |
| RugtellReactive | Lasna | `0x90eCFBeBCe24CC8fea1FA0407eC0FC7BEB9Cf83f` |

First full loop (RUG1): insider dump `0xb544280eafccd80914c2a8ac03414c18373965dd967088c40965093f5b22b028`
→ exit callback `0xbb0add24b16cc26d7ae49a76521886197083b95ab725834e82fce9726c5146db` (2 s, 142,528 gas,
user received full curve value, reason = insider sell). Runs: `testnet/phase3-runs.csv`, loops: `loops.csv`.
