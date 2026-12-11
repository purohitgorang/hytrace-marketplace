import { ethers } from "ethers";

export interface TelemetryInput {
  producerAddress: string;
  facilityId: string;
  energySource: "Solar" | "Wind" | "Hydro";
  renewableMwh: number;
  mwhProduced: number;
  kgHydrogen: number;
  waterLiters: number;
  productionDate: number; // unix timestamp seconds
  batchNonce?: string;
}

export interface PhysicsCheckResult {
  passed: boolean;
  kwhPerKg: number;
  litersPerKg: number;
  renewableRatioPct: number;
  reasons: string[];
  batchHash: string;
}

/**
 * Deterministic stoichiometry & physical consistency check for PEM/Alkaline electrolysis:
 * - Renewable input must cover 100% of electrolyzer energy (renewableMwh >= mwhProduced)
 * - Specific energy consumption must fall in realistic 48 - 60 kWh / kg H2 range
 * - Deionized water input must meet >= 9.0 L / kg H2 stoichiometric floor
 */
export function evaluateTelemetryPhysics(input: TelemetryInput): PhysicsCheckResult {
  const reasons: string[] = [];

  if (!ethers.isAddress(input.producerAddress)) {
    reasons.push("Invalid producer EVM wallet address.");
  }
  if (!input.facilityId || input.facilityId.trim().length < 3) {
    reasons.push("Facility ID is required (at least 3 characters).");
  }
  if (!(input.mwhProduced > 0) || !(input.kgHydrogen > 0)) {
    reasons.push("Produced MWh and kg Hydrogen must both be positive.");
  }

  const kwhPerKg =
    input.kgHydrogen > 0 ? (input.mwhProduced * 1000) / input.kgHydrogen : 0;
  const litersPerKg =
    input.kgHydrogen > 0 ? input.waterLiters / input.kgHydrogen : 0;
  const renewableRatioPct =
    input.mwhProduced > 0
      ? Math.min(100, (input.renewableMwh / input.mwhProduced) * 100)
      : 0;

  if (input.renewableMwh < input.mwhProduced) {
    reasons.push(
      `Renewable energy shortfall: ${input.renewableMwh} MWh clean supply < ${input.mwhProduced} MWh consumed.`
    );
  }
  if (kwhPerKg < 48 || kwhPerKg > 60) {
    reasons.push(
      `Specific energy ${kwhPerKg.toFixed(1)} kWh/kg H2 violates realistic PEM/alkaline bounds (48–60 kWh/kg).`
    );
  }
  if (litersPerKg < 9) {
    reasons.push(
      `Water stoichiometry violation: ${litersPerKg.toFixed(1)} L/kg H2 is below the 9.0 L/kg minimum.`
    );
  }

  const normalizedFacility = input.facilityId.trim().toUpperCase();
  const nonce = input.batchNonce?.trim() || `${input.productionDate}`;
  const batchHash = ethers.keccak256(
    ethers.toUtf8Bytes(
      `${normalizedFacility}|${input.energySource}|${Math.round(input.mwhProduced)}|${Math.round(input.kgHydrogen)}|${Math.round(input.waterLiters)}|${input.productionDate}|${nonce}`
    )
  );

  return {
    passed: reasons.length === 0,
    kwhPerKg: Number(kwhPerKg.toFixed(2)),
    litersPerKg: Number(litersPerKg.toFixed(2)),
    renewableRatioPct: Number(renewableRatioPct.toFixed(1)),
    reasons,
    batchHash,
  };
}

export async function signTelemetryAttestation(params: {
  privateKey: string;
  chainId: number;
  contractAddress: string;
  producer: string;
  facilityId: string;
  energySource: string;
  mwhProduced: number;
  kgHydrogen: number;
  productionDate: number;
  batchHash: string;
  deadline: number;
}): Promise<{ signature: string; signerAddress: string }> {
  const wallet = new ethers.Wallet(params.privateKey);
  const domain = {
    name: "HyTraceGreenHydrogenCredit",
    version: "1",
    chainId: params.chainId,
    verifyingContract: params.contractAddress,
  };

  const types = {
    CreditAttestation: [
      { name: "producer", type: "address" },
      { name: "facilityIdHash", type: "bytes32" },
      { name: "energySourceHash", type: "bytes32" },
      { name: "mwhProduced", type: "uint256" },
      { name: "kgHydrogen", type: "uint256" },
      { name: "productionDate", type: "uint256" },
      { name: "batchHash", type: "bytes32" },
      { name: "deadline", type: "uint256" },
    ],
  };

  const value = {
    producer: params.producer,
    facilityIdHash: ethers.keccak256(ethers.toUtf8Bytes(params.facilityId)),
    energySourceHash: ethers.keccak256(ethers.toUtf8Bytes(params.energySource)),
    mwhProduced: BigInt(Math.round(params.mwhProduced)),
    kgHydrogen: BigInt(Math.round(params.kgHydrogen)),
    productionDate: BigInt(Math.round(params.productionDate)),
    batchHash: params.batchHash,
    deadline: BigInt(Math.round(params.deadline)),
  };

  const signature = await wallet.signTypedData(domain, types, value);
  return { signature, signerAddress: wallet.address };
}
