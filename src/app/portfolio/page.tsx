'use client'

import { useState, useEffect, useCallback } from 'react'
import { formatEther, parseEther } from 'ethers'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Sun,
  Wind,
  Droplets,
  ShieldCheck,
  Loader,
  AlertTriangle,
  RefreshCw,
  Tag,
  XCircle,
  Download,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { useWallet } from '@/hooks/use-wallet'
import {
  getReadOnlyClients,
  OnChainCreditItem,
  MARKETPLACE_CONTRACT_ADDRESS,
  ACTIVE_NETWORK_NAME,
} from '@/lib/blockchain'

const energyIcons: Record<string, React.ReactNode> = {
  Solar: <Sun className="h-5 w-5 text-amber-500" />,
  Wind: <Wind className="h-5 w-5 text-sky-500" />,
  Hydro: <Droplets className="h-5 w-5 text-blue-600" />,
}

export default function PortfolioPage() {
  const { toast } = useToast()
  const { account, contract, marketplaceContract, chainId, targetChainId } = useWallet()

  const [tokens, setTokens] = useState<OnChainCreditItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [listPrices, setListPrices] = useState<Record<number, string>>({})
  const [retireEntities, setRetireEntities] = useState<Record<number, string>>({})

  const fetchPortfolio = useCallback(async () => {
    const clients = getReadOnlyClients()
    if (!clients || !account) {
      setTokens([])
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    try {
      const total = Number(await clients.creditRead.totalSupply())
      const owned: OnChainCreditItem[] = []

      for (let i = 0; i < total; i++) {
        const tokenId = Number(await clients.creditRead.tokenByIndex(i))
        const owner = await clients.creditRead.ownerOf(tokenId)
        if (owner.toLowerCase() !== account.toLowerCase()) continue

        const [details, listing] = await Promise.all([
          clients.creditRead.creditDetails(tokenId),
          clients.marketplaceRead.listings(tokenId),
        ])

        owned.push({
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
          isListed: listing.active,
          listingSeller: listing.seller,
          priceWei: listing.priceWei,
          priceEth: formatEther(listing.priceWei),
        })
      }

      setTokens(owned)
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Portfolio Load Error',
        description: err instanceof Error ? err.message : 'Unable to fetch owned credits.',
      })
    } finally {
      setIsLoading(false)
    }
  }, [account, toast])

  useEffect(() => {
    fetchPortfolio()
  }, [fetchPortfolio])

  const handleListCredit = async (token: OnChainCreditItem) => {
    if (!contract || !marketplaceContract || !account) return
    const ethValue = (listPrices[token.id] ?? '0.05').trim()
    let priceWei: bigint
    try {
      priceWei = parseEther(ethValue)
      if (priceWei <= BigInt(0)) throw new Error('Price must be positive')
    } catch {
      toast({
        variant: 'destructive',
        title: 'Invalid Price',
        description: 'Enter a valid ETH amount greater than 0 (e.g. 0.05).',
      })
      return
    }

    setBusyId(token.id)
    try {
      const approved = await contract.getApproved(BigInt(token.id))
      if (approved.toLowerCase() !== MARKETPLACE_CONTRACT_ADDRESS.toLowerCase()) {
        toast({
          title: 'Step 1/2: Approving Marketplace Escrow',
          description: `Authorizing GHCMarketplace for GHC #${token.id}...`,
        })
        const approveTx = await contract.approve(MARKETPLACE_CONTRACT_ADDRESS, BigInt(token.id))
        await approveTx.wait()
      }

      toast({
        title: 'Step 2/2: Listing Credit',
        description: `Listing GHC #${token.id} for ${ethValue} ETH...`,
      })
      const listTx = await marketplaceContract.listCredit(BigInt(token.id), priceWei)
      await listTx.wait()

      toast({
        title: 'Listed on Marketplace',
        description: `GHC #${token.id} is now live in escrow for ${ethValue} ETH.`,
      })
      await fetchPortfolio()
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Listing Failed',
        description: err instanceof Error ? err.message : 'Unable to list credit.',
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleCancelListing = async (tokenId: number) => {
    if (!marketplaceContract) return
    setBusyId(tokenId)
    try {
      const tx = await marketplaceContract.cancelListing(BigInt(tokenId))
      await tx.wait()
      toast({
        title: 'Listing Cancelled',
        description: `GHC #${tokenId} removed from escrow marketplace.`,
      })
      await fetchPortfolio()
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Cancel Failed',
        description: err instanceof Error ? err.message : 'Unable to cancel listing.',
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleRetire = async (token: OnChainCreditItem) => {
    if (!contract) return
    const entity = (retireEntities[token.id] ?? '').trim() || 'INDUSTRIAL-STEEL-SCOPE1'
    setBusyId(token.id)
    try {
      const tx = await contract.retireCredit(BigInt(token.id), entity)
      toast({
        title: 'Retiring Credit',
        description: `Locking GHC #${token.id} for ${entity}...`,
      })
      await tx.wait()
      toast({
        title: 'Credit Permanently Retired',
        description: `GHC #${token.id} is now soulbound to ${entity}.`,
      })
      await fetchPortfolio()
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Retirement Failed',
        description: err instanceof Error ? err.message : 'Transaction reverted.',
      })
    } finally {
      setBusyId(null)
    }
  }

  const downloadProof = (token: OnChainCreditItem) => {
    const certificate = {
      protocol: 'HyTrace Green Hydrogen Credit Protocol',
      certificateType: 'Proof-of-Retirement',
      network: ACTIVE_NETWORK_NAME,
      tokenId: token.id,
      facilityId: token.facilityId,
      energySource: token.energySource,
      kgHydrogen: token.kgHydrogen,
      mwhProduced: token.mwhProduced,
      kwhPerKg: Number(((token.mwhProduced * 1000) / Math.max(token.kgHydrogen, 1)).toFixed(2)),
      batchHash: token.batchHash,
      producer: token.producer,
      owner: token.owner,
      retiredByEntity: token.retiredByEntity,
      retiredAtUnix: token.retiredAt,
      retiredAtIso: token.retiredAt > 0 ? new Date(token.retiredAt * 1000).toISOString() : null,
    }
    const blob = new Blob([JSON.stringify(certificate, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hytrace-retirement-ghc-${token.id}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const activeTokens = tokens.filter((t) => !t.isRetired)
  const retiredTokens = tokens.filter((t) => t.isRetired)
  const wrongNetwork = chainId !== null && chainId !== targetChainId

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight">My Credit Portfolio</h1>
          <p className="text-muted-foreground">
            List verified credits into GHCMarketplace escrow or permanently retire them on-chain with a legal entity claim.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchPortfolio} disabled={!account || isLoading}>
          <RefreshCw className="mr-2 h-4 w-4" /> Refresh Wallet Credits
        </Button>
      </div>

      {!account && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Wallet Not Connected</AlertTitle>
          <AlertDescription>
            Connect MetaMask ({ACTIVE_NETWORK_NAME}) to manage your owned green hydrogen credits.
          </AlertDescription>
        </Alert>
      )}

      {wrongNetwork && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Wrong Network</AlertTitle>
          <AlertDescription>
            Switch MetaMask from chain {chainId} to {targetChainId} ({ACTIVE_NETWORK_NAME}) before listing or retiring credits.
          </AlertDescription>
        </Alert>
      )}

      <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Owned Active Credits</CardDescription>
            <CardTitle className="font-mono text-3xl">{activeTokens.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Currently Listed in Escrow</CardDescription>
            <CardTitle className="font-mono text-3xl">
              {activeTokens.filter((t) => t.isListed).length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Permanently Retired</CardDescription>
            <CardTitle className="font-mono text-3xl">{retiredTokens.length}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center rounded-lg border-2 border-black py-12">
          <Loader className="h-8 w-8 animate-spin" />
          <p className="mt-2 text-muted-foreground">Loading your on-chain holdings...</p>
        </div>
      ) : (
        <div className="space-y-12">
          <section>
            <h2 className="mb-4 font-headline text-2xl font-bold">Active Credits</h2>
            {activeTokens.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {activeTokens.map((token) => {
                  const kwhPerKg =
                    token.kgHydrogen > 0 ? (token.mwhProduced * 1000) / token.kgHydrogen : 0
                  const busy = busyId === token.id
                  return (
                    <Card key={token.id} className="flex flex-col justify-between">
                      <CardHeader>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="font-mono">GHC #{token.id}</CardTitle>
                            <CardDescription className="font-medium text-foreground">
                              {token.facilityId}
                            </CardDescription>
                          </div>
                          <div className="flex items-center gap-2">
                            {token.isListed && <Badge>Listed: {token.priceEth} ETH</Badge>}
                            {energyIcons[token.energySource] || null}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="grid grid-cols-2 gap-2 rounded-md border border-black/20 bg-muted/40 p-2.5 text-xs">
                          <div>
                            <span className="text-muted-foreground">Output:</span>{' '}
                            <span className="font-bold">{token.kgHydrogen.toLocaleString()} kg H2</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Efficiency:</span>{' '}
                            <span className="font-mono font-bold">{kwhPerKg.toFixed(1)} kWh/kg</span>
                          </div>
                          <div className="col-span-2 truncate font-mono text-[11px] text-muted-foreground">
                            Hash: {token.batchHash}
                          </div>
                        </div>

                        {token.isListed ? (
                          <Button
                            variant="outline"
                            className="w-full"
                            disabled={busy || wrongNetwork}
                            onClick={() => handleCancelListing(token.id)}
                          >
                            {busy ? (
                              <Loader className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <XCircle className="mr-2 h-4 w-4" />
                            )}
                            Cancel Escrow Listing ({token.priceEth} ETH)
                          </Button>
                        ) : (
                          <div className="space-y-2 rounded-md border border-black/20 p-2.5">
                            <div className="text-xs font-semibold">Sell via GHCMarketplace</div>
                            <div className="flex gap-2">
                              <Input
                                type="number"
                                step="0.01"
                                placeholder="0.05 ETH"
                                value={listPrices[token.id] ?? '0.05'}
                                onChange={(e) =>
                                  setListPrices((p) => ({ ...p, [token.id]: e.target.value }))
                                }
                              />
                              <Button
                                size="sm"
                                disabled={busy || wrongNetwork}
                                onClick={() => handleListCredit(token)}
                              >
                                {busy ? (
                                  <Loader className="h-4 w-4 animate-spin" />
                                ) : (
                                  <>
                                    <Tag className="mr-1 h-3.5 w-3.5" /> List
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                        )}

                        <div className="space-y-2 rounded-md border border-black/20 p-2.5">
                          <div className="text-xs font-semibold">Retire for ESG Claim (Permanent)</div>
                          <div className="flex gap-2">
                            <Input
                              placeholder="Legal Entity ID (e.g. ADANI-GREEN-2026)"
                              value={retireEntities[token.id] ?? ''}
                              onChange={(e) =>
                                setRetireEntities((r) => ({ ...r, [token.id]: e.target.value }))
                              }
                            />
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={busy || wrongNetwork || token.isListed}
                              onClick={() => handleRetire(token)}
                              title={
                                token.isListed
                                  ? 'Cancel active listing before retiring credit'
                                  : 'Permanently retire credit'
                              }
                            >
                              {busy ? <Loader className="h-4 w-4 animate-spin" /> : 'Retire'}
                            </Button>
                          </div>
                          {token.isListed && (
                            <p className="text-[11px] text-muted-foreground">
                              Cancel escrow listing before permanently retiring.
                            </p>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            ) : (
              <p className="text-muted-foreground">
                No active credits in this wallet. Purchase one from the Marketplace or mint a verified batch.
              </p>
            )}
          </section>

          <section>
            <h2 className="mb-4 font-headline text-2xl font-bold">Retired Proof Archive</h2>
            {retiredTokens.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {retiredTokens.map((token) => (
                  <Card key={token.id} className="bg-muted/40">
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div>
                          <CardTitle className="font-mono">GHC #{token.id}</CardTitle>
                          <CardDescription>{token.facilityId}</CardDescription>
                        </div>
                        <Badge variant="outline" className="border-emerald-700 bg-emerald-100 text-emerald-900">
                          <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Retired
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      <div>
                        <span className="text-muted-foreground">Claiming Entity:</span>{' '}
                        <span className="font-mono font-semibold">{token.retiredByEntity}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Hydrogen Offset:</span>{' '}
                        <span className="font-semibold">
                          {token.kgHydrogen.toLocaleString()} kg H2 ({token.energySource})
                        </span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => downloadProof(token)}
                      >
                        <Download className="mr-2 h-4 w-4" /> Download Proof JSON
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground">No permanently retired credits in this wallet yet.</p>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
