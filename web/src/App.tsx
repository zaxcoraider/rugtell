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
          <img src="./wordmark.svg" alt="rugtell." height="26" style={{ display: 'block' }} />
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
