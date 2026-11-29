import { useState, type ReactNode } from 'react'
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
        title="Copy"
        onClick={() => {
          navigator.clipboard.writeText(a)
          setCopied(true)
          setTimeout(() => setCopied(false), 1200)
        }}
      >
        {copied ? '✓' : '⧉'}
      </button>
    </span>
  )
}

export function Pill({ kind, children }: { kind: 'watching' | 'fired' | 'cancelled' | 'failed' | 'warn'; children: ReactNode }) {
  return <span className={`pill pill-${kind}`}>{children}</span>
}

export function Card({ title, children, right }: { title?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card">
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
    <p className="muted loading">
      <span className="dot" /> Loading {what}…
    </p>
  )
}

export function ErrorBox({ msg }: { msg?: string }) {
  return msg ? <p className="error">{msg}</p> : null
}

/** Progress of insider sales toward the user's trigger. */
export function TriggerBar({ soldBps, triggerBps }: { soldBps: number; triggerBps: number }) {
  const f = Math.min(1, soldBps / Math.max(1, triggerBps))
  return (
    <div className="bar" title={`${soldBps / 100}% sold of ${triggerBps / 100}% trigger`}>
      <div className={`bar-fill ${f >= 1 ? 'hot' : f > 0.5 ? 'warm' : ''}`} style={{ width: `${f * 100}%` }} />
    </div>
  )
}
