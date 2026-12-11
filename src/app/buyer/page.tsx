'use client'

import { useState, useEffect, useCallback } from 'react'
import { formatEther } from 'ethers'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Sun,
  Wind,
  Droplets,
  CheckCircle,
  Loader,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { useWallet } from '@/hooks/use-wallet'
import {
  getReadOnlyClients,
  OnChainCreditItem,
  ACTIVE_NETWORK_NAME,
  ACTIVE_RPC_URL,
} from '@/lib/blockchain'

type TxStatus = 'idle' | 'pending' | 'success'

const energyIcons: Record<string, React.ReactNode> = {
  Solar: <Sun className="h-4 w-4 text-amber-500" />,
  Wind: <Wind className="h-4 w-4 text-sky-500" />,
  Hydro: <Droplets className="h-4 w-4 text-blue-600" />,
}

export default function BuyerPage() {
  const { toast } = useToast()
  const { account, marketplaceContract, chainId, targetChainId } = useWallet()

  const [listedTokens, setListedTokens] = useState<OnChainCreditItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [rpcError, setRpcError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [transactions, setTransactions] = useState<Record<number, TxStatus>>({})

  const fetchListings = useCallback(async () => {
    setIsLoading(true)
    setRpcError(null)
    const clients = getReadOnlyClients()
    if (!clients) {
      setRpcError('Contract addresses are not configured. Run deploy:local to deploy & seed contracts.')
      setIsLoading(false)
      return
    }

    try {
      const totalSupply = Number(await clients.creditRead.totalSupply())
      const items: OnChainCreditItem[] = []

      for (let i = 0; i < totalSupply; i++) {
        const tokenId = Number(await clients.creditRead.tokenByIndex(i))
        const [details, owner, listing] = await Promise.all([
          clients.creditRead.creditDetails(tokenId),
          clients.creditRead.ownerOf(tokenId),
          clients.marketplaceRead.listings(tokenId),
        ])

        if (listing.active && !details.isRetired) {
          items.push({
            id: tokenId,
            owner,
            producer: details.producer,
            facilityId: details.facilityId,
            energySource: details.energySource,
            mwhProduced: Number(details.mwhProduced),
            kgHydrogen: Number(details.kgHydrogen),
            productionDate: new Date(Number(details.productionDate) * 1000).toLocaleDateString(),
            batchHash: details.batchHash,
            isRetired: details.isRetired,
            retiredByEntity: details.retiredByEntity,
            retiredAt: Number(details.retiredAt),
            isListed: true,
            listingSeller: listing.seller,
            priceWei: listing.priceWei,
            priceEth: formatEther(listing.priceWei),
          })
        }
      }

      setListedTokens(items)
    } catch (err: unknown) {
      setRpcError(
        err instanceof Error
          ? `Unable to read listings from ${ACTIVE_RPC_URL}: ${err.message}`
          : 'Unable to read marketplace listings from blockchain RPC.'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchListings()
  }, [fetchListings])

  const handleBuy = async (token: OnChainCreditItem) => {
    if (!marketplaceContract || !account || !token.priceWei) {
      toast({
        variant: 'destructive',
        title: 'Wallet Required',
        description: `Connect MetaMask on ${ACTIVE_NETWORK_NAME} to settle this purchase.`,
      })
      return
    }

    setTransactions((prev) => ({ ...prev, [token.id]: 'pending' }))
    try {
      const tx = await marketplaceContract.buyCredit(BigInt(token.id), {
        value: token.priceWei,
      })

      toast({
        title: 'Escrow Settlement Sent',
        description: `Buying GHC #${token.id} for ${token.priceEth} ETH...`,
      })

      await tx.wait()
      setTransactions((prev) => ({ ...prev, [token.id]: 'success' }))
      toast({
        title: 'Credit Purchased',
        description: `GHC #${token.id} (${token.facilityId}) transferred to your portfolio.`,
      })
      await fetchListings()
    } catch (error: unknown) {
      toast({
        variant: 'destructive',
        title: 'Purchase Failed',
        description: error instanceof Error ? error.message : 'Transaction reverted.',
      })
      setTransactions((prev) => ({ ...prev, [token.id]: 'idle' }))
    }
  }

  const wrongNetwork = chainId !== null && chainId !== targetChainId
  const filtered = listedTokens.filter((item) => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return true
    return (
      item.facilityId.toLowerCase().includes(q) ||
      item.energySource.toLowerCase().includes(q) ||
      `#${item.id}`.includes(q)
    )
  })

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight">
            Escrow Credit Marketplace
          </h1>
          <p className="text-muted-foreground">
            Browse verified green hydrogen credits directly from {ACTIVE_NETWORK_NAME} RPC and settle atomically via GHCMarketplace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Filter facility or source..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-60"
          />
          <Button variant="outline" size="icon" onClick={fetchListings} title="Refresh listings">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {!account && (
        <Alert className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Read-Only Mode Active</AlertTitle>
          <AlertDescription>
            Live listings are streaming from the public RPC without a wallet. Connect MetaMask to execute atomic ETH purchases.
          </AlertDescription>
        </Alert>
      )}

      {wrongNetwork && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Wrong Network</AlertTitle>
          <AlertDescription>
            Please switch your wallet from chain {chainId} to {targetChainId} ({ACTIVE_NETWORK_NAME}) to buy credits.
          </AlertDescription>
        </Alert>
      )}

      {rpcError && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Blockchain RPC Unavailable</AlertTitle>
          <AlertDescription>{rpcError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Active Verified Listings</CardTitle>
          <CardDescription>
            Every listed ERC-721 token carries on-chain facility metadata, stoichiometry output, and an immutable batch attestation hash.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Credit</TableHead>
                <TableHead>Facility</TableHead>
                <TableHead>Feed</TableHead>
                <TableHead>Output / Efficiency</TableHead>
                <TableHead>Seller</TableHead>
                <TableHead className="text-right">Price (ETH)</TableHead>
                <TableHead className="text-center">Escrow Buy</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center">
                    <Loader className="mx-auto h-6 w-6 animate-spin" />
                    <p className="mt-2 text-sm text-muted-foreground">Querying on-chain escrow listings...</p>
                  </TableCell>
                </TableRow>
              ) : filtered.length > 0 ? (
                filtered.map((token) => {
                  const kwhPerKg = token.kgHydrogen > 0 ? (token.mwhProduced * 1000) / token.kgHydrogen : 0
                  const isOwnListing =
                    !!account && !!token.listingSeller && token.listingSeller.toLowerCase() === account.toLowerCase()

                  return (
                    <TableRow key={token.id}>
                      <TableCell className="font-mono font-bold">#{token.id}</TableCell>
                      <TableCell>
                        <div className="font-medium">{token.facilityId}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {token.batchHash.slice(0, 14)}... · {token.productionDate}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {energyIcons[token.energySource] || null}
                          <span>{token.energySource}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{token.kgHydrogen.toLocaleString()} kg H2</div>
                        <Badge variant="secondary" className="mt-1 font-mono text-[11px]">
                          {kwhPerKg.toFixed(1)} kWh/kg
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {token.listingSeller
                          ? `${token.listingSeller.slice(0, 6)}...${token.listingSeller.slice(-4)}`
                          : '--'}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {token.priceEth} ETH
                      </TableCell>
                      <TableCell className="text-center">
                        <Button
                          size="sm"
                          disabled={
                            !account ||
                            wrongNetwork ||
                            isOwnListing ||
                            transactions[token.id] === 'pending' ||
                            transactions[token.id] === 'success'
                          }
                          onClick={() => handleBuy(token)}
                          className="w-28"
                        >
                          {transactions[token.id] === 'pending' ? (
                            <Loader className="h-4 w-4 animate-spin" />
                          ) : transactions[token.id] === 'success' ? (
                            <CheckCircle className="h-4 w-4 text-emerald-500" />
                          ) : isOwnListing ? (
                            'Your Listing'
                          ) : (
                            'Buy Credit'
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                    No active GHCMarketplace listings found. Mint a batch or list an owned credit from Portfolio.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
