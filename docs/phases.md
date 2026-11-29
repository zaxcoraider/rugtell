# Rugtell — Phases

> Today: **Nov 28 2026**. Deadline **Dec 5, 20:00 UTC**. Our submit target: **Dec 5, 12:00 UTC**.
> ~6+ hours/day. Each phase has a "done when" check. Don't skip ahead.
> 💰 = needs real money → ask the user first.

---

## Phase 0 — Research + setup (Nov 28)
**Goal:** answer the open questions so we don't build on guesses.

- [x] Find the DEX setup on Robinhood: Uniswap version(s), router + factory addresses, Pons V2 curve/migration, events for sells and liquidity removal.
- [x] Pick 3 real Robinhood memecoins and read their first-minute history on Blockscout (who bought first, how insiders sold).
- [x] Check the Blockscout API for token transfer history (needed for seeding insiders).
- [x] Confirm on Omni: can `react()` call `subscribe/unsubscribe` directly? Any subscription limits? Mainnet cost per event? (Docs + Reactive Telegram.)
- [ ] Find out how to get REACT on mainnet (where, minimum amount). 💰
- [ ] Read GitHub of the 2–3 closest builds (AlphaNexus + 1–2 stop-loss builds) to avoid copying and to learn.
- [ ] Check the name "Rugtell" on X.
- [x] Install/update Foundry, Node 20+, create the repo `rugtell` (private for now), `.gitignore`, `.env.example`.
- [ ] Create a fresh deploy wallet (user does it, key goes in `.env` only).

**Done when:** all ❓ in `architecture.md §10` have answers written into `../notes/memory.md` (private).

---

## Phase 1 — Hello loop (Nov 28–29)
**Goal:** prove one event → react → callback works, first on testnet, then on mainnet.

- [x] Testnet: tiny `PingOrigin` on Base Sepolia → `PingReactive` on Lasna → `PingCallback` on Base Sepolia. Get testnet lREACT from the faucet (max 5 ETH per tx!).
- [x] Measure the delay for 10 loops.
- [x] Test: can `react()` subscribe to a new address on the fly? (Answers the key ❓.)
- [ ] Mainnet: same ping loop, Reactive 1597 → Robinhood 4663. Fund the reactive contract and the callback deposit with small amounts. 💰
- [ ] Write the real costs per react() and per callback into `../notes/memory.md` (private).

**Done when:** ≥ 3 mainnet loops with tx hashes saved, and we know the real cost per event.

---

## Phase 2 — Core contracts + tests (Nov 29 – Dec 1)
**Goal:** `RugtellExecutor` + `RugtellReactive` working in tests.

- [x] `RugtellExecutor`: createWatch / cancelWatch / exit, slippage floor, per-user try/catch, events.
- [x] `RugtellReactive`: watch events, insider list, sell detection via Transfer, taint, exit rules, batch callbacks, unsubscribe after exit, `coverDebt`.
- [x] Unit tests + fuzz on exit math (target ≥ 40 tests).
- [x] Fork tests against Robinhood mainnet: real router, real memecoin pool, simulated insider sale → exit swap works.
- [ ] Slither + `check_rc_source` (Reactive MCP). ⚠️ Slither not installed, MCP not available yet.

**Done when:** all tests green, fork test sells a real Robinhood token through the real router.

---

## Phase 3 — Testnet rehearsal (Dec 1–2)
**Goal:** full staged-rug story end to end on Lasna + Base Sepolia.

- [x] `stage-rug` script: deploy test token + Uniswap V2-style pool on Base Sepolia, 5 "insider" wallets buy, a user creates a watch, insiders sell in 3 stages.
- [x] Exit fires on stage 1. Record tx hashes + seconds in `loops.csv`.
- [x] Run it ≥ 10 times. Fix anything flaky.
- [x] `latency.ts` prints median / p90.

**Result (2026-11-29):** 11 live loops (RUG1, RUG11–20), all exited; median 1 s, p90 2 s, max 2 s. Callback 142k gas. ≈ 0.215 lREACT per staged rug (~14 reacts). RUG2–10 failed: reactive contract in debt (`SYSTEM.depositTo` did not credit it) → fixed by direct transfer + `coverDebt()`, guard added.

**Done when:** ≥ 10 rehearsal loops, median delay known, no failed callbacks in the last 5 runs.

---

## Phase 4 — Mainnet (Dec 2–3)
**Goal:** live on Robinhood + Reactive mainnet.

- [ ] Deploy both contracts, verify on Blockscout / Sourcify. 💰
- [ ] Fund: REACT for the reactive contract, ETH deposit for callbacks. 💰
- [ ] Mainnet staged test: `RUGTELL TEST — DO NOT BUY` token, tiny liquidity, 3 stages, exit fires. Remove liquidity right after. 💰
- [ ] ≥ 10 mainnet loops recorded.
- [ ] Balance monitor: warn when REACT or ETH deposit runs low.

**Done when:** ≥ 10 mainnet full loops with tx hashes in `loops.csv` + `deployments.md`.

---

## Phase 5 — Web app + real users (Dec 2–4)
**Goal:** friends using it on real tokens.

- [ ] Web app (see `design.md`): Protect flow, My watches, Exit history, insider list view.
- [ ] Deploy the site (Vercel / GitHub Pages).
- [ ] 1-minute "how to use" guide.
- [ ] Onboard ≥ 3 friends (goal 5) with real watches on Robinhood memecoins. Collect a short quote from each.
- [ ] (Nice) Telegram alert bot.

**Done when:** ≥ 3 real outside wallets with active watches, visible on-chain.

**🧊 Feature freeze: Dec 4, 12:00 UTC.** After this, only bug fixes and docs.

---

## Phase 6 — Docs, video, submit (Dec 4–5)
- [ ] README: problem, how it works (diagram), addresses, tx hashes, latency numbers, limits, how to run.
- [ ] JUDGE.md: 5-minute check for judges + `verify-loop.ts`.
- [ ] Demo video < 3 min (storyboard in `design.md`).
- [ ] Make the repo **public** (user OK). Add MIT license.
- [ ] Fill DoraHacks submission → **user reviews and clicks submit**.

**Done when:** submitted by **Dec 5, 12:00 UTC**.

---

## Cut list (if we fall behind, drop in this order)
1. Telegram alerts
2. Launch mode
3. LP-removal rule (keep insider-sell + creator-sell)
4. Multi-token one-click
5. Fancy UI (a plain form is fine)

**Never cut:** mainnet loops with tx hashes, tests, honest README, demo video.
