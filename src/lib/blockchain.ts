import { ethers, JsonRpcProvider } from "ethers";
import {
  GENERATED_DEPLOYMENT,
  GENERATED_CREDIT_ABI,
  GENERATED_MARKETPLACE_ABI,
} from "./contracts.generated";

export const ACTIVE_CHAIN_ID = Number(
  process.env.NEXT_PUBLIC_CHAIN_ID || GENERATED_DEPLOYMENT.chainId || 31337
);

export const ACTIVE_CHAIN_HEX = `0x${ACTIVE_CHAIN_ID.toString(16)}`;

export const ACTIVE_NETWORK_NAME =
  ACTIVE_CHAIN_ID === 31337
    ? "Hardhat Local (31337)"
    : ACTIVE_CHAIN_ID === 11155111
      ? "Sepolia Testnet (11155111)"
      : `Chain ${ACTIVE_CHAIN_ID}`;

export const ACTIVE_RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ||
  (ACTIVE_CHAIN_ID === 31337 ? "http://127.0.0.1:8545" : "");

const envCredit = process.env.NEXT_PUBLIC_GHC_CONTRACT_ADDRESS?.trim() || "";
const genCredit = GENERATED_DEPLOYMENT.creditAddress || "";
export const GHC_CONTRACT_ADDRESS =
  envCredit && ethers.isAddress(envCredit)
    ? ethers.getAddress(envCredit)
    : genCredit && ethers.isAddress(genCredit)
      ? ethers.getAddress(genCredit)
      : "";

const envMarket =
  process.env.NEXT_PUBLIC_MARKETPLACE_CONTRACT_ADDRESS?.trim() || "";
const genMarket = GENERATED_DEPLOYMENT.marketplaceAddress || "";
export const MARKETPLACE_CONTRACT_ADDRESS =
  envMarket && ethers.isAddress(envMarket)
    ? ethers.getAddress(envMarket)
    : genMarket && ethers.isAddress(genMarket)
      ? ethers.getAddress(genMarket)
      : "";

export const GHC_CONTRACT_ABI = GENERATED_CREDIT_ABI;
export const MARKETPLACE_CONTRACT_ABI = GENERATED_MARKETPLACE_ABI;

export function getReadOnlyClients() {
  if (!ACTIVE_RPC_URL || !GHC_CONTRACT_ADDRESS || !MARKETPLACE_CONTRACT_ADDRESS) {
    return null;
  }
  const provider = new JsonRpcProvider(ACTIVE_RPC_URL);
  const creditRead = new ethers.Contract(
    GHC_CONTRACT_ADDRESS,
    GHC_CONTRACT_ABI,
    provider
  );
  const marketplaceRead = new ethers.Contract(
    MARKETPLACE_CONTRACT_ADDRESS,
    MARKETPLACE_CONTRACT_ABI,
    provider
  );
  return { provider, creditRead, marketplaceRead };
}

export interface OnChainCreditItem {
  id: number;
  producer: string;
  owner: string;
  facilityId: string;
  energySource: string;
  mwhProduced: number;
  kgHydrogen: number;
  productionDate: string;
  productionTimestamp?: number;
  batchHash: string;
  isRetired: boolean;
  retiredByEntity: string;
  retiredAt: number;
  isListed: boolean;
  listingSeller?: string;
  seller?: string;
  priceEth?: string;
  priceWei?: bigint;
}
