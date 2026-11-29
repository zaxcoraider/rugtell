import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { numberToHex, type Address, type WalletClient } from 'viem'
import { NET } from './config'
import { connectWallet, ensureChain, plainError, type Eip1193 } from './lib/chain'

/** A browser wallet found via EIP-6963 (MetaMask, Rabby, Coinbase Wallet, …) or the legacy window.ethereum. */
export type FoundWallet = { id: string; name: string; icon?: string; provider: Eip1193 }

type Ctx = {
  account?: Address
  wallet?: WalletClient
  walletName?: string
  wallets: FoundWallet[]
  /** true when the wallet is on the app's chain (or not connected) */
  chainOk: boolean
  pickerOpen: boolean
  setPickerOpen: (v: boolean) => void
  /** Connect (or re-check) before sending. Opens the wallet picker when there is a choice to make. */
  connect: (w?: FoundWallet) => Promise<WalletClient | undefined>
  switchChain: () => Promise<void>
  disconnect: () => Promise<void>
  error?: string
}

const WalletCtx = createContext<Ctx>({
  wallets: [],
  chainOk: true,
  pickerOpen: false,
  setPickerOpen: () => {},
  connect: async () => undefined,
  switchChain: async () => {},
  disconnect: async () => {},
})

const SAVED = 'rugtell.wallet'
const WANT = numberToHex(NET.origin.id)

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallets, setWallets] = useState<FoundWallet[]>([])
  const [active, setActive] = useState<FoundWallet>()
  const [account, setAccount] = useState<Address>()
  const [wallet, setWallet] = useState<WalletClient>()
  const [chainId, setChainId] = useState<string>()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [error, setError] = useState<string>()
  const triedAuto = useRef(false)

  // ── discover wallets (EIP-6963), fall back to window.ethereum ──
  useEffect(() => {
    const found = new Map<string, FoundWallet>()
    const onAnnounce = (e: Event) => {
      const { info, provider } = (e as CustomEvent).detail as { info: { uuid: string; name: string; icon: string; rdns: string }; provider: Eip1193 }
      found.set(info.rdns || info.uuid, { id: info.rdns || info.uuid, name: info.name, icon: info.icon, provider })
      setWallets([...found.values()])
    }
    window.addEventListener('eip6963:announceProvider', onAnnounce)
    window.dispatchEvent(new Event('eip6963:requestProvider'))
    const t = setTimeout(() => {
      if (found.size === 0 && window.ethereum) setWallets([{ id: 'injected', name: 'Browser wallet', provider: window.ethereum }])
    }, 400)
    return () => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce)
      clearTimeout(t)
    }
  }, [])

  const connect = useCallback(
    async (w?: FoundWallet) => {
      setError(undefined)
      const pick = w ?? active ?? (wallets.length === 1 ? wallets[0] : undefined)
      if (!pick) {
        if (wallets.length === 0) setError('No wallet found. Open this page in your wallet app’s browser (MetaMask, Rabby, Coinbase Wallet), or install one.')
        else setPickerOpen(true)
        return undefined
      }
      try {
        const r = await connectWallet(pick.provider)
        setActive(pick)
        setAccount(r.account)
        setWallet(r.wallet)
        setChainId((await pick.provider.request({ method: 'eth_chainId' })) as string)
        setPickerOpen(false)
        try {
          localStorage.setItem(SAVED, pick.id)
        } catch {
          /* ignore */
        }
        return r.wallet
      } catch (e) {
        setError(plainError(e))
        return undefined
      }
    },
    [active, wallets],
  )

  // ── reconnect silently to the wallet used last time, if it still authorises this site ──
  useEffect(() => {
    if (triedAuto.current || wallets.length === 0) return
    let saved: string | null = null
    try {
      saved = localStorage.getItem(SAVED)
    } catch {
      /* ignore */
    }
    const w = wallets.find((x) => x.id === saved)
    if (!w) return
    triedAuto.current = true
    w.provider.request({ method: 'eth_accounts' }).then(async (a) => {
      const list = a as Address[]
      if (!list.length) return
      setActive(w)
      setAccount(list[0])
      setChainId((await w.provider.request({ method: 'eth_chainId' })) as string)
    })
  }, [wallets])

  // ── follow account + network changes in the active wallet ──
  useEffect(() => {
    const eth = active?.provider
    if (!eth?.on) return
    const onAccounts = (a: Address[]) => {
      if (a.length) {
        setAccount(a[0])
        setWallet(undefined) // rebuilt on next send
      } else {
        setAccount(undefined)
        setWallet(undefined)
      }
    }
    const onChain = (c: string) => setChainId(c)
    eth.on('accountsChanged', onAccounts)
    eth.on('chainChanged', onChain)
    return () => {
      eth.removeListener?.('accountsChanged', onAccounts)
      eth.removeListener?.('chainChanged', onChain)
    }
  }, [active])

  // pages call connect() before every send; reuse the active wallet without a new prompt
  const connectOrReuse = useCallback(
    async (w?: FoundWallet) => {
      if (!w && wallet && account && chainId === WANT) return wallet
      return connect(w)
    },
    [connect, wallet, account, chainId],
  )

  const switchChain = useCallback(async () => {
    if (!active) return
    try {
      await ensureChain(active.provider)
      setChainId((await active.provider.request({ method: 'eth_chainId' })) as string)
    } catch (e) {
      setError(plainError(e))
    }
  }, [active])

  const disconnect = useCallback(async () => {
    // wallets keep the site authorised; revoke where supported (MetaMask), else just forget it here
    await active?.provider.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(() => {})
    try {
      localStorage.removeItem(SAVED)
    } catch {
      /* ignore */
    }
    setAccount(undefined)
    setWallet(undefined)
    setActive(undefined)
    setChainId(undefined)
  }, [active])

  return (
    <WalletCtx.Provider
      value={{
        account,
        wallet,
        walletName: active?.name,
        wallets,
        chainOk: !account || !chainId || chainId === WANT,
        pickerOpen,
        setPickerOpen,
        connect: connectOrReuse,
        switchChain,
        disconnect,
        error,
      }}
    >
      {children}
    </WalletCtx.Provider>
  )
}

export const useWallet = () => useContext(WalletCtx)
