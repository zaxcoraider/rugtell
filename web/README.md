# Rugtell web app

Vite + React + TypeScript + viem. No backend: every number comes from on-chain reads and events.

```bash
npm install
npm run dev                       # testnet rehearsal deployment (default)
VITE_NETWORK=mainnet npm run build  # after the mainnet deploy fills src/config.ts
```

Pages: Home (live stats) · Protect (token → insiders → rule → approve + watch) · My watches (status, progress, exit receipt with Δ seconds) · Limits.
Wallet: any injected browser wallet (MetaMask, Rabby, Coinbase Wallet, or a phone wallet's in-app browser).
