# Rugtell — notes for Claude

- Read `docs/planning/rules.md` before any work. Follow `docs/planning/phases.md` in order.
- Private session log + research live OUTSIDE this repo in `../notes/` (memory.md, hack-details.md, competition.md, builds-deep-read.md). Update `../notes/memory.md` at the end of every session. Never copy personal notes into this repo (it becomes public).
- Foundry: use `~/.foundry/bin/forge` / `make` targets. The `forge` on PATH is Atlassian Forge CLI, not Foundry.
- Contracts live in `contracts/`; run forge from there (`make test`, `make build`).
- Secrets: `.env` at the repo root (git-ignored). Never print, echo, or log `PRIVATE_KEY`. Never ask the user to paste keys in chat.
- No real-money transactions (mainnet deploys, funding, buying REACT) without the user's explicit OK in chat.
- Omni rules: reactive-lib-omni only, callback gas 1,000,000, first payload arg `address(0)`, fund the reactive contract by plain transfer + `coverDebt()` (`SYSTEM.depositTo` did not credit it on Lasna), check `debt()` before runs, unsubscribe when idle, timestamps not block numbers.
