import { getAddress, pad, type Address, type Hex } from 'viem'
import { NET, SUPPLY } from '../config'
import { curveAbi, erc20Abi, ev, executorAbi, reactiveAbi, SNIPE_EXEMPT_TOPIC, TOKEN_LAUNCHED_TOPIC } from '../abi'
import { logsClient, origin, reactive, scanLogs, scanRaw, txTimeMs } from './chain'

const topicAddr = (t: Hex) => getAddress(`0x${t.slice(26)}`)

export type Launch = { curve: Address; creator: Address; block: bigint; tx: Hex }

/** Find the token's launch event on the launchpad factory (newest blocks first). */
export async function findLaunch(token: Address, maxChunks = 40): Promise<Launch | null> {
  const latest = await logsClient.getBlockNumber()
  const t1 = pad(token).toLowerCase() as Hex
  let hi = latest
  for (let i = 0; i < maxChunks && hi >= NET.fromBlock; i++) {
    const lo = hi - NET.logChunk + 1n > NET.fromBlock ? hi - NET.logChunk + 1n : NET.fromBlock
    const logs = await scanRaw(NET.factory, [TOKEN_LAUNCHED_TOPIC, t1], lo, hi)
    if (logs.length) {
      const l = logs[0]
      return { curve: topicAddr(l.topics[2]), creator: topicAddr(l.topics[3]), block: BigInt(l.blockNumber), tx: l.transactionHash }
    }
    if (lo === NET.fromBlock) break
    hi = lo - 1n
  }
  return null
}

export type TokenInfo = {
  token: Address
  name: string
  symbol: string
  curve: Address
  graduated: boolean
  nativeQuote: boolean
  /** wei per 1e18 tokens, if the curve exposes it (rehearsal curve does). */
  price: bigint | null
  balance: bigint
  allowance: bigint
}

export async function loadToken(token: Address, curve: Address, user?: Address): Promise<TokenInfo> {
  const c = { address: curve, abi: curveAbi } as const
  const t = { address: token, abi: erc20Abi } as const
  const [name, symbol, curveToken, graduated, nativeQuote, price, balance, allowance] = await Promise.all([
    origin.readContract({ ...t, functionName: 'name' }),
    origin.readContract({ ...t, functionName: 'symbol' }),
    origin.readContract({ ...c, functionName: 'token' }),
    origin.readContract({ ...c, functionName: 'graduated' }),
    origin.readContract({ ...c, functionName: 'isNativeQuote' }),
    curvePrice(curve),
    user ? origin.readContract({ ...t, functionName: 'balanceOf', args: [user] }) : 0n,
    user ? origin.readContract({ ...t, functionName: 'allowance', args: [user, NET.executor] }) : 0n,
  ])
  if (getAddress(curveToken) !== getAddress(token)) throw new Error('BadCurve')
  // after graduation the curve reserves are frozen → not a price; the user sets the floor by hand (TODO: V4 pool price)
  return { token, name, symbol, curve, graduated, nativeQuote, price: graduated ? null : price, balance, allowance }
}

/** Spot price in wei per 1e18 tokens: rehearsal curve `price()`, else Pons V2 reserves (ETH reserve / token reserve). */
async function curvePrice(curve: Address): Promise<bigint | null> {
  const direct = await origin.readContract({ address: curve, abi: curveAbi, functionName: 'price' }).catch(() => null)
  if (direct !== null) return direct
  const r = await origin.readContract({ address: curve, abi: curveAbi, functionName: 'getReserves' }).catch(() => null)
  return r && r[1] > 0n ? (r[0] * 10n ** 18n) / r[1] : null
}

export type Insider = { wallet: Address; source: 'creator' | 'exempt' | 'followed'; balance: bigint; bps: number }

/** Creator + wallets the creator exempted from the snipe tax at launch + wallets Rugtell followed since. */
export async function loadInsiders(token: Address, launch: Launch): Promise<Insider[]> {
  const exemptLogs = await scanRaw(launch.curve, [SNIPE_EXEMPT_TOPIC], launch.block, launch.block)
  const seen = new Map<Address, Insider['source']>()
  seen.set(launch.creator, 'creator')
  for (const l of exemptLogs) {
    const w = topicAddr(l.topics[1])
    if (!seen.has(w)) seen.set(w, 'exempt')
  }
  const known = await reactive
    .readContract({ address: NET.reactiveContract, abi: reactiveAbi, functionName: 'insidersOf', args: [token] })
    .catch(() => [] as readonly Address[])
  for (const w of known) if (!seen.has(getAddress(w))) seen.set(getAddress(w), 'followed')

  const wallets = [...seen.keys()]
  const bals = await Promise.all(
    wallets.map((w) => origin.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [w] })),
  )
  return wallets.map((w, i) => ({ wallet: w, source: seen.get(w)!, balance: bals[i], bps: Number((bals[i] * 10_000n) / SUPPLY) }))
}

export type ReactiveState = { known: boolean; subscribed: boolean; creatorDumped: boolean; insiderCount: number; activeWatchers: number; soldBps: number }

export async function loadReactiveState(token: Address): Promise<ReactiveState> {
  const r = await reactive.readContract({ address: NET.reactiveContract, abi: reactiveAbi, functionName: 'tokens', args: [token] })
  const [curve, , subscribed, creatorDumped, insiderCount, activeWatchers, insiderSold] = r
  return {
    known: curve !== '0x0000000000000000000000000000000000000000',
    subscribed,
    creatorDumped,
    insiderCount,
    activeWatchers,
    soldBps: Number((insiderSold * 10_000n) / SUPPLY),
  }
}

// ── user's watches + exits ──────────────────────────────────────────────────────

export type ExitRow = {
  user: Address
  token: Address
  amountIn: bigint
  ethOut: bigint
  reason: number
  viaV4: boolean
  triggerTx: Hex
  callbackTx: Hex
  block: bigint
  deltaMs?: number
}

export async function loadExits(user?: Address): Promise<ExitRow[]> {
  const logs = await scanLogs({ address: NET.executor, event: ev.exited, args: user ? { user } : undefined })
  return logs.map((l) => ({
    user: l.args.user!,
    token: l.args.token!,
    amountIn: l.args.amountIn!,
    ethOut: l.args.ethOut!,
    reason: l.args.reason!,
    viaV4: l.args.viaV4!,
    triggerTx: pad(`0x${l.args.triggerTx!.toString(16)}`) as Hex,
    callbackTx: l.transactionHash!,
    block: l.blockNumber!,
  }))
}

export async function withDelta(rows: ExitRow[]): Promise<ExitRow[]> {
  return Promise.all(
    rows.map(async (r) => {
      try {
        const [a, b] = await Promise.all([txTimeMs(r.triggerTx), txTimeMs(r.callbackTx)])
        return { ...r, deltaMs: b - a }
      } catch {
        return r
      }
    }),
  )
}

export type WatchRow = {
  token: Address
  symbol: string
  curve: Address
  status: 'watching' | 'fired' | 'failed' | 'cancelled'
  triggerBps: number
  soldBps: number
  creatorDumped: boolean
  exit?: ExitRow
}

export async function loadMyWatches(user: Address): Promise<WatchRow[]> {
  const [created, exits, failed] = await Promise.all([
    scanLogs({ address: NET.executor, event: ev.watchCreated, args: { user } }),
    loadExits(user),
    scanLogs({ address: NET.executor, event: ev.exitFailed, args: { user } }),
  ])
  const latest = new Map<Address, (typeof created)[number]>()
  for (const l of created) latest.set(l.args.token!, l) // last WatchCreated wins
  const rows = await Promise.all(
    [...latest.entries()].map(async ([token, l]): Promise<WatchRow> => {
      const [w, symbol, rs] = await Promise.all([
        origin.readContract({ address: NET.executor, abi: executorAbi, functionName: 'watches', args: [user, token] }),
        origin.readContract({ address: token, abi: erc20Abi, functionName: 'symbol' }).catch(() => '???'),
        loadReactiveState(token).catch(() => null),
      ])
      const exit = [...exits].reverse().find((e) => e.token === token && e.block >= l.blockNumber!)
      const didFail = failed.some((f) => f.args.token === token && f.blockNumber! > l.blockNumber!)
      const status: WatchRow['status'] = w[0] ? 'watching' : exit ? 'fired' : didFail ? 'failed' : 'cancelled'
      return {
        token,
        symbol,
        curve: l.args.curve!,
        status,
        triggerBps: l.args.triggerBps!,
        soldBps: rs?.soldBps ?? 0,
        creatorDumped: rs?.creatorDumped ?? false,
        exit,
      }
    }),
  )
  return rows.reverse()
}

export type Stats = { watches: number; exits: number; medianMs: number | null; p90Ms: number | null }

export async function loadStats(): Promise<Stats> {
  const [created, exits] = await Promise.all([scanLogs({ address: NET.executor, event: ev.watchCreated }), loadExits()])
  const timed = await withDelta(exits.slice(-25))
  const d = timed.map((r) => r.deltaMs).filter((x): x is number => x !== undefined).sort((a, b) => a - b)
  const q = (p: number) => (d.length ? d[Math.min(d.length - 1, Math.ceil(d.length * p) - 1)] : null)
  const median = d.length ? (d.length % 2 ? d[(d.length - 1) / 2] : (d[d.length / 2 - 1] + d[d.length / 2]) / 2) : null
  return { watches: created.length, exits: exits.length, medianMs: median, p90Ms: q(0.9) }
}

export type FeedRow = ExitRow & { symbol: string }

/** The latest exits on-chain, newest first, with token symbols and measured delay. */
export async function loadRecentExits(n = 6): Promise<FeedRow[]> {
  const rows = (await loadExits()).slice(-n).reverse()
  const [timed, symbols] = await Promise.all([
    withDelta(rows),
    Promise.all(rows.map((r) => origin.readContract({ address: r.token, abi: erc20Abi, functionName: 'symbol' }).catch(() => '???'))),
  ])
  return timed.map((r, i) => ({ ...r, symbol: symbols[i] }))
}
