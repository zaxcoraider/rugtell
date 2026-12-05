<p align="center">
  <img src="brand/rugtell-banner.png" alt="rugtell. Out on the first tell." width="820">
</p>

<p align="center">
  <b>Non-custodial auto-exit for memecoins on Robinhood Chain.</b><br>
  Rugtell watches the wallets behind a token. When they start dumping, it sells your tokens and sends the ETH to your wallet, about a second later.<br>
  Not a price stop-loss: it watches <i>who</i> sells, so you're out before the price moves much.
</p>

<p align="center">
  <a href="https://github.com/zaxcoraider/rugtell/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/zaxcoraider/rugtell/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Built on Reactive Network" src="https://img.shields.io/badge/built%20on-Reactive%20Network-F2B544?labelColor=0E0F12">
  <img alt="Robinhood Chain" src="https://img.shields.io/badge/chain-Robinhood%20Chain-ECEDEF?labelColor=0E0F12">
  <img alt="Solidity 0.8.30" src="https://img.shields.io/badge/solidity-0.8.30-ECEDEF?labelColor=0E0F12">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-ECEDEF?labelColor=0E0F12"></a>
</p>

---

| Proof | |
|---|---|
| **13 / 13** staged rugs with a funded watcher ended with the holder sold out | Insider sale → holder's sale: **median 1.4 s**, p90 1.6 s, fastest 0.6 s. Every tx is [linked below](#proof-every-loop-on-chain), with why runs 2–10 didn't fire. |
| **0** sells before the line | In every run, insiders first sold 0.6% of supply. Under a 1% line, Rugtell held every time. |
| **64** tests | 59 offline (unit, fuzz, the whole loop in one EVM) and 5 against a **live Robinhood Chain mainnet fork**: real Pons V2 curve, real Uniswap V4 pool. |
| **0** tokens held | The seller contract ends every call with nothing in it. Users only approve one token. |

Built for the [Reactive Omni Buildathon](https://blog.reactive.network/reactive-omni-buildathon-thirty-days-to-find-out-what-one-second-buys/), track **Every Second Counts**.
Status: live on testnet (Base Sepolia ↔ Reactive Lasna). Mainnet contracts aren't deployed. The sale paths for the real
Pons V2 curve and Uniswap V4 pool are tested on a Robinhood Chain mainnet fork.

**Try it:** [rugtell.vercel.app](https://rugtell.vercel.app) (mirror: [GitHub Pages](https://zaxcoraider.github.io/rugtell/)) (testnet; Mainnet in the header shows real insiders).
**Judges:** [`JUDGE.md`](JUDGE.md) is a 5-minute, read-only check. `make verify TX=<any "Your sale" hash>` proves a loop from chain data.

## The problem

Memecoins on Robinhood Chain launch on **Pons V2**. At launch, a creator can mark wallets as exempt from the
anti-sniper tax. In September 2026 one ring used exactly that: across 53 launches it bought with 70–200 linked, pre-exempted
sniper wallets per launch, then sold in stages and took **$18.43M** (reported by The Block and CryptoSlate, Sep 27 2026).

The first stage is small. That's the tell. By the time a holder sees it on a chart, opens a wallet and signs a sale,
the big stages have already landed.

The list of insiders isn't hidden. It's emitted on-chain in the launch transaction. In a 6.5-hour sample of 109 Pons
launches, most exempted only the creator, and one exempted 33 wallets.

## What Rugtell does

1. **Paste a token.** Rugtell shows the insiders: the creator, every wallet it exempted at launch, and any wallet
   they've moved tokens to since. Plus how much of the supply they hold.
2. **Set your line and approve.** For example: *sell me out once insiders have sold 1% of the supply*. The creator
   selling even 0.05% always counts. Add a floor (*never below 50% of today's price*). Two wallet clicks, no deposit.
3. **Close the tab.** No bot, no server, no keeper. Reactive Network watches the chain and calls Rugtell's seller.

<p align="center">
  <img src="docs/media/app-home.jpg" alt="Rugtell home page: an animated chart where insiders sell, the holder exits flat, and the price crashes" width="49%">
  <img src="docs/media/app-insiders.jpg" alt="Rugtell insider check: 28.9% of supply with 6 insider wallets, and a red flag for 4 tax-exempt wallets" width="49%">
</p>

## How it works

Two contracts on two chains. Reactive Network is the part that makes it hands-free: it delivers the token's events to
our watcher, runs its logic on-chain, and sends the sell instruction back. No server or bot of ours is involved in a sale.

```mermaid
sequenceDiagram
    autonumber
    participant I as Insider wallet
    participant P as Pons V2 curve<br/>(Robinhood Chain)
    participant R as RugtellReactive<br/>(Reactive Network)
    participant X as RugtellExecutor<br/>(Robinhood Chain)
    participant U as Holder

    Note over P,R: At launch, the watcher already learned the insiders:<br/>TokenLaunched (creator) + SnipeTaxExempted (wallets)
    U->>X: createWatch(token, 1% line, floor) + approve
    X-->>R: WatchCreated → subscribe to this token's transfers
    I->>P: sell (Transfer insider → curve)
    P-->>R: Transfer log → react(): insiders have now sold 1.1%
    R->>X: callback: exit(token, [holder])
    X->>P: sell the holder's tokens, floor checked
    P->>U: ETH, straight to the holder
    X-->>R: ExitBatchDone → next batch, or unsubscribe
```

| | `RugtellReactive`: the watcher | `RugtellExecutor`: the seller |
|---|---|---|
| Chain | Reactive Network | Robinhood Chain |
| Knows | Insiders per token (creator, exempted, followed), how much they've sold, who's watching | Each holder's rule: line, floor |
| Does | Counts insider sales in `react()`, requests exits in batches | Sells on the Pons curve, or on Uniswap V4 after graduation; pays the holder directly |
| Guards | Only Reactive's system contract can call `react()` | Only Reactive's callback proxy, for our watcher, can call `exit()`; one sale per watch; floor per holder |

**Why this is a Reactive app, not a bot with extra steps:**

- **The insider list is built on-chain.** The watcher subscribes to every Pons launch and exemption, so it already
  knows a token's insiders before anyone protects it.
- **Subscriptions follow demand.** The watcher subscribes to a token's transfers from inside `react()` the moment
  someone protects it, and unsubscribes when the last holder exits or cancels. Busy tokens cost nothing until they matter.
- **It follows the money.** An insider sending tokens to a fresh wallet makes that wallet an insider too: the trick
  the September ring used.
- **It scales in batches.** Up to 8 holders per reaction, 4 per callback, each callback at a flat 1,000,000 gas.
  A fork test sells 4 holders in one callback for 553k gas.

The full design, with every rule and number: [`docs/architecture.md`](docs/architecture.md).

## Proof: every loop on-chain

Testnet rehearsal on Base Sepolia ↔ Reactive Lasna. Each run launches a token on a Pons V2 stand-in that emits the
**same event signatures** as the real one, has five insiders buy, lets a holder protect it with a 1% line, then dumps
in stages. Each row is the full loop: the insider sale that crossed the line, the watcher's `react()` on Lasna
(it emits `InsiderSale` and `ExitRequested`, which carries the insider sale's hash), and the holder's sale that followed.

| Run | Insider sale (crossed the 1% line) | Watcher reacts (Reactive Lasna) | Your sale (Reactive callback) | Gap |
|---|---|---|---|--:|
| RUG1 | [`0xb544280e…`](https://sepolia.basescan.org/tx/0xb544280eafccd80914c2a8ac03414c18373965dd967088c40965093f5b22b028) | [`0x2b24a58a…`](https://lasna.reactscan.net/tx/0x2b24a58a996c24ccf2169c9b645cdd4af12d6fd7677e8c57b8f5dbcc0d7bda83) | [`0xbb0add24…`](https://sepolia.basescan.org/tx/0xbb0add24b16cc26d7ae49a76521886197083b95ab725834e82fce9726c5146db) | **1.6 s** |
| RUG11 | [`0x0e8f2f46…`](https://sepolia.basescan.org/tx/0x0e8f2f46760b5765f21a338e30eb784239e98bde01d7fb3e9b70257c802a5af0) | [`0x57453f4a…`](https://lasna.reactscan.net/tx/0x57453f4ae7724e2eec0f1937e9aef61e48db0826a2588974ce9b4402656b25dd) | [`0x6ada8ee8…`](https://sepolia.basescan.org/tx/0x6ada8ee8288d0abd1295b609d8bb5846e9f79b7e9cd3bcced243bda77ad846d8) | **1.0 s** |
| RUG12 | [`0xbd2b812d…`](https://sepolia.basescan.org/tx/0xbd2b812dfc4817ddc274353903bcc1a9f21bd9d4d0f0d39571babad3e0432f69) | [`0x273b482d…`](https://lasna.reactscan.net/tx/0x273b482da718170c014edc359e9baa5ecdbed15ee9335f6cdf763ae698daba7e) | [`0x76575b00…`](https://sepolia.basescan.org/tx/0x76575b00ddb5749b132ed5d4bedb2ed1b318f00b25f1cb3cf6a5ed2cb3b55714) | **1.4 s** |
| RUG13 | [`0xd172e41b…`](https://sepolia.basescan.org/tx/0xd172e41b55657ab73b420ff74c40cf3925c40cb556df922ac1f49db245050fdc) | [`0x0a428ccc…`](https://lasna.reactscan.net/tx/0x0a428cccd7855c3a196f4e2955195a6b8401096924701a10fa0acc83d95e4b3f) | [`0x381b8130…`](https://sepolia.basescan.org/tx/0x381b81301261e665c2f78eea5876fab5e4dc89111a17910c8d8b99855ca191df) | **0.8 s** |
| RUG14 | [`0x1c5d7682…`](https://sepolia.basescan.org/tx/0x1c5d76827334f57f817cb28655c7de77b807b06d896ea92cad928954a27a4baf) | [`0x3cac9af1…`](https://lasna.reactscan.net/tx/0x3cac9af1e5e5479a79a7cca41f577c881d4064aac572733f889c85ad6ab3f930) | [`0x3a0919f9…`](https://sepolia.basescan.org/tx/0x3a0919f9982f25f0c604e19c65c3b62d4fdbe4683e0540f6f90fe48103e46a54) | **0.6 s** |
| RUG15 | [`0x1ddd5523…`](https://sepolia.basescan.org/tx/0x1ddd5523b7c101a8fff07f39d788590be8aa3b440603b77d100508c439007779) | [`0xab4e85f2…`](https://lasna.reactscan.net/tx/0xab4e85f2abde8a4800fe82ff1f3ae55290604e0fd361a4ff8aca5131318ff013) | [`0xe9698e46…`](https://sepolia.basescan.org/tx/0xe9698e46f72a51df469347bd2b4331d25e354558253fac502bdc33d99067a779) | **1.2 s** |
| RUG16 | [`0x28342dab…`](https://sepolia.basescan.org/tx/0x28342dab72e9134e06ce9f4a4a1bed68a24b7b7885d789c0417b23e23781fe7a) | [`0x5d623525…`](https://lasna.reactscan.net/tx/0x5d623525468fdbbf18c8edda432518efddbcd6621ca973e1a1ced687830a6c5d) | [`0x38c45082…`](https://sepolia.basescan.org/tx/0x38c450827ca0dd7f3fea33d637ae788a87c79641931ae0f0bc2cdac122bc1c2b) | **1.0 s** |
| RUG17 | [`0x32d0c20a…`](https://sepolia.basescan.org/tx/0x32d0c20a767f8880fa9e6c992e69917f62d9f2c67245811c2aaeb06acfc420a5) | [`0x354fdbed…`](https://lasna.reactscan.net/tx/0x354fdbed8fd9e2b93c81643e83fec4f14a881d475905e7604c235c6e81d2595a) | [`0x277d5825…`](https://sepolia.basescan.org/tx/0x277d582524a72aee1265373140a41e0de0780243a3d2fc22c96125738aebdfa7) | **1.4 s** |
| RUG18 | [`0x2efd611e…`](https://sepolia.basescan.org/tx/0x2efd611ed6899d139aa739ef704193f7fa6fb8cf69ab3fc75b4ea9e6964b4531) | [`0x53d1cd28…`](https://lasna.reactscan.net/tx/0x53d1cd28838cb9b42afbcd7027fe24262549be1690839f56b8091294b855e397) | [`0x8e0255f9…`](https://sepolia.basescan.org/tx/0x8e0255f912799694696b06000494d05013e1004f27f634d3d2ee777010468d5e) | **1.6 s** |
| RUG19 | [`0xc21c6d6f…`](https://sepolia.basescan.org/tx/0xc21c6d6f34fac840958f22d8d42573d355c86a17b2dc10d461134e7499801827) | [`0x893f96ca…`](https://lasna.reactscan.net/tx/0x893f96ca0837942eb17d53bb245489b31844d2b19349b2fbb85144d75840528f) | [`0x041ff58b…`](https://sepolia.basescan.org/tx/0x041ff58bd141a85d2fbb9b8ce11f8d7fe9e263c74c98de7ecc86ea6c4c12d2c0) | **1.0 s** |
| RUG20 | [`0xc735a837…`](https://sepolia.basescan.org/tx/0xc735a8374485473ec0308357d7dbf16683669c3c7b9e1dcfbc651e72f3831fa2) | [`0x277b6e93…`](https://lasna.reactscan.net/tx/0x277b6e9339b47b4e15627e2f84247bbca183570599b0d58f008aefdbee0f989e) | [`0x948728eb…`](https://sepolia.basescan.org/tx/0x948728eb8b924138fe39b999c5b93ed8717326babf20aeaf3375245ce00ddfb5) | **1.4 s** |
| LIVE1, protected from the web app with a browser wallet | [`0x810b16d8…`](https://sepolia.basescan.org/tx/0x810b16d8d996c21c512f176806a7e6f5a379ac838c288a219c7d4a54cfe0eec9) | [`0xa5a6c612…`](https://lasna.reactscan.net/tx/0xa5a6c612ea6c3b6d73b1a8a0af16f1262905621360b2f0dd7f3548ec0c83566a) | [`0x5da24ae9…`](https://sepolia.basescan.org/tx/0x5da24ae917b9b9c1f25ae1c8bd2c3bca5edb13fe0b3f68a210e02591f335a66b) | **1.6 s** |
| PRAC1, protected on [rugtell.vercel.app](https://rugtell.vercel.app) with a browser wallet | [`0x859d4fce…`](https://sepolia.basescan.org/tx/0x859d4fced649c2f2886612034866ec06be68e2686de4b82cb609af43110decfd) | [`0xea4f7766…`](https://lasna.reactscan.net/tx/0xea4f77668adbce51d6affbeeaf74d427b41c06e956f751d1d674af8574a32383) | [`0x02597f60…`](https://sepolia.basescan.org/tx/0x02597f60222e064bb62922bd57839638d118c829f742dfba5db359f3034bc974) | **2.0 s** |

Gaps use Base Sepolia's millisecond block timestamps. Raw data: [`deployments/loops.csv`](deployments/loops.csv).
Contracts: [`deployments/`](deployments). Runs 2–10 never fired: the watcher had run into debt with Reactive and was
paused. What we changed is in [Lessons](#lessons-from-building-on-reactive).

**Measured on a Robinhood Chain mainnet fork** (real contracts, no real funds): one holder sold through the real Pons
curve for 176k gas, through the real Uniswap V4 pool for 227k, and four holders in one callback for 468k / 553k.

## Run it yourself

You need [Foundry](https://getfoundry.sh) and Node 22.

```bash
git clone --recurse-submodules https://github.com/zaxcoraider/rugtell
cd rugtell

make verify TX=0x5da24ae917b9b9c1f25ae1c8bd2c3bca5edb13fe0b3f68a210e02591f335a66b   # check one loop on-chain

make test          # 59 offline tests: unit, fuzz, and the whole loop in one EVM
make fork-test     # 5 tests on a live Robinhood Chain mainnet fork (reads only, no keys)

make web-install
make web-dev       # http://localhost:5173: switch Testnet / Mainnet in the header
```

On **Testnet**, the app runs against the deployed rehearsal; paste any token from
[`rehearsal-runs.csv`](deployments/testnet/rehearsal-runs.csv). On **Mainnet**, you can already check any real Pons V2 token
and its insiders. Protecting opens when the mainnet contracts are live.

**Stage a rug yourself** (testnet, needs a little Base Sepolia ETH and lREACT):

```bash
cp .env.example .env              # fill PRIVATE_KEY with a fresh test wallet. Never commit it.
make rehearsal-deploy             # launchpad stand-in + seller on Base Sepolia, watcher on Lasna
make rehearsal-run SYM=RUG21      # launch, insiders buy, you protect, they dump in stages
make rehearsal-loops              # adds the loop to loops.csv, prints median / p90
```

## Repository

```
rugtell/
├── contracts/          Solidity (Foundry): the watcher, the seller, tests       → contracts/README.md
│   ├── src/core/         RugtellReactive.sol, RugtellExecutor.sol
│   ├── src/rehearsal/    testnet-only Pons V2 stand-in + scripted insiders
│   ├── src/ping/         the first event → react() → callback loop
│   └── test/             unit · fuzz · end-to-end loop · Robinhood mainnet fork
├── web/                The app (Vite, React, viem): check insiders, protect, receipts
├── scripts/            Rehearsal, hello-loop and verify-loop scripts            → scripts/README.md
├── deployments/        Addresses and every recorded loop                        → deployments/README.md
├── docs/
│   ├── architecture.md   How it works, as built
│   └── planning/         The original plan, rules and phases
├── brand/              Logo, icons, banner                                       → brand/README.md
└── Makefile            make help
```

## Limits

Rugtell is useful because it's honest about what it can't do.

- **It sells after the first insider sale, never before.** The first sale always lands. Rugtell gets you out in the
  seconds after, before the bigger stages.
- **It only sees insiders it can link on-chain:** the creator, the exempted wallets, and wallets they send tokens to.
  A dev who buys with unconnected wallets can slip past it.
- **It can sell you out when insiders are only taking some profit.** Out early, sometimes too early.
- **A floor can block a sale.** If the price is already under your floor when the sale runs, you keep the tokens.
- **Pons V2 tokens quoted in ETH only,** for now.
- **It depends on Reactive Network.** If Reactive stalls, the sale is late or doesn't happen.
- **Not audited.** Hackathon code. Use only what you can afford to lose.

## Lessons from building on Reactive

Things we learned the hard way, in case they save someone else a day:

- **Fund the reactive contract with a plain transfer, then call `coverDebt()`.** `SYSTEM.depositTo(contract)` succeeded
  on Lasna but didn't credit the contract. It ran on credit for one rug, then Reactive paused it for debt. Check
  `SYSTEM.debt(contract)` before every run; our script now refuses to start while it's above zero.
- **Subscribing from inside `react()` works** and is the right way to follow demand. Confirmed live within 3 seconds.
- **Cost per reaction on Lasna is about 0.015 lREACT.** A full staged rug was about 14 reactions.
- **Keep every callback at 1,000,000 gas** and batch to fit: measure the real exit on a fork first.
- **`sepolia.base.org` caps `eth_getLogs` at 200 blocks.** Use another RPC for scans.

## License

[MIT](LICENSE). Brand assets in [`brand/`](brand) are part of the project; Inter Tight is under the SIL Open Font License.
