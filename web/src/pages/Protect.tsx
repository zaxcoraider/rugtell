import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { isAddress, maxUint256, getAddress, parseEther, type Hex } from 'viem'
import { NET } from '../config'
import { curveAbi, erc20Abi, executorAbi } from '../abi'
import { fmtAmount, origin, pct, plainError, txUrl } from '../lib/chain'
import { findLaunch, loadInsiders, loadReactiveState, loadToken, type Insider, type Launch, type ReactiveState, type TokenInfo } from '../lib/data'
import { useWallet } from '../wallet'
import { Addr, Card, ErrorBox, Loading, Pill } from '../ui'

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

  async function load() {
    setErr(undefined)
    setD(undefined)
    setStep('rule')
    const v = input.trim()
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

  if (step === 'done' && d)
    return (
      <div className="narrow">
        <Card>
          <h2>
            <Pill kind="watching">Watching</Pill> {d.info.symbol}
          </h2>
          <p>You can close this page. Rugtell sells when insiders have sold {pct(trigger)} of the supply, or as soon as the creator sells.</p>
          <ul className="txlist">
            {txs.map((h) => (
              <li key={h}>
                <a href={txUrl(h)} target="_blank" rel="noreferrer" className="mono">
                  {h.slice(0, 10)}…
                </a>
              </li>
            ))}
          </ul>
          <Link className="btn btn-primary" to="/watches">
            See my watches
          </Link>
        </Card>
      </div>
    )

  return (
    <div className="narrow">
      <h2>Protect a token</h2>
      {!NET.live && <p className="error">Mainnet contracts aren’t deployed yet.</p>}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          load()
        }}
      >
        <input className="mono grow" placeholder="Token address 0x…" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        <button className="btn" disabled={loading}>
          Check
        </button>
      </form>
      {loading && <Loading what="launch, insiders and holdings" />}
      <ErrorBox msg={err} />

      {d && (
        <>
          <Card
            title={
              <>
                {d.info.name} <span className="muted">({d.info.symbol})</span>
              </>
            }
            right={d.info.graduated ? <Pill kind="cancelled">On Uniswap V4</Pill> : <Pill kind="cancelled">On bonding curve</Pill>}
          >
            <p className="muted small">
              Token <Addr a={d.info.token} /> · curve <Addr a={d.launch.curve} /> · launch <Addr a={d.launch.tx} tx />
            </p>
            {!d.info.nativeQuote && <p className="error">This token isn’t quoted in ETH. Not supported yet.</p>}
            {NET.key === 'testnet' && d.info.price !== null && (
              <button className="btn btn-small" disabled={buying} onClick={getTestTokens}>
                {buying ? 'Buying…' : 'Get test tokens (2% of supply for 0.00002 test ETH)'}
              </button>
            )}
          </Card>

          <Card
            title="Insiders"
            right={
              exemptCount > 2 ? <Pill kind="warn">Red flag: creator exempted {exemptCount} wallets</Pill> : <Pill kind="cancelled">{exemptCount} exempt</Pill>
            }
          >
            <p className="muted small">
              The creator and every wallet it let skip the snipe tax at launch. Rugtell also follows tokens they move to fresh wallets.
            </p>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Wallet</th>
                  <th>Why</th>
                  <th className="r">Holds</th>
                </tr>
              </thead>
              <tbody>
                {d.insiders.map((i) => (
                  <tr key={i.wallet}>
                    <td>
                      <Addr a={i.wallet} />
                    </td>
                    <td>{i.source === 'creator' ? 'creator' : i.source === 'exempt' ? 'tax-exempt at launch' : 'got tokens from an insider'}</td>
                    <td className="r mono">{pct(i.bps)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Insiders hold</td>
                  <td className={`r mono ${insiderBps > 2000 ? 'red' : ''}`}>{pct(insiderBps)}</td>
                </tr>
                {d.rs?.known && (
                  <tr>
                    <td colSpan={2}>Insiders already sold (seen by Rugtell)</td>
                    <td className="r mono">{pct(d.rs.soldBps)}</td>
                  </tr>
                )}
              </tfoot>
            </table>
          </Card>

          <Card title="Your rule">
            <label className="lbl">Sell when insiders have sold this share of the total supply</label>
            <div className="seg">
              {TRIGGERS.map((t) => (
                <button key={t} className={t === trigger ? 'on' : ''} onClick={() => setTrigger(t)}>
                  {pct(t)}
                </button>
              ))}
            </div>
            <p className="muted small">Also always on: if the creator sells even 0.05% of the supply, Rugtell sells you out.</p>

            <label className="lbl">Never sell below</label>
            {d.info.price !== null ? (
              <>
                <div className="seg">
                  {FLOORS.map((f) => (
                    <button key={f} className={f === floorPct ? 'on' : ''} onClick={() => setFloorPct(f)}>
                      {f}% of now
                    </button>
                  ))}
                </div>
                <p className="muted small">
                  If the price is already below that when the sale runs, Rugtell does not sell and you keep your tokens. A dump moves the price fast,
                  so a low floor is usually right.
                </p>
              </>
            ) : (
              <div className="row">
                <input className="mono grow" placeholder="ETH per 1,000,000 tokens" value={manualFloor} onChange={(e) => setManualFloor(e.target.value)} />
              </div>
            )}

            <label className="chk">
              <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} /> Also cover tokens I buy later (unlimited
              approval)
            </label>

            {account && (
              <p className="muted small">
                Your balance: <b className="mono">{fmtAmount(d.info.balance)}</b> {d.info.symbol}
              </p>
            )}

            {NET.key === 'testnet' && account && d.info.balance === 0n ? (
              <button className="btn btn-primary big" disabled={buying} onClick={getTestTokens}>
                {buying ? 'Buying test tokens…' : 'Step 0 · Get test tokens first'}
              </button>
            ) : (
            <button className="btn btn-primary big" disabled={step !== 'rule' || !NET.live} onClick={go}>
              {step === 'approving' ? '1 of 2 · Approve in your wallet…' : step === 'watching' ? '2 of 2 · Start watching in your wallet…' : 'Approve & start watching'}
            </button>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

