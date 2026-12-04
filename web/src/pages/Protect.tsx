import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { isAddress, maxUint256, getAddress, parseEther, type Hex } from 'viem'
import { NET, setNetwork } from '../config'
import { curveAbi, erc20Abi, executorAbi } from '../abi'
import { fmtAmount, origin, pct, plainError, txUrl } from '../lib/chain'
import { findLaunch, loadInsiders, loadReactiveState, loadToken, type Insider, type Launch, type ReactiveState, type TokenInfo } from '../lib/data'
import { useWallet } from '../wallet'
import { Addr, ErrorBox } from '../ui'
import { AnimatePresence, motion } from 'motion/react'

const TRIGGERS = [50, 100, 200, 500] // bps of total supply sold by insiders
const FLOORS = [25, 50, 75] // % of today's price we refuse to sell under

type Loaded = { launch: Launch; info: TokenInfo; insiders: Insider[]; rs: ReactiveState | null }

export default function Protect() {
  const { account, connect } = useWallet()
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string>()
  const [d, setD] = useState<Loaded>()

  const [trigger, setTrigger] = useState(100)
  const [floorPct, setFloorPct] = useState(50)
  const [manualFloor, setManualFloor] = useState('') // ETH per 1M tokens, when the curve has no price view
  const [unlimited, setUnlimited] = useState(false)
  const [step, setStep] = useState<'rule' | 'approving' | 'watching' | 'done'>('rule')
  const [txs, setTxs] = useState<Hex[]>([])

  const [params] = useSearchParams()
  const [linkCopied, setLinkCopied] = useState(false)

  // Share links: #/protect?token=0x…&net=testnet open the token straight away (on the link's network).
  useEffect(() => {
    const t = params.get('token')?.trim()
    const net = params.get('net')
    if ((net === 'testnet' || net === 'mainnet') && net !== NET.key) return setNetwork(net) // reloads, then runs again
    if (t && isAddress(t)) {
      setInput(t)
      load(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  function copyShareLink(token: string) {
    const url = `${location.origin}${location.pathname}#/protect?token=${token}&net=${NET.key}`
    navigator.clipboard.writeText(url)
    setLinkCopied(true)
    setTimeout(() => setLinkCopied(false), 1500)
  }

  async function load(addr?: string) {
    setErr(undefined)
    setD(undefined)
    setStep('rule')
    const v = (addr ?? input).trim()
    if (!isAddress(v)) return setErr('That isn’t a token address (0x… 42 characters).')
    const token = getAddress(v)
    setLoading(true)
    try {
      const launch = await findLaunch(token)
      if (!launch) throw new Error(`No ${NET.launchpad} launch found for this token. Rugtell only supports ${NET.launchpad} tokens.`)
      const [info, insiders, rs] = await Promise.all([
        loadToken(token, launch.curve, account),
        loadInsiders(token, launch),
        loadReactiveState(token).catch(() => null),
      ])
      setD({ launch, info, insiders, rs })
    } catch (e) {
      setErr(plainError(e))
    } finally {
      setLoading(false)
    }
  }

  // re-read balance/allowance when the wallet connects or switches account
  const loadedToken = d?.info.token
  useEffect(() => {
    if (!account || !loadedToken || !d) return
    loadToken(loadedToken, d.launch.curve, account).then((info) => setD((cur) => (cur && cur.info.token === info.token ? { ...cur, info } : cur)), () => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, loadedToken])

  function minOutPerToken(): bigint | null {
    if (!d) return null
    if (d.info.price !== null) return (d.info.price * BigInt(floorPct)) / 100n
    const f = Number(manualFloor)
    if (!manualFloor || !(f > 0)) return null
    return BigInt(Math.floor((f / 1e6) * 1e18)) // ETH per 1M tokens → wei per 1e18 tokens
  }

  async function go() {
    if (!d) return
    setErr(undefined)
    const floor = minOutPerToken()
    if (floor === null) return setErr('Set a price floor first. Rugtell never sells at any price.')
    try {
      const w = await connect() // re-checks account + network before every send
      if (!w) return
      const [me] = await w.getAddresses()
      const balance = await origin.readContract({ address: d.info.token, abi: erc20Abi, functionName: 'balanceOf', args: [me] })
      if (balance === 0n)
        return setErr(
          NET.key === 'testnet'
            ? `This wallet holds no ${d.info.symbol} yet. Click “Get test tokens” in the token card above first.`
            : `This wallet holds no ${d.info.symbol}. Buy first, then protect.`,
        )

      const want = unlimited ? maxUint256 : balance
      const allowance = await origin.readContract({ address: d.info.token, abi: erc20Abi, functionName: 'allowance', args: [me, NET.executor] })
      const done: Hex[] = []
      if (allowance < want) {
        setStep('approving')
        const h = await w.writeContract({ account: me, chain: NET.origin, address: d.info.token, abi: erc20Abi, functionName: 'approve', args: [NET.executor, want] })
        done.push(h)
        setTxs([...done])
        await origin.waitForTransactionReceipt({ hash: h })
      }
      setStep('watching')
      const h2 = await w.writeContract({
        account: me,
        chain: NET.origin,
        address: NET.executor,
        abi: executorAbi,
        functionName: 'createWatch',
        args: [d.info.token, d.launch.curve, trigger, floor, []],
      })
      done.push(h2)
      setTxs([...done])
      const r = await origin.waitForTransactionReceipt({ hash: h2 })
      if (r.status !== 'success') throw new Error('The watch transaction failed on-chain.')
      setStep('done')
    } catch (e) {
      setErr(plainError(e))
      setStep('rule')
    }
  }

  const [buying, setBuying] = useState(false)
  async function getTestTokens() {
    if (!d) return
    setErr(undefined)
    setBuying(true)
    try {
      const w = await connect() // re-checks account + network before every send
      if (!w) return
      const [me] = await w.getAddresses()
      const h = await w.writeContract({ account: me, chain: NET.origin, address: d.launch.curve, abi: curveAbi, functionName: 'buy', args: [me], value: parseEther('0.00002') })
      await origin.waitForTransactionReceipt({ hash: h })
      const info = await loadToken(d.info.token, d.launch.curve, me)
      setD({ ...d, info })
    } catch (e) {
      setErr(plainError(e))
    } finally {
      setBuying(false)
    }
  }

  const exemptCount = d?.insiders.filter((i) => i.source === 'exempt').length ?? 0
  const insiderBps = d?.insiders.reduce((a, i) => a + i.bps, 0) ?? 0
  const maxBps = Math.max(1, ...(d?.insiders.map((i) => i.bps) ?? [1]))
  const busy = step === 'approving' || step === 'watching'

  if (step === 'done' && d)
    return (
      <div className="narrow">
        <motion.section className="done" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
          <div className="radar" aria-hidden="true">
            <span />
            <span />
            <span />
            <i />
          </div>
          <h1>Watching {d.info.symbol}</h1>
          <p className="lead">
            You can close this page. Rugtell sells when insiders have sold {pct(trigger)} of the supply, or the moment the creator sells.
          </p>
          <div className="done-txs">
            {txs.map((h, i) => (
              <a key={h} href={txUrl(h)} target="_blank" rel="noreferrer" className="mono">
                {i === 0 && txs.length > 1 ? 'Approval' : 'Watch'} {h.slice(0, 10)}…
              </a>
            ))}
          </div>
          <Link className="btn btn-primary big" to="/watches">
            See my watches
          </Link>
        </motion.section>
      </div>
    )

  return (
    <div className="narrow">
      <header className="page-head">
        <h1>Protect a token</h1>
        <p className="lead">Paste a {NET.launchpad} token. You’ll see who the insiders are before you commit to anything.</p>
      </header>
      <form
        className={`search ${loading ? 'is-loading' : ''}`}
        onSubmit={(e) => {
          e.preventDefault()
          load()
        }}
      >
        <label htmlFor="token" className="sr-only">
          Token address
        </label>
        <input id="token" className="mono" placeholder="0x… token address" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} autoComplete="off" />
        <button className="btn btn-primary" disabled={loading}>
          {loading ? 'Checking…' : 'Check token'}
        </button>
        <span className="scan" aria-hidden="true" />
      </form>
      {loading && <p className="muted small" role="status">Reading the launch, the insiders and their holdings from the chain…</p>}
      <ErrorBox msg={err} />

      <AnimatePresence>
        {d && (
          <motion.div key={d.info.token} className="dossier" initial="hidden" animate="show" exit={{ opacity: 0 }} transition={{ staggerChildren: 0.09 }}>
            <motion.section variants={up} className="panel token-head">
              <div>
                <p className="token-sym">{d.info.symbol}</p>
                <p className="muted">{d.info.name}</p>
              </div>
              <span className="tag">{d.info.graduated ? 'Trading on Uniswap V4' : 'On the bonding curve'}</span>
              <dl className="addr-list">
                <div>
                  <dt>Token</dt>
                  <dd>
                    <Addr a={d.info.token} />
                  </dd>
                </div>
                <div>
                  <dt>Curve</dt>
                  <dd>
                    <Addr a={d.launch.curve} />
                  </dd>
                </div>
                <div>
                  <dt>Launch tx</dt>
                  <dd>
                    <Addr a={d.launch.tx} tx />
                  </dd>
                </div>
              </dl>
              <button className="btn btn-quiet btn-small" onClick={() => copyShareLink(d.info.token)}>
                {linkCopied ? 'Link copied' : 'Copy share link'}
              </button>
              {!d.info.nativeQuote && <p className="error">This token isn’t quoted in ETH. Not supported yet.</p>}
              {NET.key === 'testnet' && d.info.price !== null && (
                <button className="btn btn-quiet btn-small" disabled={buying} onClick={getTestTokens}>
                  {buying ? 'Buying test tokens…' : 'Get test tokens (2% of supply for 0.00002 test ETH)'}
                </button>
              )}
            </motion.section>

            <motion.section variants={up} className="panel">
              <div className="risk">
                <div>
                  <p className={`risk-num ${insiderBps > 2000 ? 'red' : ''}`}>{pct(insiderBps, 1)}</p>
                  <p className="muted">of the supply sits with {d.insiders.length} insider {d.insiders.length === 1 ? 'wallet' : 'wallets'}</p>
                </div>
                {exemptCount > 2 ? (
                  <p className="flag">
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2L12 3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M12 10v5M12 18v.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                    The creator let {exemptCount} wallets skip the snipe tax. That’s how coordinated dumps start.
                  </p>
                ) : (
                  <p className="muted small">{exemptCount === 0 ? 'No wallets' : exemptCount === 1 ? '1 wallet' : `${exemptCount} wallets`} skipped the snipe tax at launch.</p>
                )}
              </div>
              <motion.ul className="ledger" initial="hidden" animate="show" transition={{ staggerChildren: 0.05, delayChildren: 0.15 }}>
                {d.insiders.map((i) => (
                  <motion.li key={i.wallet} variants={up}>
                    <Addr a={i.wallet} />
                    <span className={`role role-${i.source}`}>
                      {i.source === 'creator' ? 'Creator' : i.source === 'exempt' ? 'Tax-exempt at launch' : 'Got tokens from an insider'}
                    </span>
                    <span className="hold">
                      <motion.span
                        className="hold-bar"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: i.bps / maxBps }}
                        transition={{ delay: 0.3, type: 'spring', stiffness: 120, damping: 22 }}
                      />
                    </span>
                    <span className="mono r">{pct(i.bps)}</span>
                  </motion.li>
                ))}
              </motion.ul>
              {d.rs?.known && (
                <p className="muted small">
                  Insiders have already sold <b className="ink">{pct(d.rs.soldBps)}</b> since Rugtell started following this token.
                </p>
              )}
            </motion.section>

            <motion.section variants={up} className="panel">
              <h2 className="panel-title">Your rule</h2>
              <p className="lbl" id="lbl-trigger">
                Sell when insiders have sold this much of the supply
              </p>
              <Segmented label="lbl-trigger" group="trigger" options={TRIGGERS.map((t) => ({ v: t, label: pct(t) }))} value={trigger} onChange={setTrigger} />

              <p className="lbl" id="lbl-floor">
                Never sell below
              </p>
              {d.info.price !== null ? (
                <Segmented label="lbl-floor" group="floor" options={FLOORS.map((f) => ({ v: f, label: `${f}% of today’s price` }))} value={floorPct} onChange={setFloorPct} />
              ) : (
                <input aria-labelledby="lbl-floor" className="mono field" placeholder="ETH per 1,000,000 tokens" value={manualFloor} onChange={(e) => setManualFloor(e.target.value)} />
              )}

              <label className="chk">
                <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} />
                Also cover tokens I buy later (unlimited approval)
              </label>

              <motion.p className="summary" key={`${trigger}-${floorPct}`} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }}>
                Sell {account && d.info.balance > 0n ? <b>{fmtAmount(d.info.balance)}</b> : 'my'} {d.info.symbol} when insiders have sold <b>{pct(trigger)}</b> of the supply, or the
                creator sells. Never below <b>{d.info.price !== null ? `${floorPct}% of today’s price` : 'my floor'}</b>.
              </motion.p>

              {NET.key === 'testnet' && account && d.info.balance === 0n ? (
                <button className="btn btn-primary big wide" disabled={buying} onClick={getTestTokens}>
                  {buying ? 'Buying test tokens…' : 'First, get test tokens'}
                </button>
              ) : (
                <button className={`btn btn-primary big wide ${busy ? 'is-busy' : ''}`} disabled={step !== 'rule' || !NET.live} onClick={go}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={step} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
                      {!NET.live ? 'Protecting opens at mainnet launch' : step === 'approving' ? 'Step 1 of 2: approve in your wallet' : step === 'watching' ? 'Step 2 of 2: confirm the watch' : 'Approve and start watching'}
                    </motion.span>
                  </AnimatePresence>
                </button>
              )}
              <div className="steps-dots" aria-hidden="true">
                <span className={step === 'approving' ? 'on' : step === 'watching' ? 'done' : ''} />
                <span className={step === 'watching' ? 'on' : ''} />
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const up = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 260, damping: 26 } } }

function Segmented<T extends number>({ options, value, onChange, group, label }: { options: { v: T; label: string }[]; value: T; onChange: (v: T) => void; group: string; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-labelledby={label}>
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={o.v === value} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>
          {o.v === value && <motion.span layoutId={`seg-${group}`} className="seg-hl" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
          <span className="seg-t">{o.label}</span>
        </button>
      ))}
    </div>
  )
}
