import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NET } from '../config'
import { loadStats, type Stats } from '../lib/data'

export default function Home() {
  const [s, setS] = useState<Stats>()
  const [err, setErr] = useState(false)
  useEffect(() => {
    loadStats().then(setS, () => setErr(true))
  }, [])

  return (
    <div className="home">
      <h1>
        Insiders sell first.
        <br />
        <span className="amber">Now you sell right after.</span>
      </h1>
      <p className="lead">
        Rugtell watches a memecoin’s insiders on {NET.origin.name} and sells your tokens seconds after their first dump.
        Your tokens stay in your wallet until the sale.
      </p>
      <Link className="btn btn-primary big" to="/protect">
        Protect a token
      </Link>

      <ol className="steps">
        <li>
          <b>Paste token</b>
          <span>We show who the insiders are: the creator and every wallet it let skip the snipe tax.</span>
        </li>
        <li>
          <b>Approve</b>
          <span>Two wallet clicks. No deposit. Rugtell can only sell, and only to you.</span>
        </li>
        <li>
          <b>Forget it</b>
          <span>When insiders cross your line, Rugtell sells and sends the ETH to your wallet.</span>
        </li>
      </ol>

      <div className="stats">
        <Stat label="watches created" v={s?.watches} err={err} />
        <Stat label="exits fired" v={s?.exits} err={err} />
        <Stat
          label="median dump → your sale"
          v={s ? (s.medianMs === null ? '—' : `${(s.medianMs / 1000).toFixed(1)} s`) : undefined}
          err={err}
        />
        <Stat label="p90" v={s ? (s.p90Ms === null ? '—' : `${(s.p90Ms / 1000).toFixed(1)} s`) : undefined} err={err} />
      </div>
      <p className="muted small">Live from on-chain events · {NET.label}</p>
    </div>
  )
}

function Stat({ label, v, err }: { label: string; v?: number | string; err: boolean }) {
  return (
    <div className="stat">
      <div className="stat-v mono">{v ?? (err ? '—' : '…')}</div>
      <div className="stat-l">{label}</div>
    </div>
  )
}
