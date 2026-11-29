# Rugtell — Design

> How it looks, how it feels, what it says. Keep it simple: the user is nervous about losing money, so every screen must be calm and clear.

---

## 1. Brand

| Item | Choice |
|---|---|
| Name | **Rugtell** |
| Tagline | **"Out on the first tell."** |
| Idea | Poker "tell" = the small sign a player is bluffing. The insiders' first sale is the tell. |
| Voice | Short, calm, honest. No hype, no "100% safe". Always say what we *can't* do. |
| Logo | A simple eye (or card) mark + wordmark. No shields (avoid the "Guard/Shield" look). |

### Colors
| Use | Color |
|---|---|
| Background | Near-black `#0E0F12` (dark first; memecoin traders live in dark mode) |
| Surface | `#17191F` |
| Text | `#ECEDEF` / muted `#9AA0AA` |
| Brand / action | Warm amber `#F2B544` (a "tell" light) |
| Safe / watching | Green `#3DD68C` |
| Danger / fired | Red `#FF5C5C` |

Font: Inter (UI), JetBrains Mono (addresses, tx hashes, numbers).

---

## 2. Screens

### 2.1 Home
- Headline: **"Insiders sell first. Now you sell right after."**
- Sub: "Rugtell watches a memecoin's insiders on Robinhood Chain and sells your tokens within seconds of their first dump. Your tokens never leave your wallet until the sale."
- One button: **Protect a token**
- Below: 3-step strip: *Paste token → Approve → Forget it.*
- Live counter (from events): watches active · exits fired · median delay.

### 2.2 Protect (main flow)
1. **Paste token address** → we load: name, symbol, price, pool, creator.
2. **Insiders card**: list of creator + earliest buyers, % of supply each holds, total insider %.
   - Big warning badge if insiders hold > 50%.
3. **Your rule** (pre-filled defaults, one "Advanced" toggle):
   - Sell when insiders sell ≥ **10%** of their stack
   - Sell when the creator sells: **on**
   - Sell when liquidity is pulled: **on**
   - Max slippage: **15%**
4. **Buttons:** `Approve token` → `Start watching` (2 wallet txs, clearly numbered "1 of 2", "2 of 2").
5. **Done screen:** "Watching. You can close this page." + link to My watches.

### 2.3 My watches
- One row per token: status pill (**Watching** green / **Fired** red / **Cancelled** grey), insider sold %, a progress bar to your trigger, `Cancel` button.

### 2.4 Exit history / receipt
- "Rugtell sold 1,240,000 PEPEHOOD for 0.18 ETH."
- Timeline: **Insider sale** (tx, time) → **Reactive decision** (tx) → **Your sale** (tx, time) → **Δ 1.6 s**.
- Each tx links to the explorer.

### 2.5 Limits page (always linked in the footer)
Plain list from `prd.md §9`. Honesty is part of the brand.

---

## 3. UX rules
1. Never more than **one main button** per screen.
2. Show **numbers, not adjectives** ("1.6 s", not "lightning fast").
3. Every address shortened `0x12ab…9fe0` with copy + explorer link.
4. Wallet errors in plain English ("You rejected the approval. Nothing happened.").
5. Mobile-first: friends will use it on their phone wallets.
6. Loading states for every chain read (Robinhood RPC can be slow).

---

## 4. Demo video storyboard (< 3 min)

| Time | Scene |
|---|---|
| 0:00–0:20 | Hook: "I've been rugged. So have 53 Robinhood Chain launches: $18.43M taken by one ring." Chart of a staged dump. |
| 0:20–0:40 | The tell: insiders sell in stages. Normal holders see it too late. |
| 0:40–1:20 | Live: paste token → insiders card → approve → start watching (real mainnet). |
| 1:20–2:10 | Staged test: insider wallet sells stage 1 → split screen of the explorer → our sale lands → receipt shows Δ seconds. |
| 2:10–2:35 | How it works: the diagram (brain on Reactive, hands on Robinhood). Insider list + taint built inside `react()`. |
| 2:35–2:55 | Proof: N mainnet loops, median delay, X real users (friends' quotes). Honest limits in one line. |
| 2:55–3:00 | "Rugtell. Out on the first tell." + repo link. |

---

## 5. README layout
1. One-line pitch + 15-second GIF
2. The problem (my story + $18.43M case)
3. How it works (diagram)
4. Live on mainnet: addresses + tx hash table + latency numbers
5. Real users
6. Run it yourself
7. Limits
8. Tests + security notes
