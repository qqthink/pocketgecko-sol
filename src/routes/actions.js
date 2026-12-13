import { Router } from "express";
import { CONFIG, DEMO_PRESETS, SOLANA_MAINNET_CAIP2 } from "../config.js";
import { buildBlinkMemoTransaction, validateSolanaAddress } from "../services/solana.js";
import { runTokenXRay, runWalletXRay } from "../services/xray.js";

const DEFAULT_TOKEN_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // BONK

export const ACTIONS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.2",
  "X-Blockchain-Ids": SOLANA_MAINNET_CAIP2,
};

function applyActionsHeaders(res) {
  for (const [k, v] of Object.entries(ACTIONS_HEADERS)) {
    res.setHeader(k, v);
  }
}

function getBaseUrl(req) {
  if (CONFIG.PUBLIC_BASE_URL) return CONFIG.PUBLIC_BASE_URL;
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers["x-forwarded-host"] || req.get("host") || `localhost:${CONFIG.PORT}`;
  return `${proto}://${host}`;
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatUsdCompact(n) {
  if (!Number.isFinite(n)) return "$0.00";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `$${Math.round(n).toLocaleString("en-US")}`;
  if (n >= 1) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (n >= 0.01) return `$${n.toFixed(4)}`;
  if (n > 0) return `$${n.toPrecision(3)}`;
  return "$0.00";
}

function formatPct(p) {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  const sign = p >= 0 ? "+" : "";
  return `${sign}${p.toFixed(2)}%`;
}

export function createActionsRouter() {
  const router = Router();

  // Official Solana Actions rules manifest
  router.options("/actions.json", (_req, res) => {
    applyActionsHeaders(res);
    res.status(204).end();
  });

  router.get("/actions.json", (_req, res) => {
    applyActionsHeaders(res);
    res.json({
      rules: [
        {
          pathPattern: "/api/actions/**",
          apiPath: "/api/actions/**",
        },
        {
          pathPattern: "/wallet/*",
          apiPath: "/api/actions/wallet-check?address=*",
        },
        {
          pathPattern: "/token/*",
          apiPath: "/api/actions/token-check?mint=*",
        },
      ],
    });
  });

  // Apply Solana Actions CORS + spec headers to all /api/actions/* routes
  router.use("/api/actions", (req, res, next) => {
    applyActionsHeaders(res);
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  });

  /**
   * GET /api/actions/wallet-check?address=<pubkey>
   * Official Solana Action GET metadata endpoint for a live Wallet X-Ray Blink Card.
   */
  router.get("/api/actions/wallet-check", async (req, res) => {
    try {
      const requested = String(req.query.address || DEMO_PRESETS[0].address).trim();
      const validAddr = validateSolanaAddress(requested);
      if (!validAddr) {
        return res.status(400).json({ message: "Invalid Solana wallet address." });
      }

      const xray = await runWalletXRay(validAddr, { limit: 60 });
      const baseUrl = getBaseUrl(req);
      const netWorthStr = formatUsdCompact(xray.summary.totalNetWorthUsd);
      const changeStr = formatPct(xray.summary.portfolioChange24hPct);
      const rentSol = xray.reclaimableRent.totalSol.toFixed(4);
      const rentUsd = formatUsdCompact(xray.reclaimableRent.totalUsd);
      const longTailStr = formatUsdCompact(xray.summary.hiddenLongTailValueUsd);

      const description = [
        `Live Solana Wallet X-Ray powered by CoinGecko + GeckoTerminal DEX data.`,
        `• Real Net Worth: ${netWorthStr} (${changeStr} 24h) | SOL: ${xray.summary.solBalance.toFixed(3)} SOL`,
        `• Long-Tail Uncovered: ${xray.summary.hiddenLongTailCount} token(s) (${longTailStr})`,
        `• Spam/Zero-Liq Filtered: ${xray.counts.spam_illiquid} | Empty Rent Accounts: ${xray.reclaimableRent.emptyAccountCount} (${rentSol} SOL / ${rentUsd} reclaimable)`,
      ].join("\n");

      return res.json({
        type: "action",
        icon: `${baseUrl}/api/actions/card.svg?address=${encodeURIComponent(validAddr)}`,
        title: `PocketGecko SOL · ${xray.shortAddress} (${netWorthStr})`,
        description,
        label: "Stamp Live X-Ray Memo",
        links: {
          actions: [
            {
              type: "transaction",
              label: `Stamp X-Ray Proof (${netWorthStr})`,
              href: `${baseUrl}/api/actions/wallet-check?address=${encodeURIComponent(validAddr)}`,
            },
            {
              type: "transaction",
              label: "Stamp My Own Wallet X-Ray",
              href: `${baseUrl}/api/actions/wallet-check?self=1`,
            },
            {
              type: "transaction",
              label: "Check & Stamp Any Wallet",
              href: `${baseUrl}/api/actions/wallet-check?address={target}`,
              parameters: [
                {
                  name: "target",
                  label: "Paste any Solana wallet address",
                  required: true,
                },
              ],
            },
          ],
        },
      });
    } catch (err) {
      return res.status(502).json({
        message: `Unable to build PocketGecko wallet Blink: ${err.message}`,
      });
    }
  });

  /**
   * POST /api/actions/wallet-check?address=<pubkey>
   * Official Solana Action POST handler returning a valid base64 unsigned Solana Memo transaction.
   */
  router.post("/api/actions/wallet-check", async (req, res) => {
    try {
      const account = validateSolanaAddress(req.body?.account);
      if (!account) {
        return res.status(400).json({
          message: "Missing or invalid 'account' public key in request body.",
        });
      }

      const useSelf = req.query.self === "1" || req.query.self === "true";
      const targetAddress = useSelf
        ? account
        : validateSolanaAddress(String(req.query.address || account));

      if (!targetAddress) {
        return res.status(400).json({ message: "Invalid target Solana wallet address." });
      }

      const xray = await runWalletXRay(targetAddress, { limit: 60 });
      const netWorthStr = formatUsdCompact(xray.summary.totalNetWorthUsd);
      const rentSol = xray.reclaimableRent.totalSol.toFixed(4);
      const memoText = `PocketGecko SOL X-Ray | Wallet:${xray.shortAddress} | NetWorth:${netWorthStr} | LongTail:${xray.summary.hiddenLongTailCount} | ReclaimableRent:${rentSol} SOL | SpamFiltered:${xray.counts.spam_illiquid} | Live via CoinGecko`;

      const built = await buildBlinkMemoTransaction(account, memoText);

      return res.json({
        type: "transaction",
        transaction: built.transaction,
        message: `Verified live via CoinGecko: ${xray.shortAddress} is worth ${netWorthStr} with ${rentSol} SOL in reclaimable rent.`,
      });
    } catch (err) {
      return res.status(502).json({
        message: `Unable to construct Solana Blink transaction: ${err.message}`,
      });
    }
  });

  /**
   * GET /api/actions/token-check?mint=<mint>
   * Official Solana Action GET metadata endpoint for any long-tail SPL token safety & price Blink.
   */
  router.get("/api/actions/token-check", async (req, res) => {
    try {
      const requestedMint = String(req.query.mint || DEFAULT_TOKEN_MINT).trim();
      const validMint = validateSolanaAddress(requestedMint);
      if (!validMint) {
        return res.status(400).json({ message: "Invalid Solana token mint address." });
      }

      const xray = await runTokenXRay(validMint);
      const baseUrl = getBaseUrl(req);
      const symbol = xray.token.symbol || `${validMint.slice(0, 4)}…${validMint.slice(-3)}`;
      const priceStr = xray.token.priceUsd ? formatUsdCompact(xray.token.priceUsd) : "Unpriced";
      const changeStr = formatPct(xray.token.priceChange24h);
      const liqStr = formatUsdCompact(xray.token.liquidityUsd);
      const volStr = formatUsdCompact(xray.token.volume24hUsd);

      const description = [
        `Live Solana Token Safety & Price Card via CoinGecko Onchain DEX API.`,
        `• Price: ${priceStr} (${changeStr} 24h) | Safety Grade: ${xray.safety.grade} (${xray.safety.label})`,
        `• DEX Liquidity: ${liqStr} | 24h Volume: ${volStr}`,
        `• Consumer Note: ${xray.safety.note}`,
      ].join("\n");

      return res.json({
        type: "action",
        icon: `${baseUrl}/api/actions/card.svg?mint=${encodeURIComponent(validMint)}`,
        title: `PocketGecko Token · ${symbol} (${priceStr}) · Grade ${xray.safety.grade}`,
        description,
        label: `Stamp ${symbol} Price Proof`,
        links: {
          actions: [
            {
              type: "transaction",
              label: `Stamp Live ${symbol} Quote (${priceStr})`,
              href: `${baseUrl}/api/actions/token-check?mint=${encodeURIComponent(validMint)}`,
            },
            {
              type: "transaction",
              label: "Check Any Token Mint",
              href: `${baseUrl}/api/actions/token-check?mint={mint}`,
              parameters: [
                {
                  name: "mint",
                  label: "Paste Solana SPL token mint address",
                  required: true,
                },
              ],
            },
          ],
        },
      });
    } catch (err) {
      return res.status(502).json({
        message: `Unable to build token Blink: ${err.message}`,
      });
    }
  });

  /**
   * POST /api/actions/token-check?mint=<mint>
   */
  router.post("/api/actions/token-check", async (req, res) => {
    try {
      const account = validateSolanaAddress(req.body?.account);
      if (!account) {
        return res.status(400).json({
          message: "Missing or invalid 'account' public key in request body.",
        });
      }

      const validMint = validateSolanaAddress(String(req.query.mint || DEFAULT_TOKEN_MINT).trim());
      if (!validMint) {
        return res.status(400).json({ message: "Invalid Solana token mint address." });
      }

      const xray = await runTokenXRay(validMint);
      const symbol = xray.token.symbol || `${validMint.slice(0, 4)}…`;
      const priceStr = xray.token.priceUsd ? formatUsdCompact(xray.token.priceUsd) : "Unpriced";
      const liqStr = formatUsdCompact(xray.token.liquidityUsd);
      const memoText = `PocketGecko Token Check | ${symbol} (${validMint.slice(0, 8)}...) | Price:${priceStr} | Liq:${liqStr} | Grade:${xray.safety.grade} | Live via CoinGecko`;

      const built = await buildBlinkMemoTransaction(account, memoText);

      return res.json({
        type: "transaction",
        transaction: built.transaction,
        message: `${symbol} live quote: ${priceStr} · Liquidity ${liqStr} · Safety Grade ${xray.safety.grade}.`,
      });
    } catch (err) {
      return res.status(502).json({
        message: `Unable to construct token Blink transaction: ${err.message}`,
      });
    }
  });

  /**
   * GET /api/actions/card.svg?address=... | ?mint=...
   * Dynamic live SVG Blink card image (800x800) rendered from live CoinGecko + Solana RPC data.
   */
  router.get("/api/actions/card.svg", async (req, res) => {
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=45");

    try {
      if (req.query.mint) {
        const validMint = validateSolanaAddress(String(req.query.mint));
        if (!validMint) throw new Error("Invalid mint");
        const xray = await runTokenXRay(validMint);
        const symbol = escapeXml(xray.token.symbol || `${validMint.slice(0, 5)}…`);
        const name = escapeXml((xray.token.name || "Solana SPL Token").slice(0, 28));
        const priceStr = escapeXml(xray.token.priceUsd ? formatUsdCompact(xray.token.priceUsd) : "Unpriced");
        const chg = xray.token.priceChange24h;
        const chgStr = escapeXml(formatPct(chg));
        const chgColor = chg !== null && chg < 0 ? "#E11D48" : "#059669";
        const chgBg = chg !== null && chg < 0 ? "#FFE4E6" : "#D1FAE5";
        const liqStr = escapeXml(formatUsdCompact(xray.token.liquidityUsd));
        const volStr = escapeXml(formatUsdCompact(xray.token.volume24hUsd));
        const grade = escapeXml(xray.safety.grade);
        const gradeLabel = escapeXml(xray.safety.label);

        return res.send(buildTokenCardSvg({ symbol, name, priceStr, chgStr, chgColor, chgBg, liqStr, volStr, grade, gradeLabel, mintShort: escapeXml(`${validMint.slice(0, 6)}…${validMint.slice(-6)}`) }));
      }

      const validAddr = validateSolanaAddress(String(req.query.address || DEMO_PRESETS[0].address));
      if (!validAddr) throw new Error("Invalid address");
      const xray = await runWalletXRay(validAddr, { limit: 60 });

      const netWorthStr = escapeXml(formatUsdCompact(xray.summary.totalNetWorthUsd));
      const chg = xray.summary.portfolioChange24hPct;
      const chgStr = escapeXml(`${formatPct(chg)} 24h`);
      const chgColor = chg < 0 ? "#E11D48" : "#059669";
      const chgBg = chg < 0 ? "#FFE4E6" : "#D1FAE5";
      const solStr = escapeXml(`${xray.summary.solBalance.toFixed(3)} SOL`);
      const longTailStr = escapeXml(`${xray.summary.hiddenLongTailCount} (${formatUsdCompact(xray.summary.hiddenLongTailValueUsd)})`);
      const rentStr = escapeXml(`${xray.reclaimableRent.totalSol.toFixed(4)} SOL (${xray.reclaimableRent.emptyAccountCount} accts)`);
      const spamStr = escapeXml(`${xray.counts.spam_illiquid} filtered`);

      return res.send(
        buildWalletCardSvg({
          shortAddr: escapeXml(xray.shortAddress),
          netWorthStr,
          chgStr,
          chgColor,
          chgBg,
          solStr,
          longTailStr,
          rentStr,
          spamStr,
          healthScore: xray.summary.healthScore,
        })
      );
    } catch {
      return res.send(
        buildWalletCardSvg({
          shortAddr: "PocketGecko",
          netWorthStr: "Live X-Ray",
          chgStr: "Solana Mainnet",
          chgColor: "#059669",
          chgBg: "#D1FAE5",
          solStr: "Real-Time RPC",
          longTailStr: "GeckoTerminal DEX",
          rentStr: "Rent Estimator",
          spamStr: "Auto-Filtered",
          healthScore: 100,
        })
      );
    }
  });

  return router;
}

function buildWalletCardSvg({ shortAddr, netWorthStr, chgStr, chgColor, chgBg, solStr, longTailStr, rentStr, spamStr, healthScore }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F0FDF4"/>
      <stop offset="55%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#F5F3FF"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#7C3AED"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" rx="48" fill="url(#bg)"/>
  <rect x="28" y="28" width="744" height="744" rx="36" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
  <rect x="28" y="28" width="744" height="12" rx="6" fill="url(#accent)"/>

  <circle cx="94" cy="108" r="28" fill="#10B981"/>
  <text x="94" y="118" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" text-anchor="middle" fill="#FFFFFF">PG</text>
  <text x="138" y="102" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#0F172A">PocketGecko SOL</text>
  <text x="138" y="130" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#64748B">Live Solana Wallet X-Ray Blink</text>

  <rect x="548" y="84" width="184" height="44" rx="22" fill="#F1F5F9"/>
  <text x="640" y="113" font-family="monospace" font-size="20" font-weight="700" text-anchor="middle" fill="#334155">${shortAddr}</text>

  <text x="68" y="220" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" fill="#64748B" letter-spacing="1.2">LIVE REAL NET WORTH</text>
  <text x="68" y="308" font-family="system-ui, -apple-system, sans-serif" font-size="84" font-weight="800" fill="#0F172A">${netWorthStr}</text>

  <rect x="68" y="332" width="190" height="42" rx="21" fill="${chgBg}"/>
  <text x="163" y="360" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" text-anchor="middle" fill="${chgColor}">${chgStr}</text>

  <rect x="278" y="332" width="220" height="42" rx="21" fill="#EDE9FE"/>
  <text x="388" y="360" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" text-anchor="middle" fill="#6D28D9">Hygiene ${healthScore}/100</text>

  <rect x="68" y="416" width="320" height="122" rx="24" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1.5"/>
  <text x="94" y="458" font-family="system-ui, -apple-system, sans-serif" font-size="17" font-weight="700" fill="#64748B">NATIVE SOL BALANCE</text>
  <text x="94" y="508" font-family="system-ui, -apple-system, sans-serif" font-size="30" font-weight="800" fill="#0F172A">${solStr}</text>

  <rect x="412" y="416" width="320" height="122" rx="24" fill="#F5F3FF" stroke="#DDD6FE" stroke-width="1.5"/>
  <text x="438" y="458" font-family="system-ui, -apple-system, sans-serif" font-size="17" font-weight="700" fill="#6D28D9">LONG-TAIL UNCOVERED</text>
  <text x="438" y="508" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#4C1D95">${longTailStr}</text>

  <rect x="68" y="558" width="320" height="122" rx="24" fill="#ECFDF5" stroke="#A7F3D0" stroke-width="1.5"/>
  <text x="94" y="600" font-family="system-ui, -apple-system, sans-serif" font-size="17" font-weight="700" fill="#047857">RECLAIMABLE SOL RENT</text>
  <text x="94" y="650" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="800" fill="#065F46">${rentStr}</text>

  <rect x="412" y="558" width="320" height="122" rx="24" fill="#FFF1F2" stroke="#FECDD3" stroke-width="1.5"/>
  <text x="438" y="600" font-family="system-ui, -apple-system, sans-serif" font-size="17" font-weight="700" fill="#BE123C">ZERO-LIQ / SPAM FILTER</text>
  <text x="438" y="650" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#9F1239">${spamStr}</text>

  <text x="68" y="732" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#64748B">Powered by Live CoinGecko API + GeckoTerminal DEX + Solana Mainnet RPC</text>
</svg>`;
}

function buildTokenCardSvg({ symbol, name, priceStr, chgStr, chgColor, chgBg, liqStr, volStr, grade, gradeLabel, mintShort }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ECFDF5"/>
      <stop offset="100%" stop-color="#EFF6FF"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" rx="48" fill="url(#bg)"/>
  <rect x="28" y="28" width="744" height="744" rx="36" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
  <text x="68" y="106" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="800" fill="#059669">PocketGecko Token X-Ray</text>
  <text x="732" y="106" font-family="monospace" font-size="19" font-weight="700" text-anchor="end" fill="#64748B">${mintShort}</text>

  <text x="68" y="210" font-family="system-ui, -apple-system, sans-serif" font-size="68" font-weight="800" fill="#0F172A">${symbol}</text>
  <text x="68" y="254" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="600" fill="#64748B">${name}</text>

  <text x="68" y="370" font-family="system-ui, -apple-system, sans-serif" font-size="82" font-weight="800" fill="#0F172A">${priceStr}</text>
  <rect x="68" y="396" width="180" height="44" rx="22" fill="${chgBg}"/>
  <text x="158" y="425" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="700" text-anchor="middle" fill="${chgColor}">${chgStr} 24h</text>

  <rect x="68" y="486" width="664" height="106" rx="24" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1.5"/>
  <text x="98" y="530" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700" fill="#64748B">CONSUMER SAFETY GRADE</text>
  <text x="98" y="568" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#0F172A">Grade ${grade} · ${gradeLabel}</text>

  <rect x="68" y="612" width="320" height="96" rx="20" fill="#ECFDF5"/>
  <text x="94" y="650" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="#047857">SOLANA DEX LIQUIDITY</text>
  <text x="94" y="688" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#065F46">${liqStr}</text>

  <rect x="412" y="612" width="320" height="96" rx="20" fill="#F5F3FF"/>
  <text x="438" y="650" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="#6D28D9">24H DEX VOLUME</text>
  <text x="438" y="688" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#4C1D95">${volStr}</text>
</svg>`;
}
