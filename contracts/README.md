# Rugtell contracts

Foundry project. Solidity 0.8.30, [`reactive-lib-omni`](https://github.com/Reactive-Network/reactive-lib-omni), OpenZeppelin 5.

```
src/
├── core/
│   ├── RugtellReactive.sol    the watcher, on Reactive Network: learns insiders, counts their sales, requests exits
│   └── RugtellExecutor.sol    the seller, on Robinhood Chain: holds watches, sells on the Pons curve or Uniswap V4
├── interfaces/                Pons V2 curve + the Uniswap V4 PoolManager calls we use
├── libraries/RugtellEvents.sol   event topics (Pons V2 topics verified on-chain) and exit reasons
├── rehearsal/RehearsalPons.sol   TESTNET ONLY: a Pons V2 stand-in that emits the same topics, plus scripted insiders
└── ping/                      the first loop: one event → react() → callback, and a live subscribe from react()
test/
├── unit/                      unit + fuzz tests, and Rehearsal.t.sol: the whole loop in one EVM
├── fork/                      against a live Robinhood Chain mainnet fork: real Pons curve, real Uniswap V4 pool
└── mocks/                     MockSystem (Reactive's system contract), mock curve and pool manager
```

```bash
make build        # compile
make test         # 59 offline tests (unit, fuzz, end-to-end loop)
make fork-test    # 5 tests against Robinhood Chain mainnet state, no real funds
make gas          # gas report
```

The `forge` on some machines is a different tool; the Makefile always calls `~/.foundry/bin/forge`.
