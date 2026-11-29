# Rugtell — Product Requirements (PRD)

> Reactive Omni Buildathon · Track: **Set It and Forget It** · Chain: **Robinhood Chain mainnet (4663)** + **Reactive mainnet (1597)**
> Deadline: **Dec 5 2026, 20:00 UTC** (our own target: submit by **Dec 5, 12:00 UTC**)

---

## 1. One-line pitch

**Rugtell watches the insiders of a Robinhood Chain memecoin and sells your tokens the moment they start dumping, in about 1–2 seconds, without ever taking your tokens.**

("Tell" = the poker word for the small sign that gives away a bluff. Insiders' first sale is the tell.)

---

## 2. The problem

1. On new memecoins, a small group of insider wallets (dev + snipers) buys most of the supply in the first seconds.
2. They sell in **stages** to look like normal trading. By the time a normal holder sees the chart drop on GMGN or Dexscreener, it's too late.
3. Real case: an analyst (Wazz, Sep 27 2026) linked **53 Robinhood Chain launches to one ring that took $18.43M**, using 70–200 linked wallets per launch.
4. My own story: I have been rugged and dev-dumped. I used a plain wallet + GMGN + Dexscreener and **had no chance to get out**.
5. Today's tools are either **alerts only** (you still have to click fast) or **custodial Telegram bots** (you hand over your private key). There is no auto-exit tool for Robinhood Chain that I could find.

---

## 3. Who it's for

| User | Need |
|---|---|
| **Memecoin holder on Robinhood Chain** (me, my friends) | "Sell for me if insiders start dumping. I'm asleep / at work / not watching." |
| Careful holder | "I don't want to give my private key to a Telegram bot." |
| Reactive judges | See a reactive contract doing real, live work on mainnet for real users. |

---

## 4. Goals and non-goals

### Goals (must have for submission)
- G1. Non-custodial: user only gives an **approval** for one token. Tokens stay in the user's wallet until the exit.
- G2. The reactive contract **builds the insider list itself** from on-chain events (no off-chain bot deciding).
- G3. Auto-sell when an exit rule fires (insider sell, creator sell, liquidity pulled).
- G4. Full loop proven **on mainnet** with tx hashes: insider event → Reactive tx → sell callback.
- G5. Measured speed: time from insider sale to our sale (target: median ≤ 3 s).
- G6. At least **3 real users** (friends) with live watches before judging.
- G7. Simple web page: paste token → see insiders → approve → watch → see history.

### Non-goals (we will NOT do these)
- Solana (Reactive doesn't support it).
- Buying tokens, sniping, or trading for profit. Rugtell only **sells to protect**.
- Holding user funds or private keys.
- Saving users from a one-transaction full liquidity pull (impossible, see Limits).
- Our own token, fees, or business model during the hackathon.

---

## 5. User stories

1. As a holder, I paste a token address and see who the insiders are (creator + earliest buyers) and how much they hold.
2. As a holder, I click "Protect" → approve the token → set my rule (default: sell all if insiders sell ≥ 10% of their stack, or the creator sells, or liquidity is removed).
3. As a holder, I can set a **max slippage** so I'm not sold for nothing.
4. As a holder, I can cancel my watch any time (and revoke approval).
5. As a holder, after an exit I see: what triggered it, the insider tx, my sell tx, the delay in seconds, and the ETH I got.
6. (Nice to have) As a holder, I get a Telegram message when my watch fires.

---

## 6. Features

### MVP (must ship)
| # | Feature | Notes |
|---|---|---|
| F1 | `RugtellExecutor` on Robinhood: create / cancel watch, execute exit via DEX | Callback contract. Only the Reactive callback proxy + our reactive contract can trigger exits. |
| F2 | `RugtellReactive` on Reactive mainnet: insider list, exit rules, callbacks | Learns insiders from events, follows tokens moved to new wallets ("taint"). |
| F3 | Exit rules: insider-sell %, creator sell, LP removal | Thresholds per watch. |
| F4 | Slippage floor computed on-chain at exit time | Per-user `maxSlippageBps`. |
| F5 | Web app: watch setup + history | Reads events from Robinhood Blockscout / RPC. |
| F6 | Latency script: origin tx time → callback tx time | Prints median/p90 for the README. |
| F7 | Staged-rug rehearsal on testnet (Lasna + Base Sepolia) with our own token + pool | For tests and the demo video. |

### Nice to have (only if time)
- N1. Telegram alerts on exit.
- N2. "Launch mode": start watching a brand-new pair from the first block to catch snipers live.
- N3. Watch many tokens with one click.
- N4. Reactive MCP health checks in the README.

---

## 7. Success metrics (what we show judges)

| Metric | Target |
|---|---|
| Mainnet full loops (event → react → callback) | ≥ 10 |
| Median delay insider sale → our sale | ≤ 3 s (measured, not guessed) |
| Real users with active watches | ≥ 3 (goal 5+) |
| Foundry tests | ≥ 40, incl. fuzz on exit math |
| Real exits that saved money (if a real dump happens) | Bonus, can't plan for it |

---

## 8. Judging map

| Criterion | How Rugtell scores |
|---|---|
| Execution | Mainnet tx hashes for the full loop + a verify script. |
| Integration | The reactive contract keeps state (insider list, sold amounts), changes its own subscriptions, and decides when to exit. It is the brain, not a relay. |
| Usefulness | Real problem ($18.43M case + my own losses), real users (friends), mainnet. |
| Craft | Tests, clear README, JUDGE.md, demo video < 3 min, honest limits. |

---

## 9. Limits (say these openly in the README)

1. **One-transaction full rug** (all liquidity pulled at once): nothing left to sell. Rugtell helps with **staged** dumps.
2. The first insider sale has already moved the price. Users save **what's left**, not everything.
3. Insiders can dodge detection with wallets we never see (buying later, using CEX withdrawals).
4. Honeypots / sell-blocking tokens can't be sold by anyone, including us.
5. Mainnet costs real REACT + ETH; busy tokens cost more to watch.

---

## 10. Risks

| Risk | Impact | Plan |
|---|---|---|
| Reactive mainnet costs too high for busy tokens | High | Subscribe only to insider wallets (not every transfer), cap insiders per token, unsubscribe after exit. |
| Unknown DEX setup on Robinhood (Uniswap version, Pons V2 curve) | High | Phase 0 research before any contract code. |
| Callback not delivered / relayer stall | Medium | 1M callback gas, `depositTo` funding, submit 8 h early. |
| Friends don't set up in time | Medium | Onboard them by Dec 3; 1-minute guide; I sit with them on a call. |
| Staging a "rug" with our own token on mainnet looks like a scam | Medium | Token named `RUGTELL TEST — DO NOT BUY`, tiny liquidity, removed within minutes, explained in README. |
| Judges see memecoins as "degen" | Low–Med | Frame as protecting normal Robinhood Chain users; cite the $18.43M case. |
