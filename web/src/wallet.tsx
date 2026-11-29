import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Address, WalletClient } from 'viem'
import { connectWallet, plainError } from './lib/chain'

type Ctx = { account?: Address; wallet?: WalletClient; connect: () => Promise<WalletClient | undefined>; error?: string }
const WalletCtx = createContext<Ctx>({ connect: async () => undefined })

export function WalletProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Address>()
  const [wallet, setWallet] = useState<WalletClient>()
  const [error, setError] = useState<string>()

  const connect = useCallback(async () => {
    setError(undefined)
    try {
      const r = await connectWallet()
      setAccount(r.account)
      setWallet(r.wallet)
      return r.wallet
    } catch (e) {
      setError(plainError(e))
    }
  }, [])

  useEffect(() => {
    // reconnect silently if the site is already authorised; follow account switches
    const eth = window.ethereum
    if (!eth) return
    eth.request({ method: 'eth_accounts' }).then((a) => {
      if ((a as Address[]).length) connect()
    })
    eth.on?.('accountsChanged', (a) => {
      const list = a as Address[]
      if (list.length) connect()
      else {
        setAccount(undefined)
        setWallet(undefined)
      }
    })
  }, [connect])

  return <WalletCtx.Provider value={{ account, wallet, connect, error }}>{children}</WalletCtx.Provider>
}

export const useWallet = () => useContext(WalletCtx)
