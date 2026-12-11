import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  evaluateTelemetryPhysics,
  signTelemetryAttestation,
} from "@/lib/telemetry-verifier";
import { ACTIVE_CHAIN_ID, GHC_CONTRACT_ADDRESS } from "@/lib/blockchain";

const AttestSchema = z.object({
  producerAddress: z.string().min(42).max(42),
  facilityId: z.string().min(3).max(64),
  energySource: z.enum(["Solar", "Wind", "Hydro"]),
  renewableMwh: z.coerce.number().nonnegative(),
  mwhProduced: z.coerce.number().positive(),
  kgHydrogen: z.coerce.number().positive(),
  waterLiters: z.coerce.number().nonnegative(),
  productionDate: z.coerce.number().int().positive(),
  batchNonce: z.string().optional(),
});

// Well-known public Hardhat Account #0 key used ONLY on local dev chain 31337
const LOCAL_HARDHAT_ACCOUNT_0 =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = AttestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid telemetry payload",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const physics = evaluateTelemetryPhysics(input);

    if (!physics.passed) {
      return NextResponse.json(
        {
          error: "Telemetry physics check failed — attestation denied",
          physics,
        },
        { status: 422 }
      );
    }

    const certifierKey =
      process.env.CERTIFIER_PRIVATE_KEY?.trim() ||
      (ACTIVE_CHAIN_ID === 31337 ? LOCAL_HARDHAT_ACCOUNT_0 : "");

    if (!certifierKey) {
      return NextResponse.json(
        {
          error:
            "Server CERTIFIER_PRIVATE_KEY is not configured for non-local network.",
        },
        { status: 500 }
      );
    }

    const contractAddress =
      process.env.NEXT_PUBLIC_GHC_CONTRACT_ADDRESS?.trim() ||
      GHC_CONTRACT_ADDRESS;

    if (!contractAddress) {
      return NextResponse.json(
        {
          error:
            "GreenHydrogenCredit contract address is not configured. Run deploy script first.",
        },
        { status: 500 }
      );
    }

    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const { signature, signerAddress } = await signTelemetryAttestation({
      privateKey: certifierKey,
      chainId: ACTIVE_CHAIN_ID,
      contractAddress,
      producer: input.producerAddress,
      facilityId: input.facilityId.trim(),
      energySource: input.energySource,
      mwhProduced: Math.round(input.mwhProduced),
      kgHydrogen: Math.round(input.kgHydrogen),
      productionDate: input.productionDate,
      batchHash: physics.batchHash,
      deadline,
    });

    return NextResponse.json({
      verified: true,
      physics,
      attestation: {
        producer: input.producerAddress,
        facilityId: input.facilityId.trim(),
        energySource: input.energySource,
        mwhProduced: Math.round(input.mwhProduced),
        kgHydrogen: Math.round(input.kgHydrogen),
        productionDate: input.productionDate,
        batchHash: physics.batchHash,
        deadline,
        signature,
        certifierSigner: signerAddress,
        chainId: ACTIVE_CHAIN_ID,
        contractAddress,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Attestation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
