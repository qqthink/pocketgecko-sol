# PocketGecko SOL — Superteam Earn Submission Pack (Track #2: Consumer Apps)

**Hackathon:** Long Tail: A CoinGecko API Hackathon on Solana (`https://superteam.fun/earn/hackathon/long-tail`)  
**Track:** **Track #2 — Consumer Apps** (*Wallet companions, payment flows, mobile apps, browser extensions, or Blinks that integrate CoinGecko data for everyday utility*)

---

## 1. Ready-to-Paste Superteam Earn Form Answers

### Project Name
`PocketGecko SOL`

### One-Line Tagline (Under 120 chars)
`Everyday Solana wallet X-Ray web app, Manifest V3 Chrome extension & live Blinks powered by CoinGecko + GeckoTerminal.`

### Short Description / Problem & Solution
> Everyday Solana wallet users constantly ask four simple questions that standard wallets fail to answer cleanly:
> 1. *"What are all these long-tail SPL tokens in my wallet actually worth?"* (Most wallets show `$0` for long-tail tokens.)
> 2. *"Which tokens are real value vs. zero-liquidity spam airdrops?"* (Spoofed airdrops trick consumers with fake prices.)
> 3. *"How much SOL is stuck in my empty token accounts?"* (Every sold-out SPL token leaves ~0.002039 SOL trapped in rent.)
> 4. *"What does a transfer or swap cost in real dollars right now — and how can I share a live wallet or token check with friends?"*
>
> **PocketGecko SOL** solves all four in one bright, friendly, read-only consumer companion across **three consumer surfaces** — a **Consumer Web App**, a **standalone Manifest V3 Chrome Extension**, and **spec-compliant Solana Actions v2.2 / Blinks** — powered 100% by live CoinGecko Public API, CoinGecko Onchain DEX (GeckoTerminal) API, and Solana Mainnet RPC (zero fake/mock data, zero sign-in required).

### Key Features Implemented
- **Real Solana Wallet X-Ray (SPL + Token-2022):** Paste any Solana wallet address (or click 1 of 4 live real Mainnet presets like `toly.sol` or our 220+ empty-account `Rent Goldmine` wallet) to inspect real SOL balance, SPL holdings, and NFTs.
- **Hidden Long-Tail Token Pricing & Spoof-Protected Safety Classifier:** Uses CoinGecko Simple Price + CoinGecko Onchain/GeckoTerminal batch `tokens/multi?include=top_pools` to uncover real USD values, 24h changes, DEX liquidity, and 24h volume on long-tail Solana tokens, while shielding consumers from spoofed zero-liquidity airdrops (<\$250 DEX depth excluded from net worth) and separating Dust (<\$1) and NFTs cleanly.
- **Exact SOL Rent Reclaim Estimator:** Sums exact on-chain lamports locked across every 0-balance SPL/Token-2022 account and prices them live in USD via CoinGecko so everyday users immediately see free SOL waiting to be reclaimed.
- **Everyday USD ↔ SOL/USDC Payment Converter & Live Gas Meter:** Combines Solana `getRecentPrioritizationFees` with live CoinGecko SOL/USD & USDC/USD rates so anyone splitting dinner or sending crypto sees exact transaction and priority swap costs in cents.
- **Standalone Manifest V3 Chrome Extension (`extension/`):** Load unpacked in Chrome in 10 seconds — queries live CoinGecko, GeckoTerminal, and Solana Mainnet RPC directly from the toolbar popup with saved wallet persistence.
- **Spec-Compliant Solana Actions v2.2 / Blinks (`/actions.json`, `/api/actions/wallet-check`, `/api/actions/token-check`, `/api/actions/card.svg`):** Renders live dynamic SVG wallet/token cards and constructs genuine verifiable unsigned Solana Mainnet Memo transactions (0 SOL transfer) recording live CoinGecko X-Ray proofs.

### How CoinGecko API Is Used
- **CoinGecko Public / Demo / Pro API (`/api/v3/simple/price`, `/api/v3/simple/token_price/solana`):** Live SOL & USDC USD prices, 24h changes, market caps, everyday USD-to-SOL payment conversion, real-dollar Solana gas cost calculations, and single-token price verification.
- **CoinGecko Onchain DEX / GeckoTerminal API (`/api/v2/networks/solana/tokens/multi`, `/networks/solana/tokens/{mint}`, `/networks/solana/trending_pools`, plus automatic Pro `/onchain` support when `COINGECKO_API_KEY` + `COINGECKO_API_TIER=pro` is set):** Up-to-30-per-batch long-tail SPL token pricing, DEX liquidity depth, 24h volume, top pool metadata, 24h pool price change, consumer safety grading (`A`/`B`/`C`/`D`), and live trending long-tail Solana token discovery.

### Tech Stack
- **Backend & Blinks Server:** Node.js 20, Express, `@solana/web3.js`, In-Memory TTL SmartCache with singleflight deduplication & polite rate-limit backoff
- **Consumer Web App:** Vanilla HTML5/CSS3/ES2023 (Zero build step, Apple-Wallet / Phantom-inspired bright consumer UI)
- **Browser Extension:** Chrome Extension Manifest V3 (`popup.html`, `popup.css`, `popup.js`, `chrome.storage.local`, direct live API calls)
- **Testing:** Node native test runner (`npm test`) — 11 live end-to-end integration tests

### Setup Instructions for Judges
1. Clone repository and run `npm install && npm start` (zero API key required; optional `COINGECKO_API_KEY` in `.env`).
2. Visit `http://localhost:3040` and click any of the 4 live Mainnet wallet presets (`Everyday Starter`, `Rent Goldmine`, `toly.sol`, `Active DeFi`).
3. Run `npm test` to verify all 11 live Solana RPC + CoinGecko + GeckoTerminal + Solana Blink transaction tests pass.
4. Load `extension/` unpacked via `chrome://extensions` (Developer Mode → Load unpacked) to test the standalone Chrome Extension popup live.

---

## 2. 2.5-Minute Consumer Demo Video Script (150 Seconds)

**[0:00 – 0:20] Hook — The Everyday Solana Wallet Problem**
- *Screen:* Open `http://localhost:3040` showing the clean, bright PocketGecko SOL dashboard already alive with real Mainnet data and live SOL/USDC/Gas ticker across the top.
- *Voiceover:* "If you use Solana every day, you've probably opened your wallet and wondered: why do half my tokens say `$0`, which random airdrops are spam, and how much SOL is sitting trapped in empty token accounts? Meet **PocketGecko SOL** — an everyday Solana wallet companion, standalone Chrome extension, and live Solana Blink generator powered 100% by CoinGecko and Solana Mainnet data."

**[0:20 – 0:55] Live Demo #1 — Hidden Long-Tail Value & Rent Goldmine**
- *Screen:* Click the **Everyday Starter** preset (`vines1...`) showing live USDC + long-tail holdings + 1 empty rent account. Then click **Rent Goldmine** (`CuieVD...`). Highlight the Emerald **Reclaimable SOL Rent** card lighting up with **220+ empty accounts locking ~0.45 SOL (~\$26)** — far more than the wallet's spendable SOL!
- *Voiceover:* "No wallet sign-in needed — just paste any Solana address or try a real Mainnet preset. Look at this real wallet: only 0.025 SOL spendable, yet PocketGecko reads exact on-chain lamports and discovers over 220 empty token accounts locking nearly half a SOL in reclaimable rent! Click *See empty accounts* to inspect every single one."

**[0:55 – 1:25] Live Demo #2 — Long-Tail Discovery & Zero-Liquidity Spam Shield**
- *Screen:* Click **toly.sol** (`86xCnP...`). Switch across the **Verified**, **Long-Tail Gems**, **Dust (<\$1)**, and **Spam / Zero-Liq** tabs. Hover over a safety badge showing the DEX liquidity check from CoinGecko Onchain / GeckoTerminal.
- *Voiceover:* "On power wallets like `toly.sol`, we pull live SPL and Token-2022 balances from Solana RPC and batch-enrich them 30 at a time via CoinGecko's Onchain DEX API. Every long-tail token gets real DEX pricing and liquidity — and any zero-liquidity spoofed airdrop under \$250 depth is automatically shielded from inflating your net worth."

**[1:25 – 1:55] Live Demo #3 — Everyday Payment Converter, Token Safety & Live Solana Blink**
- *Screen:* Type `$25` into the **Live USD ↔ SOL / USDC & Gas Meter** showing live CoinGecko SOL conversion and transfer fee in fractions of a cent. Scroll right to the **Live Solana Blink Card Studio**: show the live rendered SVG card, click **Inspect Live Action JSON**, and click **Test Live POST Tx Builder** to show a genuine base64 Solana Memo transaction built live. Scroll down and click a **Trending Live on Solana DEXs** token to show its Grade A/B/C/D safety card.
- *Voiceover:* "Splitting dinner? Type \$25 to see exact SOL, USDC, and live Mainnet gas in cents. Want to share a wallet or token check on X or Discord? Our Solana Actions v2.2 Blink studio renders a live SVG card, exposes `/actions.json`, and builds a real zero-SOL Solana Memo transaction in one click."

**[1:55 – 2:25] Live Demo #4 — Standalone Manifest V3 Chrome Extension**
- *Screen:* Switch to Chrome toolbar, click the pinned **PocketGecko SOL** extension icon. Show the sleek popup fetching live SOL price, transfer fee, net worth, long-tail value, reclaimable rent, and top holdings directly from CoinGecko, GeckoTerminal, and Solana RPC.
- *Voiceover:* "Finally, for everyday convenience, PocketGecko SOL includes a standalone Manifest V3 Chrome Extension that loads unpacked in 10 seconds and works directly against live CoinGecko and Solana APIs right from your browser toolbar."

**[2:25 – 2:30] Close**
- *Screen:* Show terminal passing `npm test` (11/11 live tests green) alongside the PocketGecko SOL web UI.
- *Voiceover:* "100% live data, 11/11 automated tests passing, three everyday consumer surfaces. That's **PocketGecko SOL** — built for the CoinGecko Long Tail Solana Hackathon!"
