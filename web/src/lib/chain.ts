import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeEventTopics,
  formatLog,
  http,
  numberToHex,
  parseEventLogs,
  type AbiEvent,
  type Address,
  type GetLogsReturnType,
  type Hex,
  type RpcLog,
  type WalletClient,
} from 'viem'
import { NET } from '../config'

// batch: many reads → one HTTP request (free public RPCs rate-limit hard); retries with backoff
const rpc = (url?: string) => http(url, { batch: { wait: 20 }, retryCount: 4, retryDelay: 400 })
export const origin = createPublicClient({ chain: NET.origin, transport: rpc() })
// wide getLogs: no batching (4 big scans in one HTTP request can pass the timeout) and a longer timeout
export const logsClient = createPublicClient({
  chain: NET.origin,
  transport: http(NET.logsRpc, { retryCount: 4, retryDelay: 600, timeout: 30_000 }),
})
export const reactive = createPublicClient({ chain: NET.reactive, transport: rpc() })

export type Eip1193 = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>
  on?(e: string, f: (...a: never[]) => void): void
  removeListener?(e: string, f: (...a: never[]) => void): void
}
declare global {
  interface Window {
    ethereum?: Eip1193
  }
}

export async function connectWallet(eth: Eip1193): Promise<{ wallet: WalletClient; account: Address }> {
  const [account] = (await eth.request({ method: 'eth_requestAccounts' })) as Address[]
  await ensureChain(eth)
  const wallet = createWalletClient({ account, chain: NET.origin, transport: custom(eth) })
  return { wallet, account }
}

/** Ask the wallet to switch to the app's chain, adding it first if the wallet doesn't know it. */
export async function ensureChain(eth: Eip1193) {
  const want = numberToHex(NET.origin.id)
  if ((await eth.request({ method: 'eth_chainId' })) === want) return
  try {
    await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] })
  } catch (e) {
    // Wallets report "unknown chain" differently (4902, -32603 wrapping 4902, or just a message),
    // so add the chain on any failure except the user pressing reject.
    if ((e as { code?: number }).code === 4001) throw e
    await eth.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: want,
          chainName: NET.origin.name,
          nativeCurrency: NET.origin.nativeCurrency,
          rpcUrls: NET.origin.rpcUrls.default.http,
          blockExplorerUrls: [NET.explorer],
        },
      ],
    })
    if ((await eth.request({ method: 'eth_chainId' })) !== want)
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] })
  }
}

/** Finished scans, so a refresh only reads the blocks added since (keyed by address + event + args + from). */
type ScanEntry = { upTo: bigint; logs: unknown[] }
// kept in localStorage too, so a reload (or a rate-limited explorer API) only costs the newest blocks
const STORE = `rugtell.scan.${NET.origin.id}.${NET.fromBlock}`
const big = (_: string, v: unknown) => (typeof v === 'bigint' ? { $b: v.toString() } : v)
const unbig = (_: string, v: unknown) => (v && typeof v === 'object' && '$b' in v ? BigInt((v as { $b: string }).$b) : v)
const scanCache: Map<string, ScanEntry> = (() => {
  try {
    return new Map(JSON.parse(localStorage.getItem(STORE) ?? '[]', unbig) as [string, ScanEntry][])
  } catch {
    return new Map()
  }
})()
function saveScans() {
  try {
    localStorage.setItem(STORE, JSON.stringify([...scanCache], big))
  } catch {
    /* storage full or blocked: memory cache still works */
  }
}
const PARALLEL = 4n
/** Blocks left to the RPC when the explorer API is used (it can lag a few seconds behind the chain). */
const API_LAG = 2_000n

type ApiLog = { address: Hex; topics: (Hex | null)[]; data: Hex; blockNumber: Hex; blockHash: Hex; transactionHash: Hex; transactionIndex: Hex; logIndex: Hex }

/** One Blockscout request for every matching log in [from, to]. Returns null if the API fails or may be truncated. */
async function apiLogs<E extends AbiEvent>(address: Address, event: E, args: Record<string, unknown> | undefined, from: bigint, to: bigint) {
  if (!NET.logsApi) return null
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const topics = encodeEventTopics({ abi: [event] as any, args: args as any }) as (Hex | Hex[] | null)[]
    const q = new URLSearchParams({ module: 'logs', action: 'getLogs', address, fromBlock: from.toString(), toBlock: to.toString() })
    topics.forEach((t, i) => {
      if (typeof t === 'string') q.set(`topic${i}`, t)
      if (i > 0 && typeof t === 'string') q.set(`topic0_${i}_opr`, 'and')
    })
    const r = await fetch(`${NET.logsApi}?${q}`)
    const j = (await r.json()) as { status: string; message: string; result: ApiLog[] }
    if (j.status !== '1') return j.message?.startsWith('No logs') ? ([] as GetLogsReturnType<E>) : null
    if (j.result.length >= 1000) return null // page limit hit: fall back to the RPC
    const raw = j.result.map((l) => formatLog({ ...l, topics: l.topics.filter(Boolean) as Hex[], removed: false } as unknown as RpcLog))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return parseEventLogs({ abi: [event] as any, logs: raw, args: args as any, strict: true }) as unknown as GetLogsReturnType<E>
  } catch {
    return null
  }
}

/** getLogs over a wide range. Full scans read history from the explorer API in one request when there is one,
 *  otherwise in RPC chunks 4 at a time; results are cached so later calls only read new blocks.
 *  With stopAfter: newest chunk first, one at a time. */
export async function scanLogs<E extends AbiEvent>(opts: {
  address: Address
  event: E
  args?: Record<string, unknown>
  from?: bigint
  to?: bigint
  stopAfter?: number
}): Promise<GetLogsReturnType<E>> {
  const to = opts.to ?? (await logsClient.getBlockNumber())
  const from = opts.from ?? NET.fromBlock
  const get = (lo: bigint, hi: bigint) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    logsClient.getLogs({ address: opts.address, event: opts.event, args: opts.args as any, fromBlock: lo, toBlock: hi }) as Promise<GetLogsReturnType<E>>

  if (opts.stopAfter) {
    const out: GetLogsReturnType<E>[number][] = []
    for (let hi = to; hi >= from; hi -= NET.logChunk) {
      const lo = hi - NET.logChunk + 1n > from ? hi - NET.logChunk + 1n : from
      out.unshift(...(await get(lo, hi)))
      if (out.length >= opts.stopAfter || lo === from) break
    }
    return out as GetLogsReturnType<E>
  }

  const key = JSON.stringify([opts.address, opts.event.name, opts.args ?? null, from.toString()])
  const hit = opts.to === undefined ? scanCache.get(key) : undefined
  let start = hit ? hit.upTo + 1n : from
  const fresh: GetLogsReturnType<E>[number][] = []
  if (to - start > API_LAG * 2n) {
    const old = await apiLogs(opts.address, opts.event, opts.args, start, to - API_LAG)
    if (old) {
      fresh.push(...old)
      start = to - API_LAG + 1n
    }
  }
  const ranges: [bigint, bigint][] = []
  for (let lo = start; lo <= to; lo += NET.logChunk) ranges.push([lo, lo + NET.logChunk - 1n < to ? lo + NET.logChunk - 1n : to])
  for (let i = 0; i < ranges.length; i += Number(PARALLEL)) {
    const parts = await Promise.all(ranges.slice(i, i + Number(PARALLEL)).map(([lo, hi]) => get(lo, hi)))
    for (const p of parts) fresh.push(...p)
  }
  const logs = [...((hit?.logs ?? []) as GetLogsReturnType<E>[number][]), ...fresh]
  if (opts.to === undefined) {
    scanCache.set(key, { upTo: to, logs })
    saveScans()
  }
  return logs as GetLogsReturnType<E>
}

/** Raw-topic getLogs (for Pons events whose names we don't know). */
export async function scanRaw(address: Address, topics: (Hex | null)[], from: bigint, to: bigint) {
  return logsClient.request({
    method: 'eth_getLogs',
    params: [{ address, topics, fromBlock: numberToHex(from), toBlock: numberToHex(to) }],
  }) as Promise<{ topics: Hex[]; blockNumber: Hex; transactionHash: Hex; data: Hex }[]>
}

/** Block timestamp in ms (uses the ms field where the chain provides it). */
const tsCache = new Map<Hex, number>()
export async function txTimeMs(hash: Hex): Promise<number> {
  const hit = tsCache.get(hash)
  if (hit) return hit
  const r = await origin.getTransactionReceipt({ hash })
  const b = await origin.getBlock({ blockNumber: r.blockNumber })
  const ms = (b as unknown as { timestampMs?: Hex }).timestampMs
  const v = ms ? Number(BigInt(ms)) : Number(b.timestamp) * 1000
  tsCache.set(hash, v)
  return v
}

// ── formatting ──────────────────────────────────────────────────────────────────

export const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '')
export const txUrl = (h: string) => `${NET.explorer}/tx/${h}`
export const addrUrl = (a: string) => `${NET.explorer}/address/${a}`
export const reactiveAddrUrl = (a: string) => `${NET.reactiveExplorer}/address/${a}`

export function pct(bps: number, digits = 2) {
  return `${(bps / 100).toFixed(digits).replace(/\.?0+$/, '')}%`
}

export function fmtAmount(v: bigint, decimals = 18, digits = 4) {
  const s = Number(v) / 10 ** decimals
  if (s === 0) return '0'
  if (s >= 1e9) return `${(s / 1e9).toFixed(2)}B`
  if (s >= 1e6) return `${(s / 1e6).toFixed(2)}M`
  if (s >= 1e3) return `${(s / 1e3).toFixed(2)}K`
  if (s < 10 ** -digits) return `<${10 ** -digits}`
  return s.toFixed(digits).replace(/\.?0+$/, '')
}

/** Wallet / RPC errors in plain English. */
export function plainError(e: unknown): string {
  const msg = String((e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? e)
  if (msg === 'NO_WALLET') return 'No wallet found. Open this page in your wallet app’s browser (MetaMask, Rabby, Coinbase Wallet).'
  if (/reject|denied|4001/i.test(msg)) return 'You rejected it in your wallet. Nothing happened.'
  if (/insufficient funds/i.test(msg)) return `Not enough ${NET.origin.nativeCurrency.symbol} for gas.`
  if (/BadCurve/i.test(msg)) return `That curve doesn’t belong to this token on ${NET.launchpad}.`
  if (/NotNativeQuote/i.test(msg)) return 'This token trades against a non-ETH quote. Rugtell supports ETH-quoted tokens only for now.'
  if (/BadTrigger/i.test(msg)) return 'Trigger must be between 0.01% and 50%.'
  return msg.length > 200 ? msg.slice(0, 200) + '…' : msg
}
