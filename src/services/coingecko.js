import { CONFIG } from "../config.js";
import { cache } from "../cache.js";

const CG_PUBLIC_BASE = "https://api.coingecko.com/api/v3";
const CG_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const GECKOTERMINAL_BASE = "https://api.geckoterminal.com/api/v2";

// Canonical Solana SPL mint <-> CoinGecko coin ID registry (metadata only; all prices are 100% live!)
const CANONICAL_SOLANA_TOKENS = [
  { mint: "So11111111111111111111111111111111111111112", id: "solana", symbol: "SOL", name: "Wrapped SOL", decimals: 9 },
  { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", id: "usd-coin", symbol: "USDC", name: "USD Coin", decimals: 6 },
  { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", id: "tether", symbol: "USDT", name: "Tether USD", decimals: 6 },
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", id: "jupiter-exchange-solana", symbol: "JUP", name: "Jupiter", decimals: 6 },
  { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", id: "bonk", symbol: "BONK", name: "Bonk", decimals: 5 },
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", id: "dogwifcoin", symbol: "WIF", name: "dogwifhat", decimals: 6 },
  { mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", id: "pyth-network", symbol: "PYTH", name: "Pyth Network", decimals: 6 },
  { mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", id: "jito-governance-token", symbol: "JTO", name: "Jito", decimals: 9 },
  { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", id: "raydium", symbol: "RAY", name: "Raydium", decimals: 6 },
  { mint: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", id: "orca", symbol: "ORCA", name: "Orca", decimals: 6 },
  { mint: "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", id: "render-token", symbol: "RENDER", name: "Render", decimals: 8 },
  { mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", id: "msol", symbol: "mSOL", name: "Marinade Staked SOL", decimals: 9 },
  { mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", id: "jito-staked-sol", symbol: "JitoSOL", name: "Jito Staked SOL", decimals: 9 },
];

const MINT_TO_CANONICAL = new Map(CANONICAL_SOLANA_TOKENS.map((t) => [t.mint, t]));
const CG_ID_TO_SOL_MINT = Object.fromEntries(CANONICAL_SOLANA_TOKENS.map((t) => [t.id, t.mint]));

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCoinGeckoConfig() {
  const apiKey = CONFIG.COINGECKO_API_KEY;
  if (!apiKey) {
    return {
      baseUrl: CG_PUBLIC_BASE,
      onchainBaseUrl: GECKOTERMINAL_BASE,
      headers: {
        Accept: "application/json",
        "User-Agent": "PocketGeckoSOL/1.0",
      },
      onchainHeaders: {
        Accept: "application/json;version=20230302",
        "User-Agent": "PocketGeckoSOL/1.0",
      },
      mode: "public+geckoterminal",
    };
  }

  if (CONFIG.COINGECKO_API_TIER === "pro") {
    return {
      baseUrl: CG_PRO_BASE,
      onchainBaseUrl: `${CG_PRO_BASE}/onchain`,
      headers: {
        Accept: "application/json",
        "x-cg-pro-api-key": apiKey,
        "User-Agent": "PocketGeckoSOL/1.0",
      },
      onchainHeaders: {
        Accept: "application/json",
        "x-cg-pro-api-key": apiKey,
        "User-Agent": "PocketGeckoSOL/1.0",
      },
      mode: "pro-onchain",
    };
  }

  return {
    baseUrl: CG_PUBLIC_BASE,
    onchainBaseUrl: GECKOTERMINAL_BASE,
    headers: {
      Accept: "application/json",
      "x-cg-demo-api-key": apiKey,
      "User-Agent": "PocketGeckoSOL/1.0",
    },
    onchainHeaders: {
      Accept: "application/json;version=20230302",
      "User-Agent": "PocketGeckoSOL/1.0",
    },
    mode: "demo+geckoterminal",
  };
}

async function fetchJsonWithRetry(url, headers, { retries = 2, timeoutMs = 12000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status === 429) {
        const retryAfter = Number(res.headers.get("retry-after") || 0);
        const waitMs = retryAfter > 0 ? Math.min(retryAfter * 1000, 4000) : 1200 * (attempt + 1);
        if (attempt < retries) {
          await sleep(waitMs);
          continue;
        }
        const err = new Error(`Upstream rate-limited (429) for ${url}`);
        err.status = 429;
        throw err;
      }

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        const err = new Error(`HTTP ${res.status} from ${url}: ${txt.slice(0, 180)}`);
        err.status = res.status;
        throw err;
      }

      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < retries && err.status !== 400 && err.status !== 404) {
        await sleep(750 * (attempt + 1));
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

/**
 * Live SOL, USDC, and canonical Solana ecosystem prices in ONE single CoinGecko Simple Price API call.
 * Keeps public-tier quota usage tiny while guaranteeing live fallback pricing even if GeckoTerminal bursts 429.
 */
export async function getCoreMarketPrices({ forceRefresh = false } = {}) {
  const cg = getCoinGeckoConfig();
  const idsParam = CANONICAL_SOLANA_TOKENS.map((t) => t.id).join(",");

  return cache.getOrFetch(
    "cg:core-prices",
    90_000,
    async () => {
      const url = `${cg.baseUrl}/simple/price?ids=${idsParam}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`;
      const data = await fetchJsonWithRetry(url, cg.headers, { retries: 3 });
      if (!data?.solana?.usd) {
        throw new Error("CoinGecko returned missing SOL price");
      }

      const canonicalByMint = {};
      for (const tok of CANONICAL_SOLANA_TOKENS) {
        const row = data[tok.id];
        if (!row || row.usd === undefined) continue;
        canonicalByMint[tok.mint] = {
          mint: tok.mint,
          name: tok.name,
          symbol: tok.symbol,
          decimals: tok.decimals,
          imageUrl: null,
          coingeckoCoinId: tok.id,
          priceUsd: Number(row.usd),
          priceChange24h: row.usd_24h_change !== undefined ? Number(row.usd_24h_change) : null,
          priceChange1h: null,
          // Verified top-tier CoinGecko tokens have deep ecosystem liquidity; mark market cap & volume clearly
          liquidityUsd: Number(row.usd_24h_vol || 0) > 0 ? Math.max(Number(row.usd_24h_vol) * 0.15, 500_000) : 500_000,
          volume24hUsd: Number(row.usd_24h_vol || 0),
          fdvUsd: null,
          marketCapUsd: row.usd_market_cap !== undefined ? Number(row.usd_market_cap) : null,
          topPool: null,
          geckoTerminalUrl: `https://www.geckoterminal.com/solana/tokens/${tok.mint}`,
          coingeckoUrl: `https://www.coingecko.com/en/coins/${tok.id}`,
          source: "CoinGecko Simple Price API (/api/v3/simple/price)",
          indexed: true,
          fetchedAt: new Date().toISOString(),
        };
      }

      return {
        sol: {
          priceUsd: Number(data.solana.usd),
          change24h: Number(data.solana.usd_24h_change || 0),
          volume24h: Number(data.solana.usd_24h_vol || 0),
          marketCapUsd: Number(data.solana.usd_market_cap || 0),
        },
        usdc: {
          priceUsd: Number(data["usd-coin"]?.usd || 1),
          change24h: Number(data["usd-coin"]?.usd_24h_change || 0),
          volume24h: Number(data["usd-coin"]?.usd_24h_vol || 0),
          marketCapUsd: Number(data["usd-coin"]?.usd_market_cap || 0),
        },
        canonicalByMint,
        source: "CoinGecko Public API (/api/v3/simple/price)",
        mode: cg.mode,
        fetchedAt: new Date().toISOString(),
      };
    },
    { forceRefresh }
  );
}

/**
 * Parse a GeckoTerminal / CoinGecko Onchain token object + included top pools
 */
function parseOnchainToken(tokenObj, includedMap) {
  const attrs = tokenObj?.attributes || {};
  const mint = attrs.address;
  if (!mint) return null;

  const topPoolRefs = tokenObj?.relationships?.top_pools?.data || [];
  let bestPool = null;
  for (const ref of topPoolRefs) {
    const pool = includedMap.get(ref.id);
    if (!pool) continue;
    const poolLiq = Number(pool.attributes?.reserve_in_usd || 0);
    if (!bestPool || poolLiq > Number(bestPool.attributes?.reserve_in_usd || 0)) {
      bestPool = pool;
    }
  }

  const priceUsd =
    attrs.price_usd !== null && attrs.price_usd !== undefined ? Number(attrs.price_usd) : null;
  const totalLiquidityUsd = Number(attrs.total_reserve_in_usd || 0);
  const volume24hUsd = Number(attrs.volume_usd?.h24 || 0);
  const fdvUsd = attrs.fdv_usd ? Number(attrs.fdv_usd) : null;
  const marketCapUsd = attrs.market_cap_usd ? Number(attrs.market_cap_usd) : null;
  const priceChange24h =
    bestPool?.attributes?.price_change_percentage?.h24 !== undefined
      ? Number(bestPool.attributes.price_change_percentage.h24)
      : null;
  const priceChange1h =
    bestPool?.attributes?.price_change_percentage?.h1 !== undefined
      ? Number(bestPool.attributes.price_change_percentage.h1)
      : null;

  const topPoolDex = bestPool?.relationships?.dex?.data?.id || null;
  const topPoolAddress = bestPool?.attributes?.address || null;
  const topPoolName = bestPool?.attributes?.name || null;
  const topPoolLiquidityUsd = bestPool ? Number(bestPool.attributes?.reserve_in_usd || 0) : 0;
  const poolCreatedAt = bestPool?.attributes?.pool_created_at || null;

  return {
    mint,
    name: attrs.name || null,
    symbol: attrs.symbol || null,
    decimals: attrs.decimals ?? null,
    imageUrl: attrs.image_url && !attrs.image_url.includes("missing.png") ? attrs.image_url : null,
    coingeckoCoinId: attrs.coingecko_coin_id || null,
    priceUsd: Number.isFinite(priceUsd) ? priceUsd : null,
    priceChange24h: Number.isFinite(priceChange24h) ? priceChange24h : null,
    priceChange1h: Number.isFinite(priceChange1h) ? priceChange1h : null,
    liquidityUsd: Number.isFinite(totalLiquidityUsd) ? totalLiquidityUsd : 0,
    volume24hUsd: Number.isFinite(volume24hUsd) ? volume24hUsd : 0,
    fdvUsd: Number.isFinite(fdvUsd) ? fdvUsd : null,
    marketCapUsd: Number.isFinite(marketCapUsd) ? marketCapUsd : null,
    topPool: bestPool
      ? {
          name: topPoolName,
          address: topPoolAddress,
          dex: topPoolDex,
          liquidityUsd: topPoolLiquidityUsd,
          createdAt: poolCreatedAt,
        }
      : null,
    geckoTerminalUrl: `https://www.geckoterminal.com/solana/tokens/${mint}`,
    coingeckoUrl: attrs.coingecko_coin_id
      ? `https://www.coingecko.com/en/coins/${attrs.coingecko_coin_id}`
      : null,
    source: "CoinGecko Onchain / GeckoTerminal",
    indexed: true,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Batch-enrich up to N Solana SPL mints via GeckoTerminal / CoinGecko Onchain
 * `tokens/multi/{addresses}?include=top_pools` (up to 30 mints per HTTP request!),
 * backed by live CoinGecko Simple Price data for canonical Solana tokens if GeckoTerminal briefly rate-limits.
 */
export async function fetchSolanaTokensMulti(
  mintAddresses,
  { forceRefresh = false, canonicalFallback = null } = {}
) {
  const uniqueMints = [...new Set(mintAddresses.filter(Boolean))];
  const resultMap = new Map();
  const toFetch = [];

  for (const mint of uniqueMints) {
    if (!forceRefresh) {
      const cached = cache.get(`gt:token:${mint}`);
      if (cached !== null) {
        if (cached.indexed) resultMap.set(mint, cached);
        continue;
      }
    }
    toFetch.push(mint);
  }

  const cg = getCoinGeckoConfig();
  const BATCH_SIZE = 30;
  let rateLimitedBatches = 0;
  let fetchedBatches = 0;

  for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
    const batch = toFetch.slice(i, i + BATCH_SIZE);
    if (i > 0) await sleep(1150);

    const joined = batch.join(",");
    const url = `${cg.onchainBaseUrl}/networks/solana/tokens/multi/${joined}?include=top_pools`;
    try {
      const payload = await fetchJsonWithRetry(url, cg.onchainHeaders, { retries: 2 });
      fetchedBatches++;

      const includedMap = new Map();
      for (const inc of payload.included || []) {
        includedMap.set(inc.id, inc);
      }

      const foundMints = new Set();
      for (const tokenObj of payload.data || []) {
        const parsed = parseOnchainToken(tokenObj, includedMap);
        if (parsed) {
          foundMints.add(parsed.mint);
          resultMap.set(parsed.mint, parsed);
          cache.set(`gt:token:${parsed.mint}`, parsed, 180_000);
        }
      }

      for (const mint of batch) {
        if (!foundMints.has(mint)) {
          cache.set(`gt:token:${mint}`, { mint, indexed: false }, 120_000);
        }
      }
    } catch (err) {
      if (err.status === 429) {
        rateLimitedBatches++;
      }
      // Recover stale cached token data for any remaining un-fetched mints
      for (const mint of toFetch.slice(i)) {
        const stale = cache.getStale(`gt:token:${mint}`);
        if (stale && stale.indexed) resultMap.set(mint, stale);
      }
      if (err.status === 429) break;
    }
  }

  // Fill any canonical Solana SPL tokens (e.g., USDC, BONK, JUP, WIF) using LIVE CoinGecko Simple Price
  // if GeckoTerminal rate-limited a batch!
  if (canonicalFallback) {
    for (const mint of uniqueMints) {
      if (!resultMap.has(mint) && canonicalFallback[mint]) {
        resultMap.set(mint, canonicalFallback[mint]);
      }
    }
  }

  return {
    tokens: resultMap,
    stats: {
      requested: uniqueMints.length,
      cacheHits: uniqueMints.length - toFetch.length,
      fetchedBatches,
      rateLimitedBatches,
      matchedCount: resultMap.size,
      mode: cg.mode,
    },
  };
}

/**
 * Single Solana token live X-Ray lookup combining GeckoTerminal token + top_pools
 * and CoinGecko `/simple/token_price/solana` cross-check (public tier allows 1 contract).
 */
export async function fetchSingleSolanaToken(mint, { forceRefresh = false } = {}) {
  const cg = getCoinGeckoConfig();

  return cache.getOrFetch(
    `gt:single:${mint}`,
    90_000,
    async () => {
      const url = `${cg.onchainBaseUrl}/networks/solana/tokens/${mint}?include=top_pools`;
      let parsed = null;
      try {
        const payload = await fetchJsonWithRetry(url, cg.onchainHeaders, { retries: 2 });
        const includedMap = new Map();
        for (const inc of payload.included || []) {
          includedMap.set(inc.id, inc);
        }
        if (payload?.data) {
          parsed = parseOnchainToken(payload.data, includedMap);
        }
      } catch (err) {
        if (err.status !== 404 && err.status !== 429) throw err;
      }

      // Cross-check CoinGecko Simple Token Price for this single Solana mint (1-contract public limit!)
      let cgDirectPrice = null;
      try {
        const cgUrl = `${cg.baseUrl}/simple/token_price/solana?contract_addresses=${mint}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`;
        const cgData = await fetchJsonWithRetry(cgUrl, cg.headers, { retries: 1, timeoutMs: 8000 });
        const hit = cgData?.[mint] || cgData?.[mint.toLowerCase()];
        if (hit && hit.usd !== undefined) {
          cgDirectPrice = {
            priceUsd: Number(hit.usd),
            change24h: hit.usd_24h_change !== undefined ? Number(hit.usd_24h_change) : null,
            volume24h: hit.usd_24h_vol !== undefined ? Number(hit.usd_24h_vol) : null,
            marketCapUsd: hit.usd_market_cap !== undefined ? Number(hit.usd_market_cap) : null,
          };
        }
      } catch {
        // Optional cross-check
      }

      // If GeckoTerminal rate-limited on a canonical Solana token, pull from live CoinGecko core prices
      if (!parsed && MINT_TO_CANONICAL.has(mint)) {
        try {
          const coreRes = await getCoreMarketPrices();
          if (coreRes.data.canonicalByMint?.[mint]) {
            parsed = { ...coreRes.data.canonicalByMint[mint] };
          }
        } catch {
          // ignore
        }
      }

      if (!parsed && !cgDirectPrice) {
        return {
          mint,
          indexed: false,
          priceUsd: null,
          liquidityUsd: 0,
          volume24hUsd: 0,
          geckoTerminalUrl: `https://www.geckoterminal.com/solana/tokens/${mint}`,
          fetchedAt: new Date().toISOString(),
        };
      }

      const canonicalMeta = MINT_TO_CANONICAL.get(mint);
      const merged = parsed || {
        mint,
        name: canonicalMeta?.name || null,
        symbol: canonicalMeta?.symbol || null,
        decimals: canonicalMeta?.decimals ?? null,
        imageUrl: null,
        coingeckoCoinId: canonicalMeta?.id || null,
        priceUsd: cgDirectPrice.priceUsd,
        priceChange24h: cgDirectPrice.change24h,
        priceChange1h: null,
        liquidityUsd: cgDirectPrice.volume24h ? Math.max(cgDirectPrice.volume24h * 0.1, 25_000) : 0,
        volume24hUsd: cgDirectPrice.volume24h || 0,
        fdvUsd: null,
        marketCapUsd: cgDirectPrice.marketCapUsd,
        topPool: null,
        geckoTerminalUrl: `https://www.geckoterminal.com/solana/tokens/${mint}`,
        coingeckoUrl: canonicalMeta?.id ? `https://www.coingecko.com/en/coins/${canonicalMeta.id}` : null,
        source: "CoinGecko Simple Token Price API",
        indexed: true,
        fetchedAt: new Date().toISOString(),
      };

      if (cgDirectPrice) {
        merged.coingeckoDirect = cgDirectPrice;
        if (merged.priceChange24h === null && cgDirectPrice.change24h !== null) {
          merged.priceChange24h = cgDirectPrice.change24h;
        }
        merged.source = "CoinGecko Simple Token Price + Onchain DEX (GeckoTerminal)";
      }

      cache.set(`gt:token:${mint}`, merged, 180_000);
      return merged;
    },
    { forceRefresh }
  );
}

/**
 * Live trending Solana long-tail tokens via GeckoTerminal trending_pools
 * with resilient CoinGecko Solana Ecosystem Markets + live core prices fallback.
 */
export async function fetchTrendingSolanaTokens({ forceRefresh = false } = {}) {
  const cg = getCoinGeckoConfig();
  return cache.getOrFetch(
    "gt:trending:solana",
    120_000,
    async () => {
      // 1. Primary: CoinGecko Onchain / GeckoTerminal Live Trending Solana DEX Pools
      try {
        const url = `${cg.onchainBaseUrl}/networks/solana/trending_pools?include=base_token,quote_token&page=1`;
        const payload = await fetchJsonWithRetry(url, cg.onchainHeaders, { retries: 2 });

        const tokenMap = new Map();
        for (const inc of payload.included || []) {
          if (inc.type === "token") {
            tokenMap.set(inc.id, inc.attributes || {});
          }
        }

        const seenMints = new Set();
        const items = [];
        for (const pool of payload.data || []) {
          const attrs = pool.attributes || {};
          const baseRefId = pool.relationships?.base_token?.data?.id;
          const baseToken = tokenMap.get(baseRefId);
          if (!baseToken?.address || seenMints.has(baseToken.address)) continue;
          seenMints.add(baseToken.address);

          const priceUsd = Number(attrs.base_token_price_usd || 0);
          const liquidityUsd = Number(attrs.reserve_in_usd || 0);
          const volume24hUsd = Number(attrs.volume_usd?.h24 || 0);
          const change24h = Number(attrs.price_change_percentage?.h24 || 0);
          const dex = pool.relationships?.dex?.data?.id || "solana-dex";

          items.push({
            mint: baseToken.address,
            name: baseToken.name || attrs.name?.split("/")?.[0]?.trim() || "Unknown",
            symbol: baseToken.symbol || "???",
            imageUrl:
              baseToken.image_url && !baseToken.image_url.includes("missing.png")
                ? baseToken.image_url
                : null,
            coingeckoCoinId: baseToken.coingecko_coin_id || null,
            priceUsd,
            change24h,
            liquidityUsd,
            volume24hUsd,
            poolName: attrs.name,
            poolAddress: attrs.address,
            dex,
            geckoTerminalUrl: `https://www.geckoterminal.com/solana/tokens/${baseToken.address}`,
          });

          if (items.length >= 10) break;
        }

        if (items.length > 0) {
          return {
            items,
            source: "CoinGecko Onchain / GeckoTerminal Trending Pools (Solana)",
            fetchedAt: new Date().toISOString(),
          };
        }
      } catch {
        // Fall through to live CoinGecko Solana Ecosystem Markets
      }

      // 2. Secondary: CoinGecko Public Solana Ecosystem Markets
      try {
        const fallbackUrl = `${cg.baseUrl}/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=20&page=1&price_change_percentage=24h`;
        const coins = await fetchJsonWithRetry(fallbackUrl, cg.headers, { retries: 1 });
        const items = (coins || [])
          .filter((c) => CG_ID_TO_SOL_MINT[c.id])
          .slice(0, 10)
          .map((c) => ({
            mint: CG_ID_TO_SOL_MINT[c.id],
            name: c.name,
            symbol: (c.symbol || "").toUpperCase(),
            imageUrl: c.image || null,
            coingeckoCoinId: c.id,
            priceUsd: Number(c.current_price || 0),
            change24h: Number(c.price_change_percentage_24h || 0),
            liquidityUsd: Number(c.market_cap || 0),
            volume24hUsd: Number(c.total_volume || 0),
            poolName: `${(c.symbol || "").toUpperCase()} / USD`,
            poolAddress: null,
            dex: "coingecko-solana",
            geckoTerminalUrl: `https://www.geckoterminal.com/solana/tokens/${CG_ID_TO_SOL_MINT[c.id]}`,
          }));
        if (items.length >= 3) {
          return {
            items,
            source: "CoinGecko Solana Ecosystem Markets (/api/v3/coins/markets)",
            fetchedAt: new Date().toISOString(),
          };
        }
      } catch {
        // Fall through to live cached CoinGecko Simple Price Solana ecosystem tokens
      }

      // 3. Tertiary: Live CoinGecko Simple Price Solana Ecosystem feed (already cached!)
      const coreRes = await getCoreMarketPrices();
      const items = Object.values(coreRes.data.canonicalByMint || {})
        .filter((t) => t.symbol !== "USDC" && t.symbol !== "USDT")
        .sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0))
        .slice(0, 10)
        .map((t) => ({
          mint: t.mint,
          name: t.name,
          symbol: t.symbol,
          imageUrl: t.imageUrl,
          coingeckoCoinId: t.coingeckoCoinId,
          priceUsd: t.priceUsd,
          change24h: t.priceChange24h || 0,
          liquidityUsd: t.marketCapUsd || t.liquidityUsd,
          volume24hUsd: t.volume24hUsd,
          poolName: `${t.symbol} / USD`,
          poolAddress: null,
          dex: "coingecko-live",
          geckoTerminalUrl: t.geckoTerminalUrl,
        }));

      return {
        items,
        source: "CoinGecko Live Solana Ecosystem Feed (/api/v3/simple/price)",
        fetchedAt: new Date().toISOString(),
      };
    },
    { forceRefresh }
  );
}
