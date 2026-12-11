'use client'

import { useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Loader2, TrendingUp, Lightbulb, Sparkles, ShieldCheck, AlertTriangle } from 'lucide-react'
import { Label } from '@/components/ui/label'

interface AnalysisResponse {
  mode: 'gemini' | 'deterministic'
  demandPrediction: string
  inefficienciesIdentified: string
  optimizedTradingStrategies: string
  telemetryAuditSummary: string
}

const SAMPLE_SOLAR_ORDERBOOK = `timestamp,facilityId,energySource,kgHydrogen,efficiency,price,status
2026-11-28,KUTCH-SOLAR-PEM-01,Solar,1000,55 kWh/kg,0.08 ETH,Listed
2026-11-29,THAR-WIND-ALK-02,Wind,1500,54 kWh/kg,0.12 ETH,Listed
2026-12-01,HAZIRA-SOLAR-PEM-03,Solar,1000,52 kWh/kg,0.09 ETH,Retired`

const SAMPLE_ANOMALY_LOG = `timestamp,facilityId,energySource,kgHydrogen,efficiency,price,notes
2026-12-02,GRID-TEST-99,Solar,1800,31 kWh/kg,0.04 ETH,Grid-blend supplement suspected
2026-12-03,KUTCH-SOLAR-PEM-01,Solar,1000,55 kWh/kg,0.085 ETH,Clean verified batch`

export default function AnalysisClient() {
  const [tradingData, setTradingData] = useState(SAMPLE_SOLAR_ORDERBOOK)
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AnalysisResponse | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsPending(true)
    setError(null)

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradingData }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Analysis failed')
      } else {
        setResult(data as AnalysisResponse)
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error calling /api/analyze')
    } finally {
      setIsPending(false)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Submit Telemetry &amp; Market Data</CardTitle>
          <CardDescription>
            Paste electrolyzer batch CSV logs or marketplace trades. Runs seamlessly offline without requiring a paid Gemini key.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setTradingData(SAMPLE_SOLAR_ORDERBOOK)}
              >
                Sample: Verified Orderbook
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTradingData(SAMPLE_ANOMALY_LOG)}
              >
                Sample: Stoichiometry Anomaly
              </Button>
            </div>

            <div className="grid w-full gap-1.5">
              <Label htmlFor="tradingData">Telemetry &amp; Trading Input</Label>
              <Textarea
                id="tradingData"
                name="tradingData"
                placeholder="Paste telemetry CSV or GHC trading rows..."
                rows={10}
                value={tradingData}
                onChange={(e) => setTradingData(e.target.value)}
                required
                className="font-mono text-xs"
              />
            </div>

            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Auditing Telemetry &amp; Orderbook...
                </>
              ) : (
                'Analyze Telemetry & Market'
              )}
            </Button>

            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-2xl font-bold">Audit &amp; Strategy Report</h2>
          {result && (
            <Badge variant={result.mode === 'gemini' ? 'default' : 'secondary'}>
              Engine: {result.mode === 'gemini' ? 'Gemini AI' : 'Deterministic Offline'}
            </Badge>
          )}
        </div>

        {!result && !isPending && (
          <Card>
            <CardContent className="flex h-64 flex-col items-center justify-center text-center text-muted-foreground">
              <p>Run an audit on the left to view stoichiometry diagnostics, demand predictions, and procurement strategies.</p>
            </CardContent>
          </Card>
        )}

        {isPending && (
          <Card>
            <CardContent className="flex h-64 flex-col items-center justify-center text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="mt-4 text-muted-foreground">Analyzing batch physics and market liquidity...</p>
            </CardContent>
          </Card>
        )}

        {result && (
          <>
            <Alert>
              <ShieldCheck className="h-4 w-4" />
              <AlertTitle>Telemetry Physics Gate</AlertTitle>
              <AlertDescription>{result.telemetryAuditSummary}</AlertDescription>
            </Alert>
            <Alert>
              <TrendingUp className="h-4 w-4" />
              <AlertTitle>Demand Prediction</AlertTitle>
              <AlertDescription>{result.demandPrediction}</AlertDescription>
            </Alert>
            <Alert>
              <Lightbulb className="h-4 w-4" />
              <AlertTitle>Inefficiencies &amp; Anomaly Audit</AlertTitle>
              <AlertDescription>{result.inefficienciesIdentified}</AlertDescription>
            </Alert>
            <Alert>
              <Sparkles className="h-4 w-4" />
              <AlertTitle>Optimized Trading &amp; Procurement</AlertTitle>
              <AlertDescription>{result.optimizedTradingStrategies}</AlertDescription>
            </Alert>
          </>
        )}
      </div>
    </div>
  )
}
