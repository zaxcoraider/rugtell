# Deployments

One file per network and phase, written by the deploy scripts. Addresses only, never keys.

| Folder | Networks |
|---|---|
| `testnet/` | Reactive Lasna (5318007) + Base Sepolia (84532) |
| `mainnet/` | Reactive (1597) + Robinhood Chain (4663) |

Every live loop (origin tx → reactive tx → callback tx, seconds) also goes in `loops.csv` here.
