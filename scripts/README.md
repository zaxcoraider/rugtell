# Scripts

Run from the repo root (or use the `make` targets). The deploy and run scripts read `.env` and never print the private key.
Testnet only: none of these touch mainnet.

| Script | What it does | Make targets |
|---|---|---|
| [`rehearsal.sh`](rehearsal.sh) | The full Rugtell loop on Base Sepolia ↔ Lasna. Deploys the launchpad stand-in, executor and reactive contract, then stages a rug: launch, insiders buy, you watch, a small dump (you stay in), a big one (you're sold out). Also `prepare` / `dump1` / `dump2` / `sweep` to test with your own browser wallet. | `rehearsal-*` |
| [`hello-loop.sh`](hello-loop.sh) | The first proof: one ping on Base Sepolia → `react()` on Lasna → callback on Base Sepolia, plus subscribing to a new contract from inside `react()`. | `hello-*` |
| [`hello-loop-latency.sh`](hello-loop-latency.sh) | Times every hello-loop ping into `deployments/loops.csv`. | `hello-latency` |
| [`verify-loop.sh`](verify-loop.sh) | Read-only, no `.env`. Checks one exit from public chain data: sent through Reactive's callback proxy, `Exited` emitted by the executor, and the insider sale that triggered it. | `verify TX=0x…` |

Two RPC quirks the scripts work around:
- `sepolia.base.org` caps `eth_getLogs` at 200 blocks, so log scans use `base-sepolia-rpc.publicnode.com`.
- Reactive takes fees from the reactive contract's **own balance**. Fund it with a plain transfer, then call `coverDebt()`. `SYSTEM.depositTo()` did not credit it on Lasna, and a contract in debt is ignored.
