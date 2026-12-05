import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { NET } from '../config'
import { fmtAmount, txUrl } from '../lib/chain'
import { loadRecentExits, loadStats, type FeedRow, type Stats } from '../lib/data'
import HeroChart from '../components/HeroChart'

const rise = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }

const scrollToHow = () => document.getElementById('how')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

export default function Home() {
  const loc = useLocation()
  // old links like rugtell.vercel.app/#how land on route "/how": show Home and scroll down
  useEffect(() => {
    if (loc.pathname === '/how') setTimeout(scrollToHow, 300)
  }, [loc.pathname])
  const [s, setS] = useState<Stats>()
  const [feed, setFeed] = useState<FeedRow[]>()
  useEffect(() => {
    if (!NET.live) {
      // mainnet contracts not deployed yet: nothing to read
      setS({ watches: 0, exits: 0, medianMs: null, p90Ms: null })
      setFeed([])
      return
    }
    loadStats().then(setS, () => setS({ watches: 0, exits: 0, medianMs: null, p90Ms: null }))
    loadRecentExits(6).then(setFeed, () => setFeed([]))
  }, [])

  const median = s?.medianMs ?? null

  return (
    <div className="home">
      <section className="hero">
        <motion.div className="hero-copy" initial="hidden" animate="show" transition={{ staggerChildren: 0.08 }}>
          <motion.h1 variants={rise}>
            Insiders sell first.
            <br />
            You’re out {median === null ? 'seconds' : <span className="num">{(median / 1000).toFixed(1)} seconds</span>} later.
          </motion.h1>
          <motion.p variants={rise} className="lead">
            Rugtell watches the wallets behind a memecoin on {NET.origin.name}. The moment they start dumping, it sells your tokens and sends the ETH
            to your wallet. Nothing leaves your wallet before that.
          </motion.p>
          <motion.div variants={rise} className="hero-actions">
            <Link className="btn btn-primary big" to="/protect">
              Protect a token
            </Link>
            <a
              className="btn btn-quiet big"
              href="#/how"
              onClick={(e) => {
                e.preventDefault()
                scrollToHow()
              }}
            >
              How it works
            </a>
          </motion.div>
          <motion.p variants={rise} className="proof">
            {!NET.live ? (
              <>Live on testnet now: median 1.4 s over 13 staged rugs. Mainnet numbers appear here after launch.</>
            ) : s ? (
              <>
                <b>{s.exits}</b> exits fired, median <b>{median === null ? '—' : `${(median / 1000).toFixed(1)} s`}</b>, p90{' '}
                <b>{s.p90Ms === null ? '—' : `${(s.p90Ms / 1000).toFixed(1)} s`}</b>, read live from the chain
              </>
            ) : (
              <span className="shimmer">Reading the chain…</span>
            )}
          </motion.p>
        </motion.div>
        <motion.div className="hero-visual" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: 'easeOut' }}>
          <HeroChart medianMs={median} />
        </motion.div>
      </section>

      <section id="how" className="how">
        <h2>Three steps, then you can forget it</h2>
        <ol className="steps">
          <li>
            <span className="step-n">1</span>
            <h3>Paste the token</h3>
            <p>See who the insiders are: the creator, and every wallet it let skip the snipe tax at launch.</p>
          </li>
          <li>
            <span className="step-n">2</span>
            <h3>Set your line and approve</h3>
            <p>Pick how much insider selling is too much. Two wallet clicks. No deposit.</p>
          </li>
          <li>
            <span className="step-n">3</span>
            <h3>Close the tab</h3>
            <p>When insiders cross your line, Rugtell sells and the ETH lands in your wallet.</p>
          </li>
        </ol>
      </section>

      <section className="feed">
        <div className="feed-head">
          <h2>Latest exits</h2>
          <span className="live">
            <span className="live-dot" /> live
          </span>
        </div>
        {!feed && (
          <div className="feed-list">
            {[0, 1, 2].map((i) => (
              <div key={i} className="feed-row skeleton" />
            ))}
          </div>
        )}
        {feed?.length === 0 && <p className="muted">{NET.live ? 'No exits yet. The first one shows up here.' : 'No mainnet exits yet. The first one shows up here after launch.'}</p>}
        {feed && feed.length > 0 && (
          <motion.ul className="feed-list" initial="hidden" animate="show" transition={{ staggerChildren: 0.06 }}>
            {feed.map((r) => (
              <motion.li key={r.callbackTx} variants={rise} className="feed-row">
                <span className="feed-token">{r.symbol}</span>
                <span className="feed-what">
                  Sold {fmtAmount(r.amountIn)} for {fmtAmount(r.ethOut, 18, 6)} ETH
                  <small>{r.reason === 2 ? 'The creator sold' : 'Insiders crossed the line'}</small>
                </span>
                <span className="feed-delta">{r.deltaMs === undefined ? '—' : `${(r.deltaMs / 1000).toFixed(1)} s`}</span>
                <a className="feed-link" href={txUrl(r.callbackTx)} target="_blank" rel="noreferrer" aria-label={`Open the ${r.symbol} sale in the explorer`}>
                  tx
                </a>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </section>
    </div>
  )
}
