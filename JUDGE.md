# Judging Rugtell in 5 minutes

Track: **Set It and Forget It**. Network: **testnet**, Base Sepolia (84532) ↔ Reactive Lasna (5318007).
Everything below is read-only. You don't need keys or test funds.

## 1. See a loop on-chain (1 min)

Pick any row in the [README proof table](README.md#proof-every-loop-on-chain). Each row has three txs:

1. **Insider sale** on Base Sepolia: one of the token's insiders sells on the curve.
2. **Watcher reacts** on Reactive Lasna: `react()` counts the sale and emits `InsiderSale` and `ExitRequested`.
   `ExitRequested` carries the insider sale's hash, so the row links up end to end.
   [`RugtellReactive` on Reactscan](https://lasna.reactscan.net/address/0x90eCFBeBCe24CC8fea1FA0407eC0FC7BEB9Cf83f).
3. **Your sale** on Base Sepolia, about a second after step 1. It's sent to Reactive's callback proxy
   `0x476F…3585`, which calls `RugtellExecutor.exit()`. The holder's tokens are sold and the ETH goes to the holder.

## 2. Check it with one command (1 min)

Needs [Foundry](https://getfoundry.sh) and `jq`.

```bash
make verify TX=0x5da24ae917b9b9c1f25ae1c8bd2c3bca5edb13fe0b3f68a210e02591f335a66b
```

```
Callback tx 0x5da24ae9…
  ✔ succeeded
  ✔ sent by Reactive Network through the callback proxy 0x476F44b11F5C942c58f4c8E3d0300E5710743585
  ✔ RugtellExecutor emitted 1 Exited event(s)
    holder 0xe875…EeC8 sold 20000000.0 of token 0xae02…7914 for 0.00002 ETH (reason 1, V4: false)
  ✔ triggered by insider sale 0x810b16d8…
```

The `Exited` event stores the hash of the insider sale that triggered it, so the script follows the
link back by itself. That run was protected from the web app with a browser wallet. Any "Your sale" hash
from the README works.

## 3. Run the tests (2 min)

```bash
git clone --recurse-submodules https://github.com/zaxcoraider/rugtell && cd rugtell
make test        # 59 offline: unit, fuzz, and the whole event → react() → callback loop in one EVM
make fork-test   # 5 on a live Robinhood Chain mainnet fork: real Pons V2 curve and real Uniswap V4 pool
```

## 4. Try the app (1 min)

```bash
# Live: https://zaxcoraider.github.io/rugtell/   or run it locally:
make web-install && make web-dev   # http://localhost:5173
```

- **Mainnet** (header switch): paste any real Pons V2 token on Robinhood Chain to see its insiders and how
  much of the supply they hold. This reads live mainnet data.
- **Testnet**: "Get test tokens", set a line, and protect. Needs a little Base Sepolia ETH.

## Where to look, by judging criterion

| Criterion | Look at |
|---|---|
| **Execution** | 12 of 12 funded staged rugs ended with the holder sold out. Median gap 1.3 s, p90 1.6 s ([`loops.csv`](deployments/loops.csv)). 0 sales before the line. 64 tests. |
| **Integration** | `react()` builds the insider list from launch events, **subscribes to a token from inside `react()`** when someone protects it, unsubscribes when the last holder leaves, follows insider transfers to new wallets, and batches exits (`ExitBatchDone` → next batch). [`RugtellReactive.sol`](contracts/src/core/RugtellReactive.sol) |
| **Usefulness** | A September 2026 ring took $18.43M from 53 Robinhood Chain launches using pre-exempted sniper wallets that sold in stages. Rugtell sells after the first stage. Non-custodial: approve one token, no deposit. |
| **Craft** | [`docs/architecture.md`](docs/architecture.md), [Limits](README.md#limits), [Lessons from building on Reactive](README.md#lessons-from-building-on-reactive). |

## Honest status

- **Testnet only.** The mainnet contracts aren't deployed. The tokens on testnet come from a Pons V2 stand-in that
  emits the **same event signatures** as the real factory, so the watcher code is unchanged. The real curve
  and V4 sale paths are tested on a mainnet fork.
- Runs 2–10 never fired because the watcher was paused for debt with Reactive. The cause and the fix are in the README.
- Not audited.
