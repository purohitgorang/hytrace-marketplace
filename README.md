# HyTrace (`hytrace-marketplace`)

A prototype **Green Hydrogen Credit (GHC)** tracking and marketplace web app built with **Next.js 15**, **TypeScript**, **Solidity / Hardhat** (local Ethereum chain), and an optional **Google Gemini** audit flow via Genkit.

---

## How It Works (4 Simple Steps)

```
Producer enters plant output (MWh, kg H2, water liters, energy source)
        │
        ▼
1. Physics Check & Signing (`POST /api/attest` + `telemetry-verifier.ts`)
   Validates basic electrolysis ranges (kWh/kg H2, water/kg, 100% renewable)
   and signs an EIP-712 attestation using the local Hardhat certifier key.
        │
        ▼
2. Smart Contracts (`contracts/GreenHydrogenCredit.sol` & `GHCMarketplace.sol`)
   Mints ERC-721 credit batches, lists/buys them in escrow, and retires credits.
        │
        ▼
3. Web App & Optional AI Audit (`src/app/` + `src/ai/flows/`)
   Role pages (Producer, Buyer, Regulator, Portfolio, Analysis).
   `POST /api/analyze` calls Gemini if `GEMINI_API_KEY` is set, or falls back
   to a deterministic rule-based summary.
```

---

## Project Structure — What Every File Actually Does

```text
hytrace-marketplace/
├── README.md                                  # This guide
├── LICENSE                                    # MIT License
├── .env.example                               # Template for RPC, contract addresses, keys
├── next.config.ts                             # Next.js build & image config
├── hardhat.config.cjs                         # Hardhat local blockchain config (chain 31337)
├── package.json                               # Node dependencies & npm scripts
├── run_hytrace.bat                            # Windows launcher helper
├── contracts/
│   ├── GreenHydrogenCredit.sol                # ERC-721 credit token + EIP-712 mint & retire
│   └── GHCMarketplace.sol                     # Fixed-price escrow listing & purchase contract
├── scripts/
│   └── deploy-and-seed.cjs                    # Deploys contracts to Hardhat & seeds demo data
├── test/
│   └── HyTrace.test.cjs                       # Hardhat smart contract tests
├── docs/
│   └── blueprint.md                           # Original project design notes
└── src/
    ├── ai/
    │   ├── dev.ts                             # Genkit local dev entry point
    │   ├── genkit.ts                          # Genkit + Google AI plugin config
    │   └── flows/
    │       ├── analyze-ghc-trading-data.ts    # Gemini prompt & Zod schema for market audit
    │       └── audit-plant-telemetry.ts       # Calls Gemini or falls back to rule-based summary
    ├── app/
    │   ├── page.tsx                           # Home page
    │   ├── layout.tsx                         # Shared app layout & navigation
    │   ├── producer/page.tsx                  # Submit plant telemetry & mint credits
    │   ├── buyer/page.tsx                     # Browse & buy listed credits
    │   ├── portfolio/page.tsx                 # View owned credits & retire them
    │   ├── regulator/page.tsx                 # Inspect minted/retired credit records
    │   ├── analysis/page.tsx & client.tsx     # AI telemetry & market analysis UI
    │   └── api/
    │       ├── attest/route.ts                # Checks physics rules & signs EIP-712 payload
    │       └── analyze/route.ts               # Calls `runTelemetryAndMarketAudit()`
    ├── lib/
    │   ├── blockchain.ts                      # Chain ID, RPC URL, contract address helpers
    │   ├── contracts.generated.ts             # Generated ABIs & deployed addresses
    │   ├── telemetry-verifier.ts              # Electrolysis physics check + EIP-712 signer
    │   ├── mock-data.ts                       # Sample data for UI & demos
    │   └── utils.ts                           # Tailwind class-name helper
    ├── hooks/
    │   ├── use-wallet.tsx                     # Wallet connection state hook
    │   ├── use-mobile.tsx                     # Responsive breakpoint helper
    │   └── use-toast.ts                       # Toast notification helper
    └── components/
        ├── wallet-connect.tsx                 # Connect wallet button/UI
        ├── icons.tsx                          # Shared icon exports
        └── ui/                                # Reusable shadcn/ui primitives (button, card, table...)
```

---

## How to Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Terminal 1 — Start local Hardhat blockchain (chain 31337)
npx hardhat node

# 3. Terminal 2 — Deploy contracts & seed sample data
npx hardhat run scripts/deploy-and-seed.cjs --network localhost

# 4. Run smart contract tests
npx hardhat test

# 5. Terminal 3 — Start Next.js app
npm run dev
```

Copy `.env.example` to `.env.local` if you want to add a `GEMINI_API_KEY`. Without a key, `/api/analyze` automatically uses the deterministic rule-based summary in `src/ai/flows/audit-plant-telemetry.ts`.

---

## Honest Scope & Known Limitations

- **Local dev prototype:** Uses **local Hardhat chain `31337`** with seeded sample data and the well-known public Hardhat Account #0 key for local development signing only. Not deployed to Ethereum mainnet.
- **No caller auth on `/api/attest` yet:** In this version, `/api/attest` signs any telemetry payload that passes the physics check (it does not yet authenticate facilities or verify hardware meters).
- **Gemini fallback:** If `GEMINI_API_KEY` is missing or the Gemini call throws an error, `/api/analyze` silently falls back to `buildDeterministicAnalysis()`.
- **Build config:** `next.config.ts` currently has `typescript.ignoreBuildErrors: true` and `eslint.ignoreDuringBuilds: true` enabled.
