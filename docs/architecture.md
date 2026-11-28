# Rugtell — Architecture

> Plain version first, details after. Items marked **❓** are not confirmed yet and must be checked in Phase 0.

---

## 1. Big picture

```
        ROBINHOOD CHAIN (4663, mainnet)                     REACTIVE MAINNET (1597)
 ┌──────────────────────────────────────────┐        ┌──────────────────────────────────┐
 │  Memecoin token  (ERC-20)                │ events │  RugtellReactive                 │
 │   Transfer(from=insider, ...)  ──────────┼───────►│   - insider list per token       │
 │                                          │        │   - sold amounts per insider     │
 │  DEX pool (Uniswap / Pons curve ❓)       │ events │   - exit rules per watch         │
 │   Burn / liquidity removed     ──────────┼───────►│   - changes its own subscriptions│
 │                                          │        │                                  │
 │  RugtellExecutor (callback contract)     │ events │   react(log):                    │
 │   WatchCreated / WatchCancelled ─────────┼───────►│     update state                 │
 │                                          │        │     if rule fires →              │
 │   exit(rvm, token, users[]) ◄────────────┼────────┤       requestCallbackV_1_0(...)  │
 │     transferFrom(user) → swap → ETH→user │callback└──────────────────────────────────┘
 └──────────────────────────────────────────┘   via callback proxy
                                                0x476F44b11F5C942c58f4c8E3d0300E5710743585
```

**Two contracts:**
1. **`RugtellExecutor`** (Robinhood) — the hands. Stores watches, does the sell.
2. **`RugtellReactive`** (Reactive) — the brain. Listens, keeps the insider list, decides when to sell.

**Plus:** a small web app and scripts (latency, verify, seeding).

---

## 2. Networks and addresses

| What | Value |
|---|---|
| Reactive mainnet | chain 1597, RPC `https://mainnet-rpc.rnk.dev/`, explorer https://reactscan.net |
| SYSTEM contract (Omni) | `0x8888888888888888888888888888888888888888` |
| Robinhood Chain mainnet | chain 4663, RPC `https://rpc.mainnet.chain.robinhood.com`, explorer https://robinhoodchain.blockscout.com, gas = ETH |
| Robinhood callback proxy | `0x476F44b11F5C942c58f4c8E3d0300E5710743585` (verified on dev.reactive.network, 2026-11-28) |
| **Rehearsal (testnet)** | Reactive Lasna 5318007 + Base Sepolia 84532 (proxy `0x476F44b11F5C942c58f4c8E3d0300E5710743585`) |
| DEX on Robinhood | Uniswap (version ❓), Pons V2 launchpad (bonding curve ❓) — router/factory addresses ❓ |

Robinhood **testnet (46630) is not supported by Reactive**, so all testing is: Foundry unit tests → Robinhood **fork** tests → Lasna + Base Sepolia rehearsal → mainnet.

---

## 3. Core idea: detect sells by **token transfers**, not by pool events

Every DEX sell moves the token **from the seller to a pool** (Uniswap V2 pair, V3 pool, V4 PoolManager, or a launchpad curve).
So a sell = `Transfer(from = X, to = <known pool/sink>)`.

This is DEX-agnostic and lets us filter **by wallet**:

- Subscribe to `Transfer` on the token with **topic1 = insider address** → we only get (and only pay for) events where an insider moves tokens.
- If `to` is a known sink (pool) → it's a **sell**; add `value` to that insider's sold amount.
- If `to` is a normal wallet → **taint**: the insider moved tokens to a new wallet; add that wallet to the insider list and subscribe to it too (up to a cap).

---

## 4. `RugtellReactive` (Reactive mainnet)

Built on `reactive-lib-omni` (`AbstractReactive`, `AbstractPayer`). **No legacy patterns** (no `vmOnly`, no `emit Callback`, no `0x...fffFfF`).

### State
```solidity
struct TokenWatch {
    address sink;              // main pool / curve for this token (more sinks allowed)
    address creator;
    uint16  insiderCount;      // cap: MAX_INSIDERS (e.g. 32)
    uint256 insiderBought;     // total tokens insiders held at seed time
    uint256 insiderSold;       // running total sold to sinks
    bool    fired;             // exit already sent
}
mapping(address token => TokenWatch) tokens;
mapping(address token => mapping(address wallet => bool)) isInsider;
mapping(address token => mapping(address => bool)) isSink;
mapping(address token => Sub[]) subscribers;   // (user, ruleId) from WatchCreated
```

### Subscriptions
| Source | Filter | Why |
|---|---|---|
| `RugtellExecutor` on 4663 | `WatchCreated`, `WatchCancelled`, `InsidersSeeded` | Learn about new users / tokens (registration is itself a reactive event). |
| Token on 4663 | `Transfer`, topic1 = each insider | Insider sells + taint. Cheap: only insider activity. |
| Token on 4663 | `Transfer`, topic1 = creator | Creator sell. |
| Pool on 4663 | liquidity-removal event (V2 `Burn` / V3 `Burn`+`Collect` / V4 `ModifyLiquidity` ❓) | LP pull. |
| (Launch mode, optional) Token on 4663 | `Transfer`, topic1 = pool, only for first N seconds | Learn snipers live; unsubscribe after the window. |

❓ **Can `react()` call `SYSTEM.subscribe()` directly on Omni**, or must it be done in a separate tx? (Legacy needed a callback to the RN copy.) → Phase 0.
❓ Max subscriptions per contract? → Phase 0 / ask in Reactive Telegram.

### Exit rules (checked in `react()`)
Fires when **any** is true (thresholds come from the user's watch; defaults shown):
1. `insiderSold * 10_000 / insiderBought >= insiderSellBps` (default **1000 = 10%**)
2. Creator sends tokens to a sink (any amount above dust).
3. Liquidity removal on the main pool ≥ `lpPullBps` of reserves (default 20%) ❓ needs reserve info → may simplify to "any LP removal by creator/insider".

When fired:
```solidity
SYSTEM.requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0({
    chainId:   4663,
    recipient: executor,
    gasLimit:  1_000_000,                 // NOT 100k–400k: proxy keeps ~130–200k
    payload:   abi.encodeWithSignature(
                 "exit(address,address,address[],uint8)",
                 address(0),              // overwritten with our RVM id
                 token, users, reason)
}));
```
- Batch users: up to ~10 per callback (gas), several callbacks if more.
- Mark `fired = true`, then **unsubscribe** everything for that token (stop paying).
- Max reactive tx gas 900,000 → keep loops bounded (MAX_INSIDERS, MAX_USERS_PER_CALLBACK).

### Funding
- Fund with `SYSTEM.depositTo(address(this))` in REACT. Public `coverDebt()`.
- **Debt > 0 halts the contract** → monitor balance; alert if low.

---

## 5. `RugtellExecutor` (Robinhood mainnet)

Extends `AbstractCallback(callbackProxy, rugtellReactive)`.

### Functions
| Function | Who | What |
|---|---|---|
| `createWatch(token, sink, maxSlippageBps, insiderSellBps, insiders[])` | user | Stores watch, emits `WatchCreated` (+ `InsidersSeeded` with the list). User must `approve(executor, amount)` on the token. |
| `cancelWatch(token)` | user | Emits `WatchCancelled`. |
| `exit(address rvm, token, users[], reason)` | **callback proxy only**, `rvm == rugtellReactive` | For each user: amount = min(balance, allowance); compute `minOut` from live reserves and user slippage; `transferFrom(user → executor)`; swap; send ETH to user. `try/catch` per user so one failure doesn't block others. Emits `Exited(user, token, amountIn, ethOut, reason)`. |
| `receive()` / `depositTo` | anyone | Callback gas is paid in **ETH on Robinhood** via the proxy's `depositTo(executor)`. |

### Safety
- Never holds tokens or ETH between transactions (swap and send in the same call).
- Re-entrancy guard on `exit`.
- Only sells the user's own tokens to the user's own address.
- `minOut` floor; if the price is worse than the floor, the sale is skipped and `ExitSkipped` is emitted.
- Payload first arg is overwritten by Reactive with the RVM id → check it equals our reactive contract.

---

## 6. Insider list: where it comes from

| Mode | How | Trust |
|---|---|---|
| **Seeded (MVP)** | Web app reads token history (Blockscout API): creator + first N buyers (e.g. first 60 s or first 30 buys) → passed in `createWatch(..., insiders[])` → emitted on-chain → reactive contract reads it from the event. | List is public and checkable in the tx; anyone can verify. |
| **Learned (always on)** | Taint: insider sends tokens to a new wallet → new wallet becomes insider. | Fully on-chain. |
| **Launch mode (nice to have)** | Subscribe to `Transfer(from=pool)` for the first N seconds after pool creation. | Fully on-chain, costs more. |

If two users seed different lists for the same token, the reactive contract **merges** them (up to the cap).

---

## 7. Web app

- Static site (Vite + React + viem + wagmi), hosted on Vercel / GitHub Pages.
- Pages: Home → Protect (paste token) → My watches → Exit history. See `design.md`.
- Reads: Robinhood RPC + Blockscout API. No backend for MVP.
- Optional: tiny Telegram bot that listens to `Exited` events (N1).

---

## 8. Scripts / tooling

| Script | Purpose |
|---|---|
| `script/Deploy*.s.sol` | Foundry deploy for both contracts + funding. |
| `scripts/latency.ts` | For each `Exited`: find the trigger tx (insider sale) → print Δt in seconds, median, p90. |
| `scripts/verify-loop.ts` | Judges run it: prints origin tx → reactive tx → callback tx for each loop. |
| `scripts/stage-rug.ts` | Testnet: deploy test token + pool, add insiders, sell in stages. |
| Reactive MCP | `check_rc_source`, `get_rc_health`, `decode_callback` (used by top teams). |

Repo layout: see `README.md` → "Repo layout" (contracts/, web/, scripts/, deployments/, docs/).

---

## 9. Costs (to measure in Phase 1, numbers below are placeholders)

| Item | Paid in | Driver |
|---|---|---|
| Each `react()` | REACT (Reactive mainnet) | Number of matched events (insider moves, watch events). |
| Each callback | ETH on Robinhood (via proxy deposit) | ~1M gas limit × Robinhood gas price. |
| Deploys | REACT + ETH | One-time. |

Budget rule: no mainnet spend without the user's OK. Write real numbers into `../notes/memory.md` (private) after Phase 1.

---

## 9b. Phase 0 update (2026-11-28) — overrides sections above where they disagree
- Main venue = **Pons V2**: per-token bonding curve → graduates to **Uniswap V4** (PoolManager `0x8366a39cc670b4001a1121b8f6a443a643e40951`). LP is **locked forever** → LP-removal rule moves to the cut list.
- Sinks: the token's **curve** (from `TokenLaunched` topic2), the **V4 PoolManager**, and a small admin list of **known routers** (Universal Router `0x06afBA43fd06227fA663b0dAeCF536F6eaA6BF99`, Pons router `0xe33e9e479df8802cb0866d5d05258bec4cf62948`, …).
- **On-chain insider seeding:** `RugtellReactive` subscribes to Pons factory `TokenLaunched` and to `SnipeTaxExempted` (topic0 only, any curve). For every launch it stores creator + exempt wallets. When a user watches a token, insiders are already known, so the web app doesn't have to seed them. Off-chain seeding stays only for non-Pons tokens.
- Red-flag score shown in the UI: exempt wallet count (normal = creator only; 6–33 seen in the wild).
- Full details and topic0 values: `memory.md → Phase 0 findings`.

## 9c. Phase 2 update (2026-11-28) — final contract design
- **One subscription per watched token** (`Transfer`, any from/to), filtered inside `react()`. Per-insider subscriptions were dropped (33 insiders × subscribe cost risked the 900k gas cap).
- **Trigger = insider cumulative sells as bps of total supply** (Pons supply fixed at 1e27). Reactive can't read balances, so a % of supply is the only number it can know for sure. Default 100 bps (1%).
- **Creator rule:** a creator sale ≥ 0.05% of supply exits every watcher.
- **Batching:** ≤ 8 users per `react()` (4 per callback, gas 600k + 400k/user). The executor emits `ExitBatchDone(token)`, and the reactive contract reacts to it by sending the next batch.
- **Venues:** curve `sell(tokensIn, minOut, recipient)` before graduation; Uniswap V4 `PoolManager.unlock → swap → sync/settle → take` after. Pool key = (ETH, token, 0, 200, PonsV2MemeHook).
- **Price floor:** `minOutPerToken` (wei per 1e18 tokens) per watch; 0 = none.
- Fork-tested on live mainnet state: curve exit 176k gas, V4 exit 193k gas.

## 10. Open questions (Phase 0)

1. ❓ Which Uniswap version(s) run on Robinhood? Router/factory addresses? Do Pons V2 tokens trade on a bonding curve first, then migrate?
2. ❓ Can `react()` subscribe/unsubscribe directly on Omni?
3. ❓ Subscription count limits and per-event cost on Reactive mainnet.
4. ❓ How to get REACT on mainnet (exchange? bridge?) — real money, user's decision.
5. ❓ Does Robinhood Blockscout have a free API for token transfer history (for seeding)?
6. ❓ Any Robinhood Chain tokens with fee-on-transfer / sell tax → need `swapExactTokensForETHSupportingFeeOnTransferTokens`.
