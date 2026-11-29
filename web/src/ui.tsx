import { useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { addrUrl, short, txUrl } from './lib/chain'

export function Addr({ a, tx, label, href }: { a: string; tx?: boolean; label?: string; href?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="addr mono">
      <a href={href ?? (tx ? txUrl(a) : addrUrl(a))} target="_blank" rel="noreferrer">
        {label ?? short(a)}
      </a>
      <button
        className="copy"
        aria-label={copied ? 'Copied' : `Copy ${label ?? a}`}
        onClick={() => {
          navigator.clipboard.writeText(a)
          setCopied(true)
          setTimeout(() => setCopied(false), 1200)
        }}
      >
        {copied ? (
          <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
        )}
      </button>
    </span>
  )
}

export function Pill({ kind, children }: { kind: 'watching' | 'fired' | 'cancelled' | 'failed' | 'warn'; children: ReactNode }) {
  return (
    <span className={`pill pill-${kind}`}>
      {kind === 'watching' && <span className="pulse" aria-hidden="true" />}
      {children}
    </span>
  )
}

export function Card({ title, children, right, className }: { title?: ReactNode; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className ?? ''}`}>
      {(title || right) && (
        <header className="card-h">
          <h3>{title}</h3>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export function Loading({ what }: { what: string }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> Loading {what}…
    </div>
  )
}

export function ErrorBox({ msg }: { msg?: string }) {
  return msg ? (
    <motion.p className="error" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
      {msg}
    </motion.p>
  ) : null
}

/** Progress of insider sales toward the user's trigger. */
export function TriggerBar({ soldBps, triggerBps }: { soldBps: number; triggerBps: number }) {
  const f = Math.min(1, soldBps / Math.max(1, triggerBps))
  return (
    <div className="bar" role="meter" aria-valuemin={0} aria-valuemax={triggerBps / 100} aria-valuenow={soldBps / 100} aria-label="Insider selling toward your line">
      <motion.div
        className={`bar-fill ${f >= 1 ? 'hot' : f > 0.5 ? 'warm' : ''}`}
        initial={{ width: 0 }}
        animate={{ width: `${f * 100}%` }}
        transition={{ type: 'spring', stiffness: 90, damping: 20 }}
      />
      <span className="bar-line" aria-hidden="true" />
    </div>
  )
}
