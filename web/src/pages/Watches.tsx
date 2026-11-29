import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NET } from '../config'
import { executorAbi } from '../abi'
import { fmtAmount, origin, pct, plainError, reactiveAddrUrl } from '../lib/chain'
import { loadMyWatches, withDelta, type WatchRow } from '../lib/data'
import { useWallet } from '../wallet'
import { Addr, ErrorBox, Pill, TriggerBar } from '../ui'
import { motion } from 'motion/react'

export default function Watches() {
  const { account, connect } = useWallet()
  const [rows, setRows] = useState<WatchRow[]>()
  const [err, setErr] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const [stale, setStale] = useState(false)

  const refresh = useCallback(async () => {
    if (!account || !NET.live) return
    try {
      const r = await loadMyWatches(account)
      const timed = await withDelta(r.flatMap((w) => (w.exit ? [w.exit] : [])))
      setRows(r.map((w) => ({ ...w, exit: timed.find((t) => t.callbackTx === w.exit?.callbackTx) ?? w.exit })))
      setStale(false)
      setErr(undefined)
    } catch (e) {
      // a failed background refresh keeps the last good data; only a failed FIRST load is an error
      setRows((cur) => {
        if (!cur) setErr(`Couldn’t load your watches (${plainError(e)}). Retrying…`)
        else setStale(true)
        return cur
      })
    }
  }, [account])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, 15_000)
    return () => clearInterval(id)
  }, [refresh])

  async function cancel(token: `0x${string}`) {
    if (!account) return
    setBusy(token)
    setErr(undefined)
    try {
      const w = await connect() // re-checks account + network
      if (!w) return
      const h = await w.writeContract({ account, chain: NET.origin, address: NET.executor, abi: executorAbi, functionName: 'cancelWatch', args: [token] })
      await origin.waitForTransactionReceipt({ hash: h })
      await refresh()
    } catch (e) {
      setErr(plainError(e))
    } finally {
      setBusy(undefined)
    }
  }

  if (!NET.live)
    return (
      <div className="narrow">
        <header className="page-head">
          <h1>My watches</h1>
          <p className="lead">Mainnet watches appear here after launch. Switch to Testnet in the header to see the rehearsal.</p>
        </header>
      </div>
    )

  if (!account)
    return (
      <div className="narrow">
        <header className="page-head">
          <h1>My watches</h1>
          <p className="lead">Connect the wallet you protected tokens with.</p>
        </header>
        <button className="btn btn-primary big" onClick={() => connect()}>
          Connect wallet
        </button>
      </div>
    )

  const active = rows?.filter((w) => w.status === 'watching') ?? []
  const past = rows?.filter((w) => w.status !== 'watching') ?? []

  return (
    <div className="narrow">
      <header className="page-head">
        <h1>My watches</h1>
        <p className="lead">
          {rows ? `${active.length} watching, ${past.filter((w) => w.status === 'fired').length} sold.` : 'Reading your watches from the chain…'} Updates every 15
          seconds.
        </p>
      </header>
      <ErrorBox msg={err} />
      {stale && <p className="muted small">The network is slow. Showing the last update and retrying.</p>}
      {!rows && !err && (
        <div className="stack">
          {[0, 1].map((i) => (
            <div key={i} className="panel skeleton tall" />
          ))}
        </div>
      )}
      {rows?.length === 0 && (
        <section className="panel empty">
          <p>Nothing protected yet.</p>
          <Link className="btn btn-primary" to="/protect">
            Protect a token
          </Link>
        </section>
      )}

      <motion.div className="stack" initial="hidden" animate="show" transition={{ staggerChildren: 0.06 }}>
        {[...active, ...past].map((w) => (
          <motion.section key={w.token} variants={up} className={`panel watch watch-${w.status}`}>
            <header className="watch-h">
              <div>
                <p className="token-sym small-sym">{w.symbol}</p>
                <Addr a={w.token} />
              </div>
              <Pill kind={w.status}>{w.status === 'watching' ? 'Watching' : w.status === 'fired' ? 'Sold' : w.status === 'failed' ? 'Sale failed' : 'Cancelled'}</Pill>
            </header>

            {w.status === 'watching' && (
              <>
                <div className="meter-row">
                  <span>
                    Insiders sold <b className="ink">{pct(w.soldBps)}</b>
                  </span>
                  <span className="muted">your line {pct(w.triggerBps)}</span>
                </div>
                <TriggerBar soldBps={w.soldBps} triggerBps={w.triggerBps} />
                <button className="btn btn-quiet btn-small" disabled={busy === w.token} onClick={() => cancel(w.token)}>
                  {busy === w.token ? 'Cancelling…' : 'Cancel watch'}
                </button>
              </>
            )}

            {w.exit && (
              <div className="receipt">
                <p className="receipt-line">
                  Sold <b>{fmtAmount(w.exit.amountIn)}</b> {w.symbol} for <b>{fmtAmount(w.exit.ethOut, 18, 6)} ETH</b>.{' '}
                  <span className="muted">{w.exit.reason === 2 ? 'The creator sold.' : 'Insiders crossed your line.'}</span>
                </p>
                <ol className="timeline">
                  <motion.span className="timeline-track" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.9, ease: 'easeOut', delay: 0.2 }} aria-hidden="true" />
                  <li>
                    <span className="t-dot red" />
                    <span className="t-label">Insider sale</span>
                    <Addr a={w.exit.triggerTx} tx />
                  </li>
                  <li>
                    <span className="t-dot amber" />
                    <span className="t-label">Rugtell decides</span>
                    <Addr a={NET.reactiveContract} label={NET.reactive.name} href={reactiveAddrUrl(NET.reactiveContract)} />
                  </li>
                  <li>
                    <span className="t-dot green" />
                    <span className="t-label">Your sale</span>
                    <Addr a={w.exit.callbackTx} tx />
                  </li>
                </ol>
                {w.exit.deltaMs !== undefined && (
                  <motion.p className="delta" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 }}>
                    <b>{(w.exit.deltaMs / 1000).toFixed(1)} s</b> from the insider’s sale to yours
                  </motion.p>
                )}
              </div>
            )}
            {w.status === 'failed' && (
              <p className="error small">The sale didn’t go through: the price was under your floor or the approval was too low. Your tokens are still in your wallet.</p>
            )}
          </motion.section>
        ))}
      </motion.div>
    </div>
  )
}

const up = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }
