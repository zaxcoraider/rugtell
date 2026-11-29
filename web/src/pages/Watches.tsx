import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NET } from '../config'
import { executorAbi } from '../abi'
import { fmtAmount, origin, pct, plainError, reactiveAddrUrl } from '../lib/chain'
import { loadMyWatches, withDelta, type WatchRow } from '../lib/data'
import { useWallet } from '../wallet'
import { Addr, Card, ErrorBox, Loading, Pill, TriggerBar } from '../ui'

export default function Watches() {
  const { account, connect } = useWallet()
  const [rows, setRows] = useState<WatchRow[]>()
  const [err, setErr] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const [stale, setStale] = useState(false)

  const refresh = useCallback(async () => {
    if (!account) return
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

  if (!account)
    return (
      <div className="narrow">
        <h2>My watches</h2>
        <button className="btn btn-primary" onClick={connect}>
          Connect wallet
        </button>
      </div>
    )

  return (
    <div className="narrow">
      <h2>My watches</h2>
      <ErrorBox msg={err} />
      {stale && <p className="muted small">Network is slow — showing the last update, retrying…</p>}
      {!rows && <Loading what="your watches" />}
      {rows?.length === 0 && (
        <p className="muted">
          No watches yet. <Link to="/protect">Protect a token</Link>.
        </p>
      )}
      {rows?.map((w) => (
        <Card
          key={w.token}
          title={
            <>
              {w.symbol} <Addr a={w.token} />
            </>
          }
          right={<Pill kind={w.status}>{w.status === 'watching' ? 'Watching' : w.status === 'fired' ? 'Sold' : w.status === 'failed' ? 'Sale failed' : 'Cancelled'}</Pill>}
        >
          {w.status === 'watching' && (
            <>
              <div className="row between small">
                <span>Insiders sold {pct(w.soldBps)}</span>
                <span className="muted">your line {pct(w.triggerBps)}</span>
              </div>
              <TriggerBar soldBps={w.soldBps} triggerBps={w.triggerBps} />
              <button className="btn btn-ghost" disabled={busy === w.token} onClick={() => cancel(w.token)}>
                {busy === w.token ? 'Cancelling…' : 'Cancel watch'}
              </button>
            </>
          )}
          {w.exit && (
            <div className="receipt">
              <p>
                Rugtell sold <b className="mono">{fmtAmount(w.exit.amountIn)}</b> {w.symbol} for{' '}
                <b className="mono">{fmtAmount(w.exit.ethOut, 18, 6)}</b> ETH
                {w.exit.reason === 2 ? ' — the creator sold.' : ' — insiders crossed your line.'}
              </p>
              <ol className="timeline">
                <li>
                  <span className="t-dot red" /> Insider sale <Addr a={w.exit.triggerTx} tx />
                </li>
                <li>
                  <span className="t-dot amber" /> Reactive decision <Addr a={NET.reactiveContract} label={`on ${NET.reactive.name}`} href={reactiveAddrUrl(NET.reactiveContract)} />
                </li>
                <li>
                  <span className="t-dot green" /> Your sale <Addr a={w.exit.callbackTx} tx />
                </li>
              </ol>
              {w.exit.deltaMs !== undefined && (
                <p className="delta mono">
                  Δ {(w.exit.deltaMs / 1000).toFixed(1)} s <span className="muted small">from the insider’s sale to yours</span>
                </p>
              )}
            </div>
          )}
          {w.status === 'failed' && <p className="error small">The sale didn’t go through (price under your floor, or allowance too low). Your tokens are still in your wallet.</p>}
        </Card>
      ))}
    </div>
  )
}
