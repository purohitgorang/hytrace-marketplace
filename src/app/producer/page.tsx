'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { format } from 'date-fns'
import {
  Calendar as CalendarIcon,
  Sun,
  Wind,
  Droplets,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  FlaskConical,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Calendar } from '@/components/ui/calendar'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { useWallet } from '@/hooks/use-wallet'
import { ACTIVE_NETWORK_NAME } from '@/lib/blockchain'

const formSchema = z.object({
  producerAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid Ethereum address'),
  facilityId: z.string().min(3, 'Facility ID must be at least 3 characters'),
  energySource: z.enum(['Solar', 'Wind', 'Hydro']),
  mwhProduced: z.coerce.number().int().positive('Total MWh must be positive'),
  renewableMwh: z.coerce.number().int().min(0, 'Renewable MWh cannot be negative'),
  kgHydrogen: z.coerce.number().int().positive('Hydrogen output (kg) must be positive'),
  waterLiters: z.coerce.number().int().positive('Demineralized water (L) must be positive'),
  productionDate: z.date({ required_error: 'Production date is required' }),
})

type FormValues = z.infer<typeof formSchema>

interface AttestPhysics {
  passed: boolean
  kwhPerKg: number
  litersPerKg: number
  renewableRatioPct: number
  reasons: string[]
  batchHash: string
}

interface AttestResponse {
  verified?: boolean
  error?: string
  physics?: AttestPhysics
  attestation?: {
    producer: string
    facilityId: string
    energySource: string
    mwhProduced: number
    kgHydrogen: number
    productionDate: number
    batchHash: string
    deadline: number
    signature: string
    certifierSigner: string
  }
}

export default function ProducerPage() {
  const { toast } = useToast()
  const { account, contract, chainId, targetChainId, error: walletError } = useWallet()

  const [isVerifying, setIsVerifying] = useState(false)
  const [isMinting, setIsMinting] = useState(false)
  const [attestResult, setAttestResult] = useState<AttestResponse | null>(null)
  const [mintReceipt, setMintReceipt] = useState<{ txHash: string; batchHash: string } | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      producerAddress: '',
      facilityId: 'KUTCH-ELECTROLYZER-01',
      energySource: 'Solar',
      mwhProduced: 55,
      renewableMwh: 55,
      kgHydrogen: 1000,
      waterLiters: 10000,
      productionDate: new Date(),
    },
  })

  useEffect(() => {
    if (account) {
      form.setValue('producerAddress', account, { shouldValidate: true })
    }
  }, [account, form])

  const applyValidPreset = () => {
    setAttestResult(null)
    setMintReceipt(null)
    form.reset({
      producerAddress: account || form.getValues('producerAddress') || '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      facilityId: 'KUTCH-SOLAR-PEM-04',
      energySource: 'Solar',
      mwhProduced: 55,
      renewableMwh: 55,
      kgHydrogen: 1000,
      waterLiters: 10500,
      productionDate: new Date(),
    })
  }

  const applyInvalidPreset = () => {
    setAttestResult(null)
    setMintReceipt(null)
    form.reset({
      producerAddress: account || form.getValues('producerAddress') || '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      facilityId: 'GRID-BLENDED-TEST-99',
      energySource: 'Solar',
      mwhProduced: 55,
      renewableMwh: 32,
      kgHydrogen: 1500,
      waterLiters: 9000,
      productionDate: new Date(),
    })
  }

  async function onVerifyTelemetry(values: FormValues) {
    setIsVerifying(true)
    setAttestResult(null)
    setMintReceipt(null)

    try {
      const productionTimestamp = Math.floor(values.productionDate.getTime() / 1000)
      const res = await fetch('/api/attest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          producerAddress: values.producerAddress,
          facilityId: values.facilityId,
          energySource: values.energySource,
          renewableMwh: values.renewableMwh,
          mwhProduced: values.mwhProduced,
          kgHydrogen: values.kgHydrogen,
          waterLiters: values.waterLiters,
          productionDate: productionTimestamp,
          batchNonce: `${Date.now()}`,
        }),
      })
      const data: AttestResponse = await res.json()
      setAttestResult(data)

      if (!res.ok) {
        toast({
          variant: 'destructive',
          title: 'Telemetry Audit Rejected',
          description: data.error || 'Batch failed electrolysis stoichiometry rules.',
        })
      } else {
        toast({
          title: 'Telemetry Verified & EIP-712 Signed',
          description: `Efficiency ${data.physics?.kwhPerKg.toFixed(1)} kWh/kg H2 · 100% Renewable`,
        })
      }
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Verification Request Failed',
        description: err instanceof Error ? err.message : 'Unable to reach /api/attest',
      })
    } finally {
      setIsVerifying(false)
    }
  }

  async function onMintWithAttestation() {
    if (!contract || !account) {
      toast({
        variant: 'destructive',
        title: 'Wallet Not Connected',
        description: 'Connect your producer wallet on ' + ACTIVE_NETWORK_NAME + ' to submit the mint transaction.',
      })
      return
    }
    if (!attestResult?.verified || !attestResult.attestation) {
      toast({
        variant: 'destructive',
        title: 'Attestation Missing',
        description: 'Run telemetry verification first to obtain an EIP-712 signature.',
      })
      return
    }

    const att = attestResult.attestation
    setIsMinting(true)
    try {
      const tx = await contract.certifyAndIssueCredit(
        att.producer,
        att.facilityId,
        att.energySource,
        BigInt(att.mwhProduced),
        BigInt(att.kgHydrogen),
        BigInt(att.productionDate),
        att.batchHash,
        BigInt(att.deadline),
        att.signature
      )

      toast({
        title: 'Mint Transaction Submitted',
        description: `Tx ${tx.hash.slice(0, 12)}... waiting for block confirmation.`,
      })

      await tx.wait()
      setMintReceipt({ txHash: tx.hash, batchHash: att.batchHash })
      setAttestResult(null)
      toast({
        title: 'Green Hydrogen Credit Minted',
        description: `Verified credit issued on-chain for ${att.facilityId}.`,
      })
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Smart contract rejected the attestation or transaction.'
      toast({
        variant: 'destructive',
        title: 'Minting Failed',
        description: message,
      })
    } finally {
      setIsMinting(false)
    }
  }

  const wrongNetwork = chainId !== null && chainId !== targetChainId

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight">
            Producer Telemetry &amp; Minting
          </h1>
          <p className="text-muted-foreground">
            Submit electrolyzer batch readings for stoichiometry verification (48–60 kWh/kg H2, 100% renewable) and mint EIP-712 attested ERC-721 credits.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={applyValidPreset}>
            <ShieldCheck className="mr-2 h-4 w-4 text-emerald-700" />
            Preset: Valid Solar Batch
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={applyInvalidPreset}>
            <ShieldAlert className="mr-2 h-4 w-4 text-rose-600" />
            Preset: Greenwashing Batch
          </Button>
        </div>
      </div>

      {!account && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Wallet Not Connected</AlertTitle>
          <AlertDescription>
            You can test telemetry verification right away. Connect your MetaMask wallet ({ACTIVE_NETWORK_NAME}) when ready to mint on-chain.
          </AlertDescription>
        </Alert>
      )}

      {walletError && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Wallet Notice</AlertTitle>
          <AlertDescription>{walletError}</AlertDescription>
        </Alert>
      )}

      {wrongNetwork && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Wrong Network</AlertTitle>
          <AlertDescription>
            Wallet is on chain {chainId}. Please switch MetaMask to chain {targetChainId} ({ACTIVE_NETWORK_NAME}) before minting.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FlaskConical className="h-5 w-5" /> Electrolyzer Batch Telemetry
            </CardTitle>
            <CardDescription>
              Step 1 verifies physical constraints off-chain and issues a cryptographic EIP-712 certifier signature.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onVerifyTelemetry)} className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="facilityId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Plant Facility ID</FormLabel>
                        <FormControl>
                          <Input placeholder="KUTCH-SOLAR-PEM-04" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="energySource"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Renewable Energy Feed</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select energy source" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="Solar">
                              <div className="flex items-center gap-2">
                                <Sun className="h-4 w-4 text-amber-500" /> Solar PV
                              </div>
                            </SelectItem>
                            <SelectItem value="Wind">
                              <div className="flex items-center gap-2">
                                <Wind className="h-4 w-4 text-sky-500" /> Onshore/Offshore Wind
                              </div>
                            </SelectItem>
                            <SelectItem value="Hydro">
                              <div className="flex items-center gap-2">
                                <Droplets className="h-4 w-4 text-blue-600" /> Green Hydro
                              </div>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="producerAddress"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Producer Wallet Address</FormLabel>
                      <FormControl>
                        <Input className="font-mono text-xs" placeholder="0x..." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <FormField
                    control={form.control}
                    name="mwhProduced"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Total Power (MWh)</FormLabel>
                        <FormControl>
                          <Input type="number" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="renewableMwh"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Renewable (MWh)</FormLabel>
                        <FormControl>
                          <Input type="number" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="kgHydrogen"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Output (kg H2)</FormLabel>
                        <FormControl>
                          <Input type="number" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="waterLiters"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>DI Water (L)</FormLabel>
                        <FormControl>
                          <Input type="number" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="productionDate"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Batch Production Date</FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant="outline"
                              className={cn(
                                'w-full pl-3 text-left font-normal',
                                !field.value && 'text-muted-foreground'
                              )}
                            >
                              {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                              <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={field.value}
                            onSelect={field.onChange}
                            disabled={(date) => date > new Date() || date < new Date('2020-01-01')}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button type="submit" disabled={isVerifying || isMinting} className="w-full" size="lg">
                  {isVerifying ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Running Physics Audit...
                    </>
                  ) : (
                    'Step 1: Verify Telemetry & Generate EIP-712 Signature'
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Certifier Attestation Status</CardTitle>
              <CardDescription>
                Electrolysis requires 48–60 kWh/kg H2, at least 9 L H2O/kg H2, and 100% renewable feed.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!attestResult && !mintReceipt && (
                <div className="rounded-lg border border-dashed border-black/30 p-6 text-center text-sm text-muted-foreground">
                  Submit telemetry on the left or test the Greenwashing preset to inspect real-time physics validation.
                </div>
              )}

              {attestResult?.physics && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Stoichiometry Verdict</span>
                    <Badge variant={attestResult.physics.passed ? 'default' : 'destructive'}>
                      {attestResult.physics.passed ? 'VERIFIED GREEN' : 'REJECTED'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-md border-2 border-black bg-muted/40 p-3 text-center">
                    <div>
                      <div className="text-xs text-muted-foreground">Intensity</div>
                      <div className="font-mono text-sm font-bold">
                        {attestResult.physics.kwhPerKg.toFixed(1)} kWh/kg
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Water Feed</div>
                      <div className="font-mono text-sm font-bold">
                        {attestResult.physics.litersPerKg.toFixed(1)} L/kg
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Renewable</div>
                      <div className="font-mono text-sm font-bold">
                        {attestResult.physics.renewableRatioPct.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  {!attestResult.physics.passed && (
                    <Alert variant="destructive">
                      <ShieldAlert className="h-4 w-4" />
                      <AlertTitle>Mint Blocked by Verifier</AlertTitle>
                      <AlertDescription>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-xs">
                          {attestResult.physics.reasons.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      </AlertDescription>
                    </Alert>
                  )}

                  {attestResult.verified && attestResult.attestation && (
                    <div className="space-y-3 rounded-md border-2 border-black bg-emerald-50 p-3 text-xs text-black">
                      <div className="flex items-center gap-2 font-bold text-emerald-800">
                        <ShieldCheck className="h-4 w-4" /> EIP-712 Signature Ready
                      </div>
                      <div className="space-y-1 font-mono break-all">
                        <div>
                          <span className="font-semibold">Batch Hash:</span>{' '}
                          {attestResult.attestation.batchHash.slice(0, 22)}...
                        </div>
                        <div>
                          <span className="font-semibold">Certifier:</span>{' '}
                          {attestResult.attestation.certifierSigner}
                        </div>
                        <div>
                          <span className="font-semibold">Signature:</span>{' '}
                          {attestResult.attestation.signature.slice(0, 28)}...
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={onMintWithAttestation}
                        disabled={isMinting || !contract || wrongNetwork}
                        className="w-full"
                      >
                        {isMinting ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Confirming Mint...
                          </>
                        ) : (
                          'Step 2: Mint Verified ERC-721 Credit'
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {mintReceipt && (
                <Alert className="border-2 border-black bg-lime-100 text-black">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <AlertTitle>Credit Minted On-Chain</AlertTitle>
                  <AlertDescription className="mt-1 space-y-1 font-mono text-xs break-all">
                    <div>Tx: {mintReceipt.txHash}</div>
                    <div>Batch Hash: {mintReceipt.batchHash}</div>
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
