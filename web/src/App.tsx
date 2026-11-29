import { HashRouter, NavLink, Route, Routes } from 'react-router-dom'
import { NET } from './config'
import { short } from './lib/chain'
import { useWallet, WalletProvider } from './wallet'
import Home from './pages/Home'
import Protect from './pages/Protect'
import Watches from './pages/Watches'
import Limits from './pages/Limits'

function Header() {
  const { account, connect, error } = useWallet()
  return (
    <>
      <header className="top">
        <NavLink to="/" className="brand">
          <Logo /> Rugtell
        </NavLink>
        <nav>
          <NavLink to="/protect">Protect</NavLink>
          <NavLink to="/watches">My watches</NavLink>
        </nav>
        {account ? (
          <span className="acct mono">{short(account)}</span>
        ) : (
          <button className="btn btn-small" onClick={connect}>
            Connect
          </button>
        )}
      </header>
      {NET.key === 'testnet' && <div className="banner">Testnet rehearsal · {NET.label} · no real money</div>}
      {error && <div className="banner red">{error}</div>}
    </>
  )
}

function Logo() {
  // an eye: the "tell"
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="3.2" fill="#F2B544" />
    </svg>
  )
}

export default function App() {
  return (
    <WalletProvider>
      <HashRouter>
        <Header />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/protect" element={<Protect />} />
            <Route path="/watches" element={<Watches />} />
            <Route path="/limits" element={<Limits />} />
          </Routes>
        </main>
        <footer className="foot">
          <span>Rugtell · Out on the first tell.</span>
          <NavLink to="/limits">What it can’t do</NavLink>
          <span className="muted">Not audited. Use only what you can afford to lose.</span>
        </footer>
      </HashRouter>
    </WalletProvider>
  )
}
