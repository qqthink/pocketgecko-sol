import { CONFIG, PRIORITY_ECOSYSTEM_MINTS, SOL_MINT } from "../config.js";
import {
  fetchSingleSolanaToken,
  fetchSolanaTokensMulti,
  getCoreMarketPrices,
} from "./coingecko.js";
import { getLiveSolanaFees, getWalletOnChainState } from "./solana.js";

/**
 * Classify an enriched SPL holding for everyday consumer clarity & scam protection.
 * Protects consumers from zero-liquidity spoofed airdrop tokens by excluding
 * unbacked paper valuations (<$250 DEX liquidity) from real net worth!
 */
export function classifyTokenHolding(holding, market) {
  const uiAmount = holding.uiAmount;
  const liquidityUsd = market?.liquidityUsd || 0;
  const volume24hUsd = market?.volume24hUsd || 0;
  const rawPriceUsd = market?.priceUsd ?? null;
  const hasCoinGeckoId = Boolean(market?.coingeckoCoinId);
  const isVerifiedLiquid = hasCoinGeckoId && liquidityUsd >= 25_000;

  // Spoof-protection: require at least $250 in real DEX liquidity (or verified CG coin ID)
  // before counting a token's price toward real spendable USD net worth.
  const hasTrustworthyMarket =
    rawPriceUsd !== null &&
    rawPriceUsd > 0 &&
    (hasCoinGeckoId || liquidityUsd >= 250);

  const rawValueUsd = rawPriceUsd !== null ? uiAmount * rawPriceUsd : 0;
  const countedValueUsd = hasTrustworthyMarket ? rawValueUsd : 0;

  let category = "spam_illiquid";
  let badge = "Zero-Liq / Spam";
  let safetyTone = "danger";
  let reason = "No verified DEX liquidity found on Solana — excluded from real net worth.";

  if (!market || !market.indexed || rawPriceUsd === null || rawPriceUsd <= 0) {
    category = "spam_illiquid";
    badge = "Unpriced / Spam";
    safetyTone = "danger";
    reason = "Unlisted on CoinGecko and zero active Solana DEX pools found.";
  } else if (!hasTrustworthyMarket || liquidityUsd < 500) {
    category = "spam_illiquid";
    badge = "Illiquid / Caution";
    safetyTone = "danger";
    reason =
      rawValueUsd >= 1
        ? `Thin/zero DEX liquidity ($${liquidityUsd.toFixed(0)}) — excluded from net worth to prevent spoofed airdrop valuation.`
        : `Less than $500 in DEX liquidity ($${liquidityUsd.toFixed(0)}).`;
  } else if (countedValueUsd < 1.0) {
    category = "dust";
    badge = "Dust (<$1)";
    safetyTone = "muted";
    reason = `Real tradable token, but current balance is under $1.00 ($${countedValueUsd.toFixed(4)}).`;
  } else if (isVerifiedLiquid && liquidityUsd >= 250_000) {
    category = "verified";
    badge = "Verified";
    safetyTone = "success";
    reason = "CoinGecko-verified token with deep Solana DEX liquidity.";
  } else if (liquidityUsd < 2_500) {
    category = "low_liquidity";
    badge = "Thin Liquidity";
    safetyTone = "warning";
    reason = `Real DEX price, but modest liquidity ($${Math.round(liquidityUsd).toLocaleString()}) — expect higher swap slippage.`;
  } else {
    // Active on-chain DEX market ($2.5k+ liquidity) that is either not yet on main CEX/CG or mid/long-tail liquidity!
    category = "long_tail";
    badge = hasCoinGeckoId ? "Long-Tail CG" : "Hidden Long-Tail";
    safetyTone = "accent";
    reason = hasCoinGeckoId
      ? "Long-tail Solana ecosystem token with live CoinGecko Onchain DEX pricing."
      : "Uncovered via CoinGecko Onchain DEX data — often shown as $0 in basic wallet views!";
  }

  return {
    mint: holding.mint,
    symbol: market?.symbol || `${holding.mint.slice(0, 4)}…${holding.mint.slice(-3)}`,
    name: market?.name || "Unverified SPL Token",
    imageUrl: market?.imageUrl || null,
    program: holding.program,
    decimals: holding.decimals,
    uiAmount,
    priceUsd: rawPriceUsd,
    valueUsd: countedValueUsd,
    unverifiedPaperValueUsd: hasTrustworthyMarket ? 0 : rawValueUsd,
    priceChange24h: market?.priceChange24h ?? null,
    liquidityUsd,
    volume24hUsd,
    fdvUsd: market?.fdvUsd ?? null,
    marketCapUsd: market?.marketCapUsd ?? null,
    coingeckoCoinId: market?.coingeckoCoinId || null,
    coingeckoUrl: market?.coingeckoUrl || null,
    geckoTerminalUrl:
      market?.geckoTerminalUrl || `https://www.geckoterminal.com/solana/tokens/${holding.mint}`,
    topPool: market?.topPool || null,
    category,
    badge,
    safetyTone,
    reason,
    isFrozen: holding.isFrozen,
    accountCount: holding.accounts?.length || 1,
    rentLamports: holding.rentLamports,
  };
}

/**
 * Prioritize which fungible mints to enrich first on wallets with 100+ SPL tokens
 * so real ecosystem tokens + meaningful balances are always priced first.
 */
function orderMintsForScan(fungibleHoldings) {
  return [...fungibleHoldings].sort((a, b) => {
    const aPrio = PRIORITY_ECOSYSTEM_MINTS.has(a.mint) ? 1 : 0;
    const bPrio = PRIORITY_ECOSYSTEM_MINTS.has(b.mint) ? 1 : 0;
    if (aPrio !== bPrio) return bPrio - aPrio;

    // Prefer Token-2022 or tokens with standard decimals (5-9) and meaningful UI balance
    const aScore = Math.log10(Math.max(a.uiAmount, 1e-6) + 1) + (a.decimals >= 5 && a.decimals <= 9 ? 1.5 : 0);
    const bScore = Math.log10(Math.max(b.uiAmount, 1e-6) + 1) + (b.decimals >= 5 && b.decimals <= 9 ? 1.5 : 0);
    return bScore - aScore;
  });
}

/**
 * Full Consumer Wallet X-Ray combining live Solana Mainnet RPC + CoinGecko + GeckoTerminal Onchain API.
 */
export async function runWalletXRay(address, { limit = CONFIG.DEFAULT_SCAN_LIMIT, forceRefresh = false } = {}) {
  const clampedLimit = Math.max(10, Math.min(Number(limit) || CONFIG.DEFAULT_SCAN_LIMIT, 180));

  const [onChainRes, coreRes, feesRes] = await Promise.all([
    getWalletOnChainState(address, { forceRefresh }),
    getCoreMarketPrices({ forceRefresh }),
    getLiveSolanaFees({ forceRefresh }),
  ]);

  const onChain = onChainRes.data;
  const core = coreRes.data;
  const fees = feesRes.data;

  const orderedHoldings = orderMintsForScan(onChain.fungibleHoldings);
  const holdingsToEnrich = orderedHoldings.slice(0, clampedLimit);
  const unscannedHoldings = orderedHoldings.slice(clampedLimit);

  const mintsToFetch = holdingsToEnrich.map((h) => h.mint);
  const enrichment = await fetchSolanaTokensMulti(mintsToFetch, {
    forceRefresh,
    canonicalFallback: core.canonicalByMint,
  });

  const enrichedHoldings = holdingsToEnrich.map((holding) =>
    classifyTokenHolding(holding, enrichment.tokens.get(holding.mint))
  );

  // Sort holdings by real USD value desc, then liquidity desc, then balance desc
  const categoryRank = {
    verified: 1,
    long_tail: 2,
    low_liquidity: 3,
    dust: 4,
    spam_illiquid: 5,
  };
  enrichedHoldings.sort((a, b) => {
    if (b.valueUsd !== a.valueUsd) return b.valueUsd - a.valueUsd;
    if (categoryRank[a.category] !== categoryRank[b.category]) {
      return categoryRank[a.category] - categoryRank[b.category];
    }
    return b.liquidityUsd - a.liquidityUsd;
  });

  const solValueUsd = onChain.solBalance * core.sol.priceUsd;
  const splValueUsd = enrichedHoldings.reduce((sum, h) => sum + h.valueUsd, 0);
  const totalNetWorthUsd = solValueUsd + splValueUsd;

  // Value-weighted 24h portfolio change across SOL + priced holdings that have 24h change
  let weightedNumerator = solValueUsd * core.sol.change24h;
  let weightedDenominator = solValueUsd;
  for (const h of enrichedHoldings) {
    if (h.valueUsd > 0 && h.priceChange24h !== null) {
      weightedNumerator += h.valueUsd * h.priceChange24h;
      weightedDenominator += h.valueUsd;
    }
  }
  const portfolioChange24hPct =
    weightedDenominator > 0 ? weightedNumerator / weightedDenominator : core.sol.change24h;
  const portfolioChange24hUsd =
    weightedDenominator > 0 ? (totalNetWorthUsd * portfolioChange24hPct) / 100 : 0;

  // Hidden Long-Tail discovery summary
  const longTailHoldings = enrichedHoldings.filter(
    (h) => h.category === "long_tail" || h.category === "low_liquidity"
  );
  const hiddenLongTailValueUsd = longTailHoldings.reduce((sum, h) => sum + h.valueUsd, 0);
  const unlistedCoinGeckoLongTailCount = longTailHoldings.filter((h) => !h.coingeckoCoinId).length;

  const counts = {
    verified: enrichedHoldings.filter((h) => h.category === "verified").length,
    long_tail: enrichedHoldings.filter((h) => h.category === "long_tail").length,
    low_liquidity: enrichedHoldings.filter((h) => h.category === "low_liquidity").length,
    dust: enrichedHoldings.filter((h) => h.category === "dust").length,
    spam_illiquid: enrichedHoldings.filter((h) => h.category === "spam_illiquid").length,
    nfts: onChain.nfts.length,
    emptyAccounts: onChain.emptyAccounts.length,
    totalFungible: onChain.fungibleHoldings.length,
    scannedFungible: holdingsToEnrich.length,
    unscannedFungible: unscannedHoldings.length,
  };

  const reclaimableRentUsd = onChain.reclaimableRentSol * core.sol.priceUsd;

  // Consumer Wallet Hygiene Score (0-100)
  let healthScore = 100;
  if (counts.emptyAccounts > 0) {
    healthScore -= Math.min(22, Math.round(Math.log2(counts.emptyAccounts + 1) * 5));
  }
  const spamRatio = counts.scannedFungible > 0 ? counts.spam_illiquid / counts.scannedFungible : 0;
  healthScore -= Math.min(30, Math.round(spamRatio * 35));
  if (counts.low_liquidity > 2) healthScore -= Math.min(10, counts.low_liquidity * 2);
  healthScore = Math.max(25, Math.min(100, healthScore));

  // Plain-English Consumer Insights
  const consumerInsights = [];
  if (counts.emptyAccounts > 0) {
    consumerInsights.push({
      tone: "success",
      title: `Reclaim ${onChain.reclaimableRentSol.toFixed(4)} SOL ($${reclaimableRentUsd.toFixed(2)}) in Idle Rent`,
      detail: `You have ${counts.emptyAccounts} empty SPL token account${counts.emptyAccounts === 1 ? "" : "s"} locking rent on Solana Mainnet that can be safely closed.`,
    });
  }
  if (longTailHoldings.length > 0) {
    consumerInsights.push({
      tone: "accent",
      title: `Uncovered $${hiddenLongTailValueUsd.toFixed(2)} across ${longTailHoldings.length} Long-Tail Token${longTailHoldings.length === 1 ? "" : "s"}`,
      detail:
        unlistedCoinGeckoLongTailCount > 0
          ? `${unlistedCoinGeckoLongTailCount} of these are priced live via CoinGecko Onchain DEX pools even without a standard CEX listing.`
          : `Priced live from Solana DEX liquidity pools via CoinGecko Onchain / GeckoTerminal.`,
    });
  }
  if (counts.spam_illiquid > 0) {
    consumerInsights.push({
      tone: "warning",
      title: `Filtered ${counts.spam_illiquid} Zero-Liquidity / Spam Token${counts.spam_illiquid === 1 ? "" : "s"}`,
      detail: `PocketGecko automatically hides spoofed or untraded airdrops from your real spendable net worth.`,
    });
  }
  if (counts.dust > 0) {
    consumerInsights.push({
      tone: "muted",
      title: `${counts.dust} Dust Balance${counts.dust === 1 ? "" : "s"} Under $1.00`,
      detail: `Real tokens with tiny leftover balances. Swapping or burning them can tidy up your wallet and unlock extra rent.`,
    });
  }
  if (!consumerInsights.length) {
    consumerInsights.push({
      tone: "success",
      title: "Squeaky-Clean Consumer Wallet!",
      detail: "Zero idle rent accounts and zero spam tokens detected across your scanned Solana holdings.",
    });
  }

  return {
    address: onChain.address,
    shortAddress: `${onChain.address.slice(0, 4)}…${onChain.address.slice(-4)}`,
    summary: {
      totalNetWorthUsd,
      solBalance: onChain.solBalance,
      solValueUsd,
      splValueUsd,
      solPriceUsd: core.sol.priceUsd,
      solChange24h: core.sol.change24h,
      usdcPriceUsd: core.usdc.priceUsd,
      portfolioChange24hPct,
      portfolioChange24hUsd,
      hiddenLongTailValueUsd,
      hiddenLongTailCount: longTailHoldings.length,
      healthScore,
    },
    nativeSol: {
      mint: SOL_MINT,
      symbol: "SOL",
      name: "Solana",
      uiAmount: onChain.solBalance,
      priceUsd: core.sol.priceUsd,
      valueUsd: solValueUsd,
      priceChange24h: core.sol.change24h,
      marketCapUsd: core.sol.marketCapUsd,
      coingeckoUrl: "https://www.coingecko.com/en/coins/solana",
    },
    reclaimableRent: {
      emptyAccountCount: onChain.emptyAccounts.length,
      totalLamports: onChain.reclaimableRentLamports,
      totalSol: onChain.reclaimableRentSol,
      totalUsd: reclaimableRentUsd,
      accounts: onChain.emptyAccounts.slice(0, 60),
    },
    counts,
    consumerInsights,
    holdings: enrichedHoldings,
    nftsPreview: onChain.nfts.slice(0, 24),
    gasMeter: {
      standardTransferSol: fees.standardTransferSol,
      standardTransferUsd: fees.standardTransferSol * core.sol.priceUsd,
      fastSwapSol: fees.fastSwapSol,
      fastSwapUsd: fees.fastSwapSol * core.sol.priceUsd,
      newAccountRentSol: fees.newTokenAccountRentSol,
      newAccountRentUsd: fees.newTokenAccountRentSol * core.sol.priceUsd,
      latestSlot: fees.latestSlot,
    },
    meta: {
      cachedWallet: onChainRes.cached,
      staleWallet: onChainRes.stale,
      enrichmentStats: enrichment.stats,
      token2022Warning: onChain.token2022Warning,
      sources: [
        "Solana Mainnet RPC (getBalance, getTokenAccountsByOwner, getRecentPrioritizationFees)",
        core.source,
        "CoinGecko Onchain / GeckoTerminal Solana Multi-Token DEX API",
      ],
      scannedAt: new Date().toISOString(),
    },
  };
}

/**
 * Consumer Safety & Price X-Ray for ANY single Solana SPL token mint address.
 */
export async function runTokenXRay(mint, { forceRefresh = false } = {}) {
  const [tokenRes, coreRes] = await Promise.all([
    fetchSingleSolanaToken(mint, { forceRefresh }),
    getCoreMarketPrices({ forceRefresh }),
  ]);

  const token = tokenRes.data;
  const liquidityUsd = token.liquidityUsd || 0;
  const volume24hUsd = token.volume24hUsd || 0;

  let safetyGrade = "D";
  let safetyLabel = "Unindexed / High Risk";
  let safetyTone = "danger";
  let summaryNote = "No active Solana DEX liquidity indexed on CoinGecko Onchain / GeckoTerminal.";

  if (token.indexed && token.priceUsd > 0) {
    if (token.coingeckoCoinId && liquidityUsd >= 250_000) {
      safetyGrade = "A";
      safetyLabel = "Verified & Deep Liquidity";
      safetyTone = "success";
      summaryNote = "Listed on CoinGecko with deep on-chain liquidity suitable for everyday consumer swaps.";
    } else if (liquidityUsd >= 25_000) {
      safetyGrade = "B";
      safetyLabel = "Active Long-Tail Market";
      safetyTone = "accent";
      summaryNote = "Healthy Solana DEX liquidity pool detected live via CoinGecko Onchain data.";
    } else if (liquidityUsd >= 2_500) {
      safetyGrade = "C";
      safetyLabel = "Thin Long-Tail Liquidity";
      safetyTone = "warning";
      summaryNote = "Tradable on Solana DEXs, but modest pool depth — keep swap amounts small to avoid slippage.";
    } else {
      safetyGrade = "D";
      safetyLabel = "Very Low Liquidity / Caution";
      safetyTone = "danger";
      summaryNote = `Under $2,500 in DEX liquidity ($${liquidityUsd.toFixed(0)}). High volatility or illiquid token.`;
    }
  }

  return {
    mint,
    token,
    safety: {
      grade: safetyGrade,
      label: safetyLabel,
      tone: safetyTone,
      note: summaryNote,
    },
    referenceSolPriceUsd: coreRes.data.sol.priceUsd,
    priceInSol:
      token.priceUsd && coreRes.data.sol.priceUsd > 0
        ? token.priceUsd / coreRes.data.sol.priceUsd
        : null,
    cached: tokenRes.cached,
    scannedAt: new Date().toISOString(),
  };
}
