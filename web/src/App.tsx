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
  // the mark: a playing card with an eye — the "tell" (see /brand)
  return (
    <svg width="20" height="26" viewBox="109 65 294 382" aria-hidden>
      <g transform="rotate(-8 256 256)">
        <rect x="136" y="84" width="240" height="344" rx="36" fill="#ECEDEF" />
        <path d="M160 262C200 202 232 186 256 186S312 202 352 262C312 322 280 338 256 338S200 322 160 262Z" fill="#0E0F12" />
        <circle cx="256" cy="262" r="38" fill="#F2B544" />
        <circle cx="178" cy="128" r="14" fill="#F2B544" />
      </g>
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
