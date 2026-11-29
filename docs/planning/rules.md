# Rugtell — Rules

> Read this before every work session. If a rule and a shortcut disagree, the rule wins.

---

## 1. Safety rules (never break)

1. **Never paste secrets in chat**: private keys, seed phrases, API keys, recovery codes. If one is pasted, revoke/rotate it right away.
2. Keys live only in a local **`.env`**, which is in **`.gitignore`**. Commit only `.env.example` with empty values.
3. Use a **fresh wallet** for deploys. It only holds what the next step needs.
4. **No real money moves without the user's clear OK**: buying REACT, mainnet deploys, funding contracts, test-rug liquidity. Claude states the amount first.
5. **Nothing gets posted publicly** (X, Telegram, DoraHacks submit, public repo flip) without the user's OK.
6. Rugtell **never holds user tokens or keys**. Approval only. Tokens move only inside the exit transaction.
7. Every exit has a **slippage floor**. No "sell at any price" default.
8. Any mainnet test token is named `RUGTELL TEST — DO NOT BUY`, uses tiny liquidity, and is removed within minutes. Explain it in the README.

---

## 2. Reactive Omni coding rules (learned the hard way by other teams)

1. Use **`reactive-lib-omni` only**. No legacy code: no `vmOnly`, no `emit Callback(...)`, no `0x0000000000000000000000000000000000fffFfF`. Legacy code **reverts on Omni**.
2. `react()` uses `onlySystem`. SYSTEM = `0x8888888888888888888888888888888888888888`.
3. Callbacks go through `SYSTEM.requestCallbackV_1_0(...)`.
4. **Callback gas limit = 1,000,000.** (Lower limits failed for many teams; under 100,000 is ignored.)
5. **First payload argument = `address(0)`**. Reactive overwrites it with the RVM id. The executor must check it.
6. Max reactive tx gas = 900,000. Keep every loop in `react()` bounded (caps on insiders and users per callback).
7. Fund the reactive contract with a **plain transfer to the contract**, then call its public `coverDebt()`. Reactive takes fees from the contract's own balance. (Tested 2026-11-29 on Lasna: `SYSTEM.depositTo(contract)` succeeded but did NOT credit the contract, and the debt froze it.) **Debt > 0 stops everything**: check `SYSTEM.debt(contract)` before every run.
8. Callbacks are paid in the **destination chain's ETH** via the callback proxy's `depositTo(executor)`.
9. Never do same-chain Lasna → Lasna callbacks (they were never delivered for other teams).
10. **Unsubscribe when done** (after exit, after cancel, after the launch window). Every matched event costs money.
11. Use **timestamps, not block numbers**, for any timer (Base Sepolia = 200 ms blocks, Robinhood blocks are fast too).
12. Don't mix mainnet and testnet in one setup.
13. Use the Reactive MCP tools (`check_rc_source`, `get_rc_health`) before every deploy.

---

## 3. Solidity rules

1. Solidity `^0.8.24`, Foundry, optimizer on.
2. Checks-effects-interactions + `nonReentrant` on `exit()`.
3. Use `SafeERC20`. Assume tokens can be weird (fee-on-transfer, blacklist, no return value).
4. `try/catch` per user in batch exits so one bad user doesn't block the rest.
5. Emit an event for every state change (the web app and judges read events).
6. Custom errors, NatSpec on public functions, no magic numbers (named constants).
7. Run `forge fmt`, `forge test`, and Slither (if installed) before every deploy.

---

## 4. Testing rules

1. **Tests before mainnet.** Order: unit tests → Robinhood fork tests → Lasna + Base Sepolia rehearsal → mainnet.
2. Must-have tests: exit rule math (fuzz), slippage floor, only-proxy/only-RVM guard, taint following, caps, unsubscribe-after-exit, cancel, weird tokens.
3. Every bug found gets a test first, then the fix.
4. Record every live loop (origin tx, reactive tx, callback tx, seconds) in `loops.csv`.

---

## 5. Hackathon rules (official)

1. **Everything built during the event** (Nov 5 – Dec 5 2026). Libraries are fine as dependencies.
2. Repo must be **public and open-source** at submission (MIT license).
3. Submission needs: repo link, deployed addresses (reactive + callback), tx hashes for the full loop, demo video **under 3 minutes**.
4. Track: **Set It and Forget It** (mainnet allowed; "Every Second Counts" is testnet-only, so not ours).
5. Judging: Execution, Integration, Usefulness, Craft, each 1–5. **No on-chain reactive tx + callback = no score.**

---

## 6. Work rules

1. Work in **phases** (`phases.md`). Don't start a phase until the last one's "done when" is true.
2. **Basic loop first.** No features until one event → react → callback works.
3. Update **`../notes/memory.md` (private)** at the end of every session: what's done, what broke, next step, real numbers.
4. Commit small and often, with clear messages. Never commit `.env`, keys, or `broadcast/` files with secrets.
5. Write down every deployed address and tx hash right away (in `../notes/memory.md` (private) + `deployments.md`).
6. If something is blocked for more than 1 hour → ask in the Reactive dev Telegram (https://t.me/reactivedevs) and move to another task.
7. Hard stops: **feature freeze Dec 4, 12:00 UTC**. **Submit by Dec 5, 12:00 UTC** (8 h buffer; the network stalled for ~2 h on Nov 19).

---

## 7. Naming and style

- Name: **Rugtell** (checked 2026-11-28: free on GitHub, npm, .com, .app, hackathon list; **X not checked yet**).
- Avoid "Guard / Shield / Sentinel / Tripwire / Reflex" anywhere in names.
- Docs in plain, simple English. Short sentences. Honest limits.
