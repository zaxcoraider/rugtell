# Rugtell

**Out on the first tell.** Rugtell watches a memecoin's insiders on Robinhood Chain and sells your tokens within seconds of their first dump. Your tokens stay in your wallet until the sale.

> 🚧 Work in progress for the [Reactive Omni Buildathon](https://blog.reactive.network/reactive-omni-buildathon-thirty-days-to-find-out-what-one-second-buys/) (track: *Set It and Forget It*). Not audited. Don't use it with money you can't lose.

## How it works

1. **The brain** (`RugtellReactive`, on Reactive Network): it learns each Pons V2 launch's insiders on-chain (the creator plus every wallet exempted from the snipe tax), follows tokens they move to fresh wallets, and decides when to exit.
2. **The hands** (`RugtellExecutor`, on Robinhood Chain): it holds your exit rule. When the brain calls back, it sells your approved tokens with a slippage floor and sends the ETH to you.

Details: [`docs/architecture.md`](docs/architecture.md).

## Repo layout

```
rugtell/
├── contracts/            Foundry project (Solidity)
│   ├── src/
│   │   ├── core/         Rugtell contracts (RugtellReactive, RugtellExecutor)
│   │   ├── interfaces/
│   │   ├── libraries/
│   │   └── ping/         Phase 1 hello-loop contracts
│   ├── test/
│   │   ├── unit/         Unit + fuzz tests
│   │   ├── fork/         Robinhood mainnet fork tests
│   │   └── mocks/        MockSystem (stand-in for Reactive SYSTEM)
│   ├── script/           Forge deploy scripts
│   └── lib/              forge-std, reactive-lib-omni, openzeppelin (git submodules)
├── web/                  Web app (Vite + React + viem) — coming in Phase 5
├── scripts/              Shell / TS tooling (deploy helpers, latency, verify-loop)
├── deployments/          Deployed addresses per network (testnet/, mainnet/)
├── docs/                 PRD, architecture, design, rules, phases
├── Makefile              Common tasks: `make help`
└── .env.example          Environment template (copy to .env)
```

## Quick start

```bash
git clone --recursive <repo-url> && cd rugtell
cp .env.example .env          # fill PRIVATE_KEY locally — never commit or share it
make build
make test
```

Requires [Foundry](https://book.getfoundry.sh/) ≥ 1.10.

## Status

| Phase | Status |
|---|---|
| 0 Research + setup | ✅ |
| 1 Hello loop (testnet → mainnet) | 🔄 |
| 2 Core contracts + tests | ⏳ |
| 3 Testnet rehearsal | ⏳ |
| 4 Mainnet | ⏳ |
| 5 Web app + real users | ⏳ |
| 6 Docs, video, submit | ⏳ |

## Limits

Rugtell can't save you from a one-transaction full rug, sells after the insiders' first sale (you save what's left), and can't sell honeypot tokens. Full list: [`docs/prd.md` §9](docs/prd.md).

## License

[MIT](LICENSE)
