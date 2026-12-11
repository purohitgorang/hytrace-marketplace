import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { runTelemetryAndMarketAudit } from '@/ai/flows/audit-plant-telemetry'

const analyzeSchema = z.object({
  tradingData: z.string().trim().min(10, 'Provide at least 10 characters of telemetry or trading data.'),
})

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = analyzeSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid analysis payload',
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      )
    }

    const analysis = await runTelemetryAndMarketAudit(parsed.data.tradingData)
    return NextResponse.json(analysis)
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Unable to run telemetry/market analysis',
      },
      { status: 500 }
    )
  }
}
