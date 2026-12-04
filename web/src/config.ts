import { defineChain, type Address, type Chain } from 'viem'
import { baseSepolia } from 'viem/chains'

/** One Rugtell setup: the chain where tokens trade (origin = destination) + the Reactive chain. */
export type Network = {
  key: 'testnet' | 'mainnet'
  label: string
  origin: Chain
  /** RPC used for wide getLogs scans (some public RPCs cap log ranges hard). */
  logsRpc: string
  /** Max blocks per getLogs call on logsRpc. */
  logChunk: bigint
  /** Optional Blockscout API: full-history log reads in one request (the RPC fills in the newest blocks). */
  logsApi?: string
  /** First block worth scanning (Rugtell executor deploy). */
  fromBlock: bigint
  explorer: string
  reactive: Chain
  reactiveExplorer: string
  executor: Address
  reactiveContract: Address
  factory: Address
  /** Real launchpad name shown in the UI. */
  launchpad: string
  live: boolean
}

export const robinhood = defineChain({
  id: 4663,
  name: 'Robinhood Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.mainnet.chain.robinhood.com'] } },
  blockExplorers: { default: { name: 'Blockscout', url: 'https://robinhoodchain.blockscout.com' } },
})

export const lasna = defineChain({
  id: 5318007,
  name: 'Reactive Lasna',
  nativeCurrency: { name: 'lREACT', symbol: 'lREACT', decimals: 18 },
  rpcUrls: { default: { http: ['https://lasna-rpc.rnk.dev/'] } },
})

export const reactiveMainnet = defineChain({
  id: 1597,
  name: 'Reactive',
  nativeCurrency: { name: 'REACT', symbol: 'REACT', decimals: 18 },
  rpcUrls: { default: { http: ['https://mainnet-rpc.rnk.dev/'] } },
})

const ZERO = '0x0000000000000000000000000000000000000000' as Address

export const NETWORKS: Record<Network['key'], Network> = {
  // Phase 3 rehearsal deployment (2026-11-29). Tokens come from the rehearsal launchpad.
  testnet: {
    key: 'testnet',
    label: 'Base Sepolia + Lasna',
    origin: baseSepolia,
    logsRpc: 'https://base-sepolia-rpc.publicnode.com',
    logChunk: 49_000n, // publicnode caps eth_getLogs at 50,000 blocks
    logsApi: 'https://base-sepolia.blockscout.com/api',
    fromBlock: 65_124_847n,
    explorer: 'https://sepolia.basescan.org',
    reactive: lasna,
    reactiveExplorer: 'https://lasna.reactscan.net',
    executor: '0xf4ed35868BDCb976E463ef5E103a13827Cbd1253',
    reactiveContract: '0x90eCFBeBCe24CC8fea1FA0407eC0FC7BEB9Cf83f',
    factory: '0xe8dE211242383FA65b4AC1dc5EeB2Caf75ce07dE',
    launchpad: 'Rehearsal launchpad',
    live: true,
  },
  // Filled in after the Phase 4 mainnet deploy.
  mainnet: {
    key: 'mainnet',
    label: 'Robinhood Chain',
    origin: robinhood,
    logsRpc: 'https://rpc.mainnet.chain.robinhood.com',
    logChunk: 1_000_000n,
    fromBlock: 0n,
    explorer: 'https://robinhoodchain.blockscout.com',
    reactive: reactiveMainnet,
    reactiveExplorer: 'https://reactscan.net',
    executor: ZERO,
    reactiveContract: ZERO,
    factory: '0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e',
    launchpad: 'Pons V2',
    live: false,
  },
}

const STORE_KEY = 'rugtell.network'
function pickNetwork(): Network {
  let saved: string | null = null
  try {
    saved = globalThis.localStorage?.getItem(STORE_KEY) ?? null
  } catch {
    /* storage blocked: fall back */
  }
  const key = (saved ?? import.meta.env?.VITE_NETWORK ?? 'testnet') as Network['key']
  return NETWORKS[key] ?? NETWORKS.testnet
}

/** The network the app is using. Chosen by the header switch (saved in this browser). */
export const NET: Network = pickNetwork()

/** Switch network: saved in this browser, then a clean reload of the same page so every client and cache starts fresh. */
export function setNetwork(key: Network['key']) {
  if (key === NET.key) return
  try {
    localStorage.setItem(STORE_KEY, key)
  } catch {
    /* ignore */
  }
  location.reload() // stays on the same page
}

export const SUPPLY = 10n ** 27n // Pons V2 fixed supply (1e9 × 1e18)
export const CREATOR_DUST_BPS = 5 // creator sale ≥ 0.05% of supply → everyone exits
