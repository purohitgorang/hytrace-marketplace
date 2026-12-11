# HyTrace: Green Hydrogen Credit (GHC) Protocol

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15.3.3-black.svg)](https://nextjs.org/)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.24%20ERC--721-3c3c3d.svg)](contracts/GreenHydrogenCredit.sol)
[![Hardhat](https://img.shields.io/badge/Hardhat-2.22-f7df1e.svg)](hardhat.config.cjs)

**HyTrace** is a full-stack Web3 + physical telemetry verification protocol for issuing, escrowing, trading, and permanently retiring Green Hydrogen Credits (**ERC-721**). It pairs off-chain electrolyzer stoichiometry auditing (`POST /api/attest`) with **EIP-712** cryptographic certifier signatures verified directly inside `GreenHydrogenCredit.sol`.

---

## Architecture: Closing the Physical-to-Digital Verification Loop

```
Physical Electrolyzer Telemetry (facilityId, energySource, mwhProduced, renewableMwh, kgHydrogen, waterLiters)
        │
        ▼  POST /api/attest  (src/lib/telemetry-verifier.ts)
  • Stoichiometry check: 48–60 kWh / kg H2
  • Demineralized water check: >= 9 L / kg H2
  • 100% Renewable Feed check: renewableMwh === mwhProduced
  • Produces keccak256 batchHash + EIP-712 Certifier Attestation signature
        │
        ▼  contracts/GreenHydrogenCredit.sol  (ERC721Enumerable + AccessControl + EIP712)
  • Verifies CERTIFIER_ROLE signature via ECDSA.recover
  • Blocks replay of identical batchHash (DuplicateBatchAttestation)
  • Locks retired credits in _update() (soulbound compliance proof + retiredByEntity)
        │
        ▼  contracts/GHCMarketplace.sol  (ReentrancyGuard Escrow)
  • listCredit / cancelListing / buyCredit atomic ETH <-> ERC-721 settlement
```

---

## Smart Contracts & Frontend Modules

| Component | Path | Purpose |
|---|---|---|
| Credit Registry Contract | `contracts/GreenHydrogenCredit.sol` | EIP-712 attested ERC-721 issuance, batch replay guard, and irreversible retirement lock |
| Escrow Marketplace | `contracts/GHCMarketplace.sol` | Trustless atomic listing, cancellation, and ETH settlement |
| Telemetry Verifier & Signer | `src/lib/telemetry-verifier.ts` & `src/app/api/attest/route.ts` | Validates electrolysis physics bounds and issues EIP-712 attestations |
| Producer Portal | `src/app/producer/page.tsx` | Submits batch telemetry, previews rejection of greenwashing batches, and mints verified credits |
| Buyer Marketplace | `src/app/buyer/page.tsx` | Streams active escrow listings over public RPC (works read-only without a wallet) and executes `buyCredit` |
| Portfolio & Retirement | `src/app/portfolio/page.tsx` | Manages listings (`approve` + `listCredit`), permanent retirements, and downloadable Proof-of-Retirement JSON |
| Public Audit Trail | `src/app/regulator/page.tsx` | Indexes `CreditIssued`, `CreditListed`, `CreditSold`, and `CreditRetired` events with kWh/kg checks |
| AI & Telemetry Audit | `src/app/api/analyze/route.ts` & `src/app/analysis/page.tsx` | Analyzes telemetry CSVs and spot orderbooks via Gemini Genkit (with deterministic offline fallback) |

---

## Quick Start (Local Hardhat Network — No Real Funds or API Keys Required)

### 1. Install Dependencies
```bash
npm install --legacy-peer-deps
```

### 2. Run Smart Contract Unit Tests
```bash
npm run test:contracts
```

### 3. Start Local Blockchain, Deploy & Seed Sample Credits
Open Terminal 1:
```bash
npm run node:local
```

Open Terminal 2 to deploy both contracts, seed 3 verified hydrogen batches (2 active escrow listings + 1 retired batch), generate `src/lib/contracts.generated.ts`, and populate `.env.local`:
```bash
npm run deploy:local
```

### 4. Start the Next.js Application
```bash
npm run dev
```
Open `http://localhost:9002`.
- `/buyer`, `/regulator`, and `/analysis` work immediately in read-only mode against `http://127.0.0.1:8545`.
- To sign mint/buy/retire transactions in MetaMask, add the local Hardhat network (`RPC: http://127.0.0.1:8545`, `Chain ID: 31337`, `Currency: ETH`) and import a Hardhat test account from the node terminal.

---

## Optional Configuration (Sepolia Testnet & Gemini AI)

Copy `.env.example` to `.env.local` for custom RPC or Gemini enrichment:
- `NEXT_PUBLIC_CHAIN_ID`: `31337` (local) or `11155111` (Sepolia)
- `NEXT_PUBLIC_RPC_URL`: JSON-RPC endpoint URL
- `ATTESTOR_PRIVATE_KEY`: Server-side key holding `CERTIFIER_ROLE` (auto-defaults to Hardhat dev signer only on chain `31337`; required on non-local networks)
- `GEMINI_API_KEY`: Optional Google AI key for `/api/analyze` (falls back to deterministic stoichiometry & orderbook heuristics when omitted)

---

## Scope & Prototype Boundaries

- **Simulated Plant Telemetry Input:** Producers submit batch readings through `/producer` (with sample presets) rather than direct live SCADA/Modbus ingestion, while `/api/attest` enforces real thermodynamic bounds and EIP-712 signatures.
- **Testnet / Local Execution:** Engineered for local Hardhat (`31337`) and Sepolia (`11155111`); formal third-party security audits are out of scope for this prototype.
