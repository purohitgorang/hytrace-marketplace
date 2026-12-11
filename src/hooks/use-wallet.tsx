'use client'

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { ethers } from 'ethers'
import {
  ACTIVE_CHAIN_ID,
  ACTIVE_CHAIN_HEX,
  ACTIVE_RPC_URL,
  GHC_CONTRACT_ADDRESS,
  GHC_CONTRACT_ABI,
  MARKETPLACE_CONTRACT_ADDRESS,
  MARKETPLACE_CONTRACT_ABI,
} from '@/lib/blockchain'

interface WalletState {
  account: string | null
  signer: ethers.Signer | null
  contract: ethers.Contract | null
  marketplaceContract: ethers.Contract | null
  chainId: number | null
  targetChainId: number
  networkName: string
  connectWallet: () => Promise<void>
  disconnectWallet: () => void
  error: string | null
}

const WalletContext = createContext<WalletState | null>(null)

export const useWallet = () => {
  const context = useContext(WalletContext)
  if (!context) {
    throw new Error('useWallet must be used within a WalletProvider')
  }
  return context
}

export const WalletProvider = ({ children }: { children: React.ReactNode }) => {
  const [account, setAccount] = useState<string | null>(null)
  const [signer, setSigner] = useState<ethers.Signer | null>(null)
  const [contract, setContract] = useState<ethers.Contract | null>(null)
  const [marketplaceContract, setMarketplaceContract] =
    useState<ethers.Contract | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const targetChainName =
    ACTIVE_CHAIN_ID === 31337
      ? 'Local Hardhat (31337)'
      : ACTIVE_CHAIN_ID === 11155111
        ? 'Sepolia Testnet'
        : `Chain ${ACTIVE_CHAIN_ID}`

  const getEthereum = () => {
    if (typeof window !== 'undefined' && (window as unknown as { ethereum?: ethers.Eip1193Provider & { on?: Function; removeListener?: Function } }).ethereum) {
      return (window as unknown as { ethereum: ethers.Eip1193Provider & { on?: Function; removeListener?: Function } }).ethereum
    }
    return null
  }

  const switchNetwork = useCallback(async () => {
    const ethereum = getEthereum()
    if (!ethereum) return
    try {
      await ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: ACTIVE_CHAIN_HEX }],
      })
    } catch (switchError: unknown) {
      const code = (switchError as { code?: number })?.code
      if (code === 4902 && ACTIVE_CHAIN_ID === 31337) {
        try {
          await ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: ACTIVE_CHAIN_HEX,
                chainName: 'HyTrace Local Hardhat',
                rpcUrls: [ACTIVE_RPC_URL || 'http://127.0.0.1:8545'],
                nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
              },
            ],
          })
          return
        } catch {
          setError(`Please add and switch to ${targetChainName} in MetaMask.`)
          return
        }
      }
      setError(`Incorrect network. Please switch to ${targetChainName}.`)
    }
  }, [targetChainName])

  const updateSignerAndContract = useCallback(
    async (ethereum: ethers.Eip1193Provider) => {
      setError(null)
      const provider = new ethers.BrowserProvider(ethereum)
      const network = await provider.getNetwork()
      const currentId = Number(network.chainId)
      setChainId(currentId)

      if (currentId !== ACTIVE_CHAIN_ID) {
        setError(`Wrong network (${currentId}). Switching to ${targetChainName}...`)
        setAccount(null)
        setSigner(null)
        setContract(null)
        setMarketplaceContract(null)
        await switchNetwork()
        return
      }

      const nextSigner = await provider.getSigner()
      const userAccount = await nextSigner.getAddress()
      setSigner(nextSigner)
      setAccount(userAccount)

      if (GHC_CONTRACT_ADDRESS) {
        setContract(
          new ethers.Contract(GHC_CONTRACT_ADDRESS, GHC_CONTRACT_ABI, nextSigner)
        )
      }
      if (MARKETPLACE_CONTRACT_ADDRESS) {
        setMarketplaceContract(
          new ethers.Contract(
            MARKETPLACE_CONTRACT_ADDRESS,
            MARKETPLACE_CONTRACT_ABI,
            nextSigner
          )
        )
      }
    },
    [switchNetwork, targetChainName]
  )

  const disconnectWallet = useCallback(() => {
    setAccount(null)
    setSigner(null)
    setContract(null)
    setMarketplaceContract(null)
    setError(null)
  }, [])

  const checkIfWalletIsConnected = useCallback(async () => {
    const ethereum = getEthereum()
    if (!ethereum) return
    try {
      const accounts = (await ethereum.request({
        method: 'eth_accounts',
      })) as string[]
      if (accounts && accounts.length > 0) {
        await updateSignerAndContract(ethereum)
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to inspect connected wallet.'
      setError(msg)
    }
  }, [updateSignerAndContract])

  useEffect(() => {
    checkIfWalletIsConnected()
    const ethereum = getEthereum()
    if (!ethereum?.on) return

    const onAccountsChanged = (accounts: string[]) => {
      if (accounts.length > 0) {
        updateSignerAndContract(ethereum)
      } else {
        disconnectWallet()
      }
    }
    const onChainChanged = () => {
      updateSignerAndContract(ethereum)
    }

    ethereum.on('accountsChanged', onAccountsChanged)
    ethereum.on('chainChanged', onChainChanged)

    return () => {
      ethereum.removeListener?.('accountsChanged', onAccountsChanged)
      ethereum.removeListener?.('chainChanged', onChainChanged)
    }
  }, [checkIfWalletIsConnected, disconnectWallet, updateSignerAndContract])

  const connectWallet = async () => {
    try {
      const ethereum = getEthereum()
      if (!ethereum) {
        setError('MetaMask not detected. You can still browse all on-chain data read-only.')
        return
      }
      await ethereum.request({ method: 'eth_requestAccounts' })
      await updateSignerAndContract(ethereum)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect wallet.'
      setError(msg)
    }
  }

  return (
    <WalletContext.Provider
      value={{
        account,
        signer,
        contract,
        marketplaceContract,
        chainId,
        targetChainId: ACTIVE_CHAIN_ID,
        networkName: targetChainName,
        connectWallet,
        disconnectWallet,
        error,
      }}
    >
      {children}
    </WalletContext.Provider>
  )
}
