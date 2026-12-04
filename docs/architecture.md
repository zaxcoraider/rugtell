# How Rugtell works

This is the design as built. The original plan, with the questions we answered along the way, is in
[`planning/architecture-draft.md`](planning/architecture-draft.md).

## Two contracts on two chains

| | `RugtellReactive` | `RugtellExecutor` |
|---|---|---|
| Lives on | Reactive Network | Robinhood Chain (Base Sepolia for the rehearsal) |
| Job | Watch. Know who the insiders are, count what they sell, decide when to exit. | Act. Keep each user's rule, and sell their tokens when told to. |
| Holds | Insider lists, sale totals, watchers per token | One `Watch` per user and token. Never tokens, never ETH for users |
| Called by | Reactive's system contract (`react()`), with logs from Robinhood Chain | Reactive's callback proxy (`exit()`), and users (`createWatch`, `cancelWatch`) |

## What the watcher listens to

| Event | From | Why | Subscribed |
|---|---|---|---|
| `TokenLaunched(token, curve, creator)` | Pons V2 factory | The creator is insider #1 | Always (constructor) |
| `SnipeTaxExempted(wallet)` | any Pons V2 curve | Wallets the creator let skip the anti-sniper tax are insiders | Always (constructor) |
| `WatchCreated`, `WatchCancelled`, `InsidersSeeded`, `ExitBatchDone` | the executor | Users joining and leaving, extra insiders, the next exit batch | Always (constructor) |
| `Transfer` | each watched token | Insider sales and insider hops | **Only while someone watches it.** Added from inside `react()` on the first watch, removed after the last watcher exits or cancels |

Global launch and exemption events are low volume (about 800 a day on Robinhood Chain). Token transfers are the
expensive stream, so the watcher only listens to tokens someone actually protects, and stops listening when they're done.

## The rules inside `react()`

1. **Insiders are learned on-chain.** At launch: the creator plus every exempted wallet. Exemptions that arrive before
   the launch event (same transaction, different order) are buffered per curve.
2. **Taint.** An insider sending tokens to a fresh wallet makes that wallet an insider too. That's how the
   Sep 2026 ring hid its sells.
3. **A sale is a transfer into a sell path:** the token's Pons curve, the Uniswap V4 `PoolManager`, or a known router.
4. **The count is in share of total supply** (basis points, Pons supply is fixed at 1e27), because a reactive contract
   can't read balances. When insiders' total sales reach a user's line (default 1%), that user exits.
5. **The creator selling even 0.05% of supply exits everyone,** whatever their line.
6. **Batches stay small.** Up to 8 users per `react()`, 4 per callback, every callback at the Omni-safe 1,000,000 gas.
   The executor emits `ExitBatchDone`; the watcher reacts to it and sends the next batch.

## The exit, on Robinhood Chain

`exit(rvm, token, users[], reason, triggerTx)`: only Reactive's callback proxy can call it, and only for our watcher
(`rvm` is filled in by Reactive). For each user, in its own `try`:

1. Skip if the watch isn't active. Delete it (one-shot: it can never sell twice).
2. Amount = the smaller of the user's balance and the approval.
3. Pull the tokens and sell in the same call: the Pons curve `sell()` before graduation, a Uniswap V4 swap after.
   The ETH goes straight to the user.
4. Revert that user's sale if it pays less than their floor (`minOutPerToken`). Their tokens stay put.
5. Anything not sold goes back to the user. The executor ends every call holding no tokens.

## Measured

| | Value | Where |
|---|---|---|
| Insider sale → user sold (13 testnet loops) | median 1.4 s, p90 1.6 s, range 0.6–2.0 s | [`deployments/loops.csv`](../deployments/loops.csv) |
| Exit gas, one user, real Pons curve | 176k | fork test |
| Exit gas, one user, real Uniswap V4 pool | 227k | fork test |
| Exit gas, four users in one callback | 468k (curve), 553k (V4) | fork test |
| Watcher cost per staged rug on Lasna | about 0.215 lREACT (around 14 reactions) | rehearsal |

## Trust and failure

- **Non-custodial.** Users approve one token to the executor. It can only sell, only to the token owner, only inside `exit()`.
- **Only our watcher can trigger a sale,** through Reactive's callback proxy.
- **Funding.** Reactive charges the watcher from its own balance; a watcher in debt is ignored. Fund it with a plain
  transfer and call `coverDebt()`. (`SYSTEM.depositTo()` did not credit it on Lasna: that cost us runs 2–10.)
- **Spam.** Anyone can emit a fake `SnipeTaxExempted`. It costs the watcher a reaction but can't mark wallets on a real
  token, because exemptions only attach to curves that the Pons factory announced.
