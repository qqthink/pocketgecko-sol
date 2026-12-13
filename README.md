# PocketGecko SOL 🦎

**Everyday Solana Wallet Companion · Hidden Long-Tail Value X-Ray · SOL Rent Reclaimer · Standalone Chrome Extension · Live Solana Blinks**

Built for **Long Tail: A CoinGecko API Hackathon on Solana** — **Track #2: Consumer Apps** (*"Wallet companions, payment flows, mobile apps, browser extensions, or Blinks that integrate CoinGecko data for everyday utility"*).

---

## Why PocketGecko SOL?

Everyday Solana users face four real frustrations every single day:
1. **"Why does my wallet show `$0` for half my SPL tokens?"** — Major wallets often leave long-tail memecoins, community tokens, and new DEX launches unpriced. PocketGecko SOL queries Solana Mainnet RPC directly for every SPL + Token-2022 account and enriches them live through **CoinGecko Public API + CoinGecko Onchain DEX (GeckoTerminal) API**.
2. **"Which random tokens in my wallet are worth money vs. zero-liquidity spam airdrops?"** — PocketGecko SOL's **Consumer Safety & Dust Shield** automatically classifies every token into **Verified**, **Long-Tail Gem**, **Thin Liquidity**, **Dust (<\$1)**, or **Zero-Liquidity / Spam**, and **excludes spoofed zero-liquidity valuations (<\$250 DEX depth) from your real net worth** so consumers never get fooled by fake "\$50,000 airdrop" scams.
3. **"How much SOL is stuck in my empty token accounts?"** — Whenever you sell 100% of an SPL token, an empty Associated Token Account (~0.002039 SOL rent) stays locked on-chain. PocketGecko SOL sums the exact on-chain lamports locked inside every zero-balance account and converts them live into USD via CoinGecko.
4. **"How much does a Solana payment or swap cost in real dollars right now — and how do I share a live proof?"** — PocketGecko SOL pairs live Solana `getRecentPrioritizationFees` with CoinGecko SOL/USDC rates for an everyday USD payment/gas converter, plus a **spec-compliant Solana Actions v2.2 / Blinks** endpoint (`/actions.json` & `/api/actions/wallet-check`) that renders live SVG wallet/token cards and constructs real zero-SOL Solana Mainnet Memo transactions.

**100% Live Data — Zero Mock Numbers, Zero Database, Zero Sign-In Required.**

---

## Architecture

```mermaid
flowchart LR
    subgraph Consumers["Three Consumer Surfaces"]
        Web["Consumer Web App<br/>(public/index.html, app.js)"]
        Ext["Standalone Chrome Extension<br/>(extension/ Manifest V3)"]
        Blinks["Solana Blinks Clients<br/>(X, Discord, dial.to)"]
    end

    subgraph Backend["PocketGecko SOL Server (Node.js + Express)"]
        API["REST API<br/>/api/wallet/:addr<br/>/api/token/:mint<br/>/api/market · /api/trending"]
        Act["Solana Actions v2.2<br/>/actions.json<br/>/api/actions/wallet-check<br/>/api/actions/token-check<br/>/api/actions/card.svg"]
        XRay["X-Ray & Safety Engine<br/>Dust/Spam Classifier<br/>Rent Estimator · SmartCache"]
    end

    subgraph LiveAPIs["100% Live Data Sources"]
        CG["CoinGecko Public/Demo/Pro API<br/>/api/v3/simple/price<br/>/api/v3/simple/token_price/solana"]
        GT["CoinGecko Onchain / GeckoTerminal<br/>/networks/solana/tokens/multi<br/>/networks/solana/trending_pools"]
        RPC["Solana Mainnet RPC<br/>getBalance · getTokenAccountsByOwner<br/>getRecentPrioritizationFees<br/>getLatestBlockhash"]
    end

    Web --> API
    Web --> Act
    Blinks --> Act
    API --> XRay
    Act --> XRay
    XRay --> CG
    XRay --> GT
    XRay --> RPC
    Ext -. "Direct standalone live calls" .-> CG
    Ext -. "Direct standalone live calls" .-> GT
    Ext -. "Direct standalone live calls" .-> RPC
```

---

## Exact CoinGecko & Solana RPC Integration

| Capability | Live Endpoint Used | Consumer Feature Powered |
| --- | --- | --- |
| Live SOL & USDC Reference Prices | `GET https://api.coingecko.com/api/v3/simple/price?ids=solana,usd-coin&vs_currencies=usd&include_24hr_change=true` | Live Net Worth USD, 24h change, Everyday Payment Converter, Gas Fee in USD, Rent Reclaim USD |
| Long-Tail SPL Token Batch Pricing & Liquidity | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/multi/{up_to_30_mints}?include=top_pools` *(or `pro-api.coingecko.com/api/v3/onchain/...` when `COINGECKO_API_KEY` + `COINGECKO_API_TIER=pro`)* | Uncovers hidden long-tail SPL token prices, 24h changes, DEX liquidity, 24h volume, and spoof-protection |
| Single-Token Consumer Safety Cross-Check | `GET /api/v3/simple/token_price/solana` + `GET /api/v2/networks/solana/tokens/{mint}?include=top_pools` | Instant Token Safety Grade (`A`/`B`/`C`/`D`) & Token Blink |
| Trending Solana Long-Tail Discovery | `GET https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token,quote_token` | Live trending long-tail Solana tokens clickable for 1-tap safety checks |
| On-Chain Wallet State & Exact Rent | Solana Mainnet RPC `getBalance` + `getTokenAccountsByOwner` (`Tokenkeg...` & `TokenzQd...` Token-2022) | Live SOL + SPL holdings, NFT separation, exact locked lamports in 0-balance accounts |
| Live Network Fees & Blink Transactions | Solana Mainnet RPC `getRecentPrioritizationFees` + `getLatestBlockhash` | Everyday Transfer/Swap cost in cents + real unsigned Solana Memo transaction in Blinks POST |

> **Optional API Key:** PocketGecko SOL works immediately with **zero configuration**. Set `COINGECKO_API_KEY` (and optionally `COINGECKO_API_TIER=demo` or `pro`) in `.env` for higher rate limits and direct CoinGecko Pro Onchain routing.

---

## 1-Command Local Run

**Prerequisites:** Node.js 20+

```bash
npm install && npm start
```

Open **[http://localhost:3040](http://localhost:3040)** in your browser!

Try any of the 4 built-in **1-click real Solana Mainnet presets** immediately:
- **Everyday Starter** (`vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg`) — Compact real wallet with USDC, long-tail tokens, and 1 empty rent account.
- **Rent Goldmine** (`CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQq`) — Real wallet with **220+ empty token accounts** locking ~0.45 SOL in reclaimable rent!
- **toly.sol** (`86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY`) — Solana co-founder public wallet with hundreds of long-tail tokens, dust, and empty accounts.
- **Active DeFi** (`2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S`) — Active Solana DeFi + long-tail + NFT wallet.

---

## Load the Chrome Extension in 10 Seconds (Standalone Manifest V3)

The `extension/` folder works **100% standalone** directly against live CoinGecko, GeckoTerminal, and Solana Mainnet RPC — even if the local Node server is stopped!

1. Open `chrome://extensions` in Chrome, Brave, or Arc.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and choose the `extension/` directory in this repo.
4. Click the **PocketGecko SOL** icon in your toolbar, pick a preset or paste any Solana wallet address, and get instant live net worth, hidden long-tail value, spam shield count, and reclaimable SOL rent!

---

## Verify Solana Actions / Blinks Endpoints

PocketGecko SOL ships full Solana Actions v2.2 compliance with required CORS & CAIP-2 headers (`X-Action-Version: 2.2`, `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`):

- **Actions Rules Map:** `GET http://localhost:3040/actions.json`
- **Live Wallet Blink Card JSON:** `GET http://localhost:3040/api/actions/wallet-check?address=vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg`
- **Live Wallet Blink Transaction Builder:** `POST http://localhost:3040/api/actions/wallet-check?address=vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg` with JSON body `{"account": "<solana_pubkey>"}`
- **Live Token Safety Blink JSON:** `GET http://localhost:3040/api/actions/token-check?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
- **Live Dynamic SVG Blink Card:** `GET http://localhost:3040/api/actions/card.svg?address=vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg`

---

## Automated Live Verification Suite

```bash
npm test
```

Runs 11 automated end-to-end tests verifying live CoinGecko prices, live Solana RPC wallet scanning, GeckoTerminal multi-token enrichment, exact SOL rent reclaim detection, BONK consumer safety grading, live trending Solana DEX tokens, Solana Actions `/actions.json`, live Blink GET/SVG/POST Memo transaction deserialization via `@solana/web3.js`, and Manifest V3 Chrome Extension integrity.
