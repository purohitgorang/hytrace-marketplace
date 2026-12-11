import AnalysisClient from './client'

export default function AnalysisPage() {
  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-headline text-3xl font-bold tracking-tight">
          AI Market &amp; Plant Telemetry Audit
        </h1>
        <p className="text-muted-foreground">
          Inspect Green Hydrogen Credit trading books and electrolyzer telemetry logs using Gemini (when configured) or deterministic stoichiometry heuristics offline.
        </p>
      </div>
      <AnalysisClient />
    </div>
  )
}
