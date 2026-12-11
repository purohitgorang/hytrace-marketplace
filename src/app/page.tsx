'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getReadOnlyClients, ACTIVE_NETWORK_NAME } from '@/lib/blockchain'
import { ArrowRight, Factory, ShoppingCart, ShieldCheck, Gavel } from 'lucide-react'
import Link from 'next/link'

interface ChainStats {
  totalIssued: number
  listedCount: number
  retiredCount: number
  totalKgH2: number
  connected: boolean
}

export default function Home() {
  const [stats, setStats] = useState<ChainStats>({
    totalIssued: 0,
    listedCount: 0,
    retiredCount: 0,
    totalKgH2: 0,
    connected: false,
  })

  useEffect(() => {
    let active = true
    async function loadStats() {
      const clients = getReadOnlyClients()
      if (!clients) return
      try {
        const total = Number(await clients.creditRead.totalSupply())
        let listed = 0
        let retired = 0
        let kgSum = 0

        for (let i = 0; i < total; i++) {
          const tokenId = Number(await clients.creditRead.tokenByIndex(i))
          const details = await clients.creditRead.creditDetails(tokenId)
          const listing = await clients.marketplaceRead.listings(tokenId)
          kgSum += Number(details.kgHydrogen)
          if (details.isRetired) retired++
          if (listing.active && !details.isRetired) listed++
        }

        if (active) {
          setStats({
            totalIssued: total,
            listedCount: listed,
            retiredCount: retired,
            totalKgH2: kgSum,
            connected: true,
          })
        }
      } catch {
        if (active) {
          setStats((prev) => ({ ...prev, connected: false }))
        }
      }
    }
    loadStats()
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="container mx-auto flex min-h-[calc(100vh-8rem)] flex-col items-center justify-center gap-8 px-4 py-12">
      <div className="flex w-full max-w-4xl flex-col items-center text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border-2 border-black bg-lime-200 px-3 py-1 text-xs font-bold uppercase tracking-wider text-black">
          <ShieldCheck className="h-4 w-4" />
          <span>EIP-712 Plant Telemetry + ERC-721 Escrow · {ACTIVE_NETWORK_NAME}</span>
        </div>

        <h1 className="font-headline text-5xl font-bold tracking-tight text-foreground sm:text-6xl md:text-7xl">
          Verify. Trade. Retire.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted-foreground sm:text-xl">
          HyTrace enforces green hydrogen stoichiometry off-chain via signed EIP-712 plant attestations and settles tamper-evident ERC-721 credits atomically on-chain to prevent greenwashing and double-counting.
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Button asChild size="lg" className="text-lg">
            <Link href="/producer">
              <Factory className="mr-2" /> Producer Verify &amp; Mint
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary" className="text-lg">
            <Link href="/buyer">
              <ShoppingCart className="mr-2" /> Explore Marketplace <ArrowRight className="ml-2" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="text-lg">
            <Link href="/regulator">
              <Gavel className="mr-2" /> Public Audit Trail
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid w-full max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Verified Batches</CardDescription>
            <CardTitle className="font-mono text-3xl">
              {stats.connected ? stats.totalIssued : '--'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            EIP-712 attested ERC-721 credits
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Hydrogen Provenance</CardDescription>
            <CardTitle className="font-mono text-3xl">
              {stats.connected ? `${stats.totalKgH2.toLocaleString()} kg` : '--'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Validated 48–60 kWh/kg stoichiometry
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Escrow Listings</CardDescription>
            <CardTitle className="font-mono text-3xl">
              {stats.connected ? stats.listedCount : '--'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Available via GHCMarketplace
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Permanently Retired</CardDescription>
            <CardTitle className="font-mono text-3xl">
              {stats.connected ? stats.retiredCount : '--'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Soulbound claims with entity IDs
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
