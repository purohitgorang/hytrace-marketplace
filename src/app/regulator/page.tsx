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
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  FileCheck,
  Repeat,
  ShieldCheck,
  ShieldAlert,
  Tag,
  RefreshCw,
  Loader,
  AlertTriangle,
} from 'lucide-react'
import {
  getReadOnlyClients,
  OnChainCreditItem,
  ACTIVE_NETWORK_NAME,
  ACTIVE_RPC_URL,
} from '@/lib/blockchain'

interface OnChainEventRow {
  key: string
  blockNumber: number
  logIndex: number
  txHash: string
  eventType: 'CreditIssued' | 'CreditListed' | 'CreditSold' | 'CreditRetired'
  tokenId: number
  summary: string
}

const eventBadges: Record<OnChainEventRow['eventType'], React.ReactNode> = {
  CreditIssued: (
    <Badge variant="default" className="gap-1">
      <FileCheck className="h-3.5 w-3.5" /> Certified Mint
    </Badge>
  ),
  CreditListed: (
    <Badge variant="secondary" className="gap-1">
      <Tag className="h-3.5 w-3.5" /> Escrow Listed
    </Badge>
  ),
  CreditSold: (
    <Badge variant="outline" className="gap-1">
      <Repeat className="h-3.5 w-3.5" /> Escrow Settled
    </Badge>
  ),
  CreditRetired: (
    <Badge variant="destructive" className="gap-1">
      <ShieldCheck className="h-3.5 w-3.5" /> Retired Claim
    </Badge>
  ),
}

export default function RegulatorPage() {
  const [credits, setCredits] = useState<OnChainCreditItem[]>([])
  const [events, setEvents] = useState<OnChainEventRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [rpcError, setRpcError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')

  const loadAuditData = useCallback(async () => {
    setIsLoading(true)
    setRpcError(null)
    const clients = getReadOnlyClients()
    if (!clients) {
      setRpcError('Contract addresses not configured. Run deploy:local first.')
      setIsLoading(false)
      return
    }

    try {
      const total = Number(await clients.creditRead.totalSupply())
      const registry: OnChainCreditItem[] = []

      for (let i = 0; i < total; i++) {
        const tokenId = Number(await clients.creditRead.tokenByIndex(i))
        const [details, owner, listing] = await Promise.all([
          clients.creditRead.creditDetails(tokenId),
          clients.creditRead.ownerOf(tokenId),
          clients.marketplaceRead.listings(tokenId),
        ])

        registry.push({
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

      const [issuedLogs, retiredLogs, listedLogs, soldLogs] = await Promise.all([
        clients.creditRead.queryFilter(clients.creditRead.filters.CreditIssued(), 0),
        clients.creditRead.queryFilter(clients.creditRead.filters.CreditRetired(), 0),
        clients.marketplaceRead.queryFilter(clients.marketplaceRead.filters.CreditListed(), 0),
        clients.marketplaceRead.queryFilter(clients.marketplaceRead.filters.CreditSold(), 0),
      ])

      const parsedEvents: OnChainEventRow[] = []

      for (const log of issuedLogs) {
        if (!('args' in log)) continue
        const args = log.args
        parsedEvents.push({
          key: `issued-${log.transactionHash}-${log.index}`,
          blockNumber: log.blockNumber,
          logIndex: log.index,
          txHash: log.transactionHash,
          eventType: 'CreditIssued',
          tokenId: Number(args.tokenId),
          summary: `Facility ${args.facilityId} (${args.energySource}, ${Number(args.kgHydrogen)} kg H2 / ${Number(args.mwhProduced)} MWh) · batch ${String(args.batchHash).slice(0, 14)}...`,
        })
      }

      for (const log of listedLogs) {
        if (!('args' in log)) continue
        const args = log.args
        parsedEvents.push({
          key: `listed-${log.transactionHash}-${log.index}`,
          blockNumber: log.blockNumber,
          logIndex: log.index,
          txHash: log.transactionHash,
          eventType: 'CreditListed',
          tokenId: Number(args.tokenId),
          summary: `Seller ${String(args.seller).slice(0, 8)}... listed at ${formatEther(args.priceWei)} ETH`,
        })
      }

      for (const log of soldLogs) {
        if (!('args' in log)) continue
        const args = log.args
        parsedEvents.push({
          key: `sold-${log.transactionHash}-${log.index}`,
          blockNumber: log.blockNumber,
          logIndex: log.index,
          txHash: log.transactionHash,
          eventType: 'CreditSold',
          tokenId: Number(args.tokenId),
          summary: `Sold by ${String(args.seller).slice(0, 8)}... to ${String(args.buyer).slice(0, 8)}... for ${formatEther(args.priceWei)} ETH`,
        })
      }

      for (const log of retiredLogs) {
        if (!('args' in log)) continue
        const args = log.args
        parsedEvents.push({
          key: `retired-${log.transactionHash}-${log.index}`,
          blockNumber: log.blockNumber,
          logIndex: log.index,
          txHash: log.transactionHash,
          eventType: 'CreditRetired',
          tokenId: Number(args.tokenId),
          summary: `Permanently retired by ${args.retiredBy.slice(0, 8)}... · Entity Claim: ${args.legalEntityId}`,
        })
      }

      parsedEvents.sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex)
      setCredits(registry)
      setEvents(parsedEvents)
    } catch (err: unknown) {
      setRpcError(
        err instanceof Error
          ? `Unable to query audit trail from ${ACTIVE_RPC_URL}: ${err.message}`
          : 'Failed to load on-chain audit logs.'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAuditData()
  }, [loadAuditData])

  const q = searchTerm.trim().toLowerCase()
  const filteredCredits = credits.filter(
    (c) =>
      !q ||
      c.facilityId.toLowerCase().includes(q) ||
      c.energySource.toLowerCase().includes(q) ||
      c.retiredByEntity.toLowerCase().includes(q) ||
      `#${c.id}`.includes(q)
  )

  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight">
            Regulator &amp; Public Audit Trail
          </h1>
          <p className="text-muted-foreground">
            Live verification of every certified hydrogen batch and immutable contract event on {ACTIVE_NETWORK_NAME}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Search facility, entity, #id..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-64"
          />
          <Button variant="outline" size="icon" onClick={loadAuditData} title="Refresh audit trail">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {rpcError && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>RPC Connection Error</AlertTitle>
          <AlertDescription>{rpcError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Certified Green Hydrogen Batch Registry</CardTitle>
          <CardDescription>
            Each row checks electrolyzer stoichiometry (48–60 kWh/kg H2) directly from immutable on-chain state.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Credit</TableHead>
                <TableHead>Facility &amp; Batch Hash</TableHead>
                <TableHead>Production</TableHead>
                <TableHead>Physics Check</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Claiming Entity / Owner</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-20 text-center">
                    <Loader className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : filteredCredits.length > 0 ? (
                filteredCredits.map((c) => {
                  const kwhPerKg = c.kgHydrogen > 0 ? (c.mwhProduced * 1000) / c.kgHydrogen : 0
                  const physicsOk = kwhPerKg >= 48 && kwhPerKg <= 60
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono font-bold">#{c.id}</TableCell>
                      <TableCell>
                        <div className="font-medium">{c.facilityId}</div>
                        <div className="font-mono text-xs text-muted-foreground">{c.batchHash.slice(0, 18)}...</div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          {c.kgHydrogen.toLocaleString()} kg H2 · {c.mwhProduced} MWh ({c.energySource})
                        </div>
                      </TableCell>
                      <TableCell>
                        {physicsOk ? (
                          <Badge className="gap-1 bg-emerald-600 text-white">
                            <ShieldCheck className="h-3.5 w-3.5" /> {kwhPerKg.toFixed(1)} kWh/kg
                          </Badge>
                        ) : (
                          <Badge variant="destructive" className="gap-1">
                            <ShieldAlert className="h-3.5 w-3.5" /> {kwhPerKg.toFixed(1)} kWh/kg
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.isRetired ? (
                          <Badge variant="destructive">Retired</Badge>
                        ) : c.isListed ? (
                          <Badge>Listed ({c.priceEth} ETH)</Badge>
                        ) : (
                          <Badge variant="secondary">Active</Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {c.isRetired
                          ? c.retiredByEntity
                          : `${c.owner.slice(0, 6)}...${c.owner.slice(-4)}`}
                      </TableCell>
                    </TableRow>
                  )
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="h-20 text-center text-muted-foreground">
                    No certified credits found on-chain.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>On-Chain Provenance Event Feed</CardTitle>
          <CardDescription>
            Chronological log parsed from GreenHydrogenCredit &amp; GHCMarketplace contract events.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Block</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Credit</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Tx Hash</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-20 text-center">
                    <Loader className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : events.length > 0 ? (
                events.map((ev) => (
                  <TableRow key={ev.key}>
                    <TableCell className="font-mono text-xs">#{ev.blockNumber}</TableCell>
                    <TableCell>{eventBadges[ev.eventType]}</TableCell>
                    <TableCell className="font-mono font-bold">#{ev.tokenId}</TableCell>
                    <TableCell className="text-sm">{ev.summary}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {ev.txHash.slice(0, 10)}...{ev.txHash.slice(-6)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="h-20 text-center text-muted-foreground">
                    No contract events indexed yet.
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
