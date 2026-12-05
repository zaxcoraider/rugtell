import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { NET } from './config'
import { useWallet, WalletProvider } from './wallet'
import Home from './pages/Home'
import Protect from './pages/Protect'
import Watches from './pages/Watches'
import Limits from './pages/Limits'
import { NetworkSwitch, WalletButton, WalletPicker } from './components/HeaderControls'

function Header() {
  const { error } = useWallet()
  return (
    <>
      <header className="top">
        <div className="top-inner">
          <NavLink to="/" className="brand" aria-label="Rugtell home">
            <img src="./wordmark.svg" alt="rugtell." height="24" />
          </NavLink>
          <nav className="nav">
            {[
              ['/protect', 'Protect'],
              ['/watches', 'My watches'],
            ].map(([to, label]) => (
              <NavLink key={to} to={to}>
                {({ isActive }) => (
                  <span className="nav-item">
                    {label}
                    {isActive && <motion.span layoutId="nav-underline" className="nav-underline" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
          <NetworkSwitch />
          <WalletButton />
        </div>
      </header>
      {NET.key === 'testnet' && <div className="banner">Testnet rehearsal on {NET.label}. No real money moves.</div>}
      {!NET.live && (
        <div className="banner main">
          Mainnet launch is next. You can already check any {NET.launchpad} token and its insiders. Protecting opens when the contracts go live.
        </div>
      )}
      {error && <div className="banner red">{error}</div>}
    </>
  )
}

function Pages() {
  const loc = useLocation()
  return (
    <AnimatePresence mode="wait">
      <motion.main
        key={loc.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        <Routes location={loc}>
          <Route path="/" element={<Home />} />
          <Route path="/protect" element={<Protect />} />
          <Route path="/watches" element={<Watches />} />
          <Route path="/limits" element={<Limits />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </motion.main>
    </AnimatePresence>
  )
}

export default function App() {
  return (
    <WalletProvider>
      <HashRouter>
        <Header />
        <Pages />
        <WalletPicker />
        <footer className="foot">
          <img src="./wordmark.svg" alt="rugtell." height="18" />
          <span className="muted">Out on the first tell. Not audited: use only what you can afford to lose.</span>
          <NavLink to="/limits">What it can’t do</NavLink>
        </footer>
      </HashRouter>
    </WalletProvider>
  )
}
