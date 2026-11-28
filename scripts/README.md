# Scripts

Run from the repo root. All scripts read `.env` and never print the private key.

| Script | What it does |
|---|---|
| `phase1-testnet.sh` | Phase 1 hello loop on Base Sepolia ↔ Lasna: `balances`, `faucet <eth>`, `deploy`, `ping [n]`, `watch <addr>`. Also available as `make p1-*`. |

Coming next: `latency.ts` (loop timing), `verify-loop.ts` (for judges), `stage-rug.ts` (testnet rehearsal).
