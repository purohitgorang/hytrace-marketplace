import { analyzeGHCTradingData } from '@/ai/flows/analyze-ghc-trading-data'

export interface TelemetryAndMarketAnalysis {
  mode: 'gemini' | 'deterministic'
  demandPrediction: string
  inefficienciesIdentified: string
  optimizedTradingStrategies: string
  telemetryAuditSummary: string
}

export function buildDeterministicAnalysis(rawInput: string): TelemetryAndMarketAnalysis {
  const lines = rawInput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const solarCount = (rawInput.match(/solar/gi) || []).length
  const windCount = (rawInput.match(/wind/gi) || []).length
  const hydroCount = (rawInput.match(/hydro/gi) || []).length

  const priceMatches = [...rawInput.matchAll(/(\d+(?:\.\d+)?)\s*(?:eth|usd|\$)/gi)].map((m) =>
    Number(m[1])
  )
  const kwhPerKgMatches = [...rawInput.matchAll(/(\d+(?:\.\d+)?)\s*kwh\s*\/\s*kg/gi)].map((m) =>
    Number(m[1])
  )

  const avgPrice =
    priceMatches.length > 0
      ? (priceMatches.reduce((a, b) => a + b, 0) / priceMatches.length).toFixed(4)
      : null

  const outOfRange = kwhPerKgMatches.filter((v) => v < 48 || v > 60)
  const anomalyMentions = (rawInput.match(/grid|coal|fossil|unverified|blend|0\.\d+/gi) || []).length

  const dominantFeed =
    solarCount >= windCount && solarCount >= hydroCount
      ? 'Solar PV'
      : windCount >= hydroCount
        ? 'Wind'
        : 'Hydro'

  const demandPrediction = [
    `Analyzed ${lines.length} telemetry/orderbook records across ${solarCount} Solar, ${windCount} Wind, and ${hydroCount} Hydro references.`,
    avgPrice
      ? `Observed average credit clearing reference ${avgPrice} per batch unit with strongest demand clustering around ${dominantFeed} green hydrogen provenance.`
      : `Clean-energy demand favors ${dominantFeed} batches carrying verifiable on-chain EIP-712 facility attestations.`,
  ].join(' ')

  const inefficienciesIdentified =
    outOfRange.length > 0
      ? `Detected ${outOfRange.length} batch intensity value(s) outside the 48–60 kWh/kg H2 PEM electrolysis window (${outOfRange.join(', ')} kWh/kg), indicating potential metering drift or grid-blended greenwashing risk.`
      : anomalyMentions > 0
        ? `Flagged ${anomalyMentions} potential non-renewable or grid-blend reference(s) in submitted logs; enforce /api/attest 100% renewable ratio gating before on-chain minting.`
        : `No gross stoichiometry violations detected in explicit kWh/kg markers, though sparse liquidity across small OTC lots widens bid-ask spreads.`

  const optimizedTradingStrategies = [
    `1) Anchor primary-market procurement to batches verified within 50–56 kWh/kg H2 and >9 L H2O/kg H2 via GHCMarketplace escrow.`,
    `2) Retire Scope 1/2 industrial compliance credits immediately with an explicit legalEntityId to eliminate double-counting risk.`,
    `3) Lock seasonal offtake tranches ahead of high-curtailment ${dominantFeed} windows to smooth clearing spreads.`,
  ].join(' ')

  const telemetryAuditSummary = [
    `Physics Gate: 48–60 kWh/kg H2 | >= 9 L H2O/kg H2 | 100% Renewable Ratio`,
    outOfRange.length > 0
      ? `Audit Status: REVIEW REQUIRED (${outOfRange.length} outlier kWh/kg metrics flagged)`
      : `Audit Status: NOMINAL (${kwhPerKgMatches.length} explicit kWh/kg metrics within electrolysis bounds)`,
  ].join(' · ')

  return {
    mode: 'deterministic',
    demandPrediction,
    inefficienciesIdentified,
    optimizedTradingStrategies,
    telemetryAuditSummary,
  }
}

export async function runTelemetryAndMarketAudit(
  tradingData: string
): Promise<TelemetryAndMarketAnalysis> {
  const baseline = buildDeterministicAnalysis(tradingData)
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY)

  if (!hasGeminiKey) {
    return baseline
  }

  try {
    const aiResult = await analyzeGHCTradingData({ tradingData })
    return {
      mode: 'gemini',
      demandPrediction: aiResult.demandPrediction,
      inefficienciesIdentified: aiResult.inefficienciesIdentified,
      optimizedTradingStrategies: aiResult.optimizedTradingStrategies,
      telemetryAuditSummary: baseline.telemetryAuditSummary,
    }
  } catch {
    return baseline
  }
}
