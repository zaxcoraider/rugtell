import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { NET, NETWORKS, setNetwork, type Network } from '../config'
import { addrUrl, short } from '../lib/chain'
import { useWallet } from '../wallet'

/** Testnet ↔ Mainnet switch. Switching reloads the app on the other network. */
export function NetworkSwitch() {
  const opts: Network['key'][] = ['testnet', 'mainnet']
  return (
    <div className="netswitch" role="radiogroup" aria-label="Network">
      {opts.map((k) => {
        const on = NET.key === k
        return (
          <button key={k} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => setNetwork(k)} title={NETWORKS[k].label}>
            {on && <motion.span layoutId="net-thumb" className={`net-thumb ${k}`} transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
            <span className="net-t">
              <span className={`net-dot ${k}`} aria-hidden="true" />
              {k === 'testnet' ? 'Testnet' : 'Mainnet'}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Connect button → wallet picker; connected → address pill with a menu. */
export function WalletButton() {
  const { account, walletName, chainOk, connect, switchChain, disconnect } = useWallet()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!account)
    return (
      <button className="btn btn-primary btn-small" onClick={() => connect()}>
        Connect wallet
      </button>
    )

  if (!chainOk)
    return (
      <button className="btn btn-small btn-warn" onClick={switchChain}>
        Switch to {NET.origin.name}
      </button>
    )

  return (
    <div className="wallet-menu" ref={ref}>
      <button className="acct" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="acct-dot" aria-hidden="true" />
        <span className="mono">{short(account)}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" className={open ? 'flip' : ''}>
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            className="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.14 }}
          >
            <div className="menu-head">
              <span className="muted small">{walletName ?? 'Wallet'} on {NET.origin.name}</span>
              <span className="mono">{short(account)}</span>
            </div>
            <button
              role="menuitem"
              onClick={() => {
                navigator.clipboard.writeText(account)
                setCopied(true)
                setTimeout(() => setCopied(false), 1200)
              }}
            >
              {copied ? 'Copied' : 'Copy address'}
            </button>
            <a role="menuitem" href={addrUrl(account)} target="_blank" rel="noreferrer">
              View on explorer
            </a>
            <button
              role="menuitem"
              className="danger"
              onClick={() => {
                setOpen(false)
                disconnect()
              }}
            >
              Disconnect
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Modal listing every wallet the browser announced. */
export function WalletPicker() {
  const { wallets, pickerOpen, setPickerOpen, connect } = useWallet()
  const [busy, setBusy] = useState<string>()

  useEffect(() => {
    if (!pickerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPickerOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pickerOpen, setPickerOpen])

  return (
    <AnimatePresence>
      {pickerOpen && (
        <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={() => setPickerOpen(false)}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="picker-title"
            className="picker"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="picker-h">
              <h2 id="picker-title">Connect a wallet</h2>
              <button className="icon-btn" aria-label="Close" onClick={() => setPickerOpen(false)}>
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
              </button>
            </div>
            <ul className="picker-list">
              {wallets.map((w) => (
                <li key={w.id}>
                  <button
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy(w.id)
                      await connect(w)
                      setBusy(undefined)
                    }}
                  >
                    {w.icon ? <img src={w.icon} alt="" width="32" height="32" /> : <span className="wallet-fallback" aria-hidden="true" />}
                    <span>{w.name}</span>
                    <span className="muted small">{busy === w.id ? 'Check your wallet…' : 'Detected'}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="muted small">
              Rugtell never asks for your seed phrase or private key. It only asks you to approve the token you protect.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
