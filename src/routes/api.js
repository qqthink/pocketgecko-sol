import { Router } from "express";
import { cache } from "../cache.js";
import { CONFIG, DEMO_PRESETS } from "../config.js";
import { fetchTrendingSolanaTokens, getCoreMarketPrices } from "../services/coingecko.js";
import { getLiveSolanaFees, validateSolanaAddress } from "../services/solana.js";
import { runTokenXRay, runWalletXRay } from "../services/xray.js";

export function createApiRouter() {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      ok: true,
      app: "PocketGecko SOL",
      track: "Consumer Apps (Long Tail: A CoinGecko API Hackathon on Solana)",
      solanaRpc: CONFIG.SOLANA_RPC_URL,
      coingeckoApiKeyConfigured: Boolean(CONFIG.COINGECKO_API_KEY),
      cache: cache.getStats(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/presets", (_req, res) => {
    res.json({ presets: DEMO_PRESETS });
  });

  router.get("/market", async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === "true" || req.query.refresh === "1";
      const [coreRes, feesRes] = await Promise.all([
        getCoreMarketPrices({ forceRefresh }),
        getLiveSolanaFees({ forceRefresh }),
      ]);
      const core = coreRes.data;
      const fees = feesRes.data;

      res.json({
        sol: core.sol,
        usdc: core.usdc,
        gas: {
          latestSlot: fees.latestSlot,
          standardTransferSol: fees.standardTransferSol,
          standardTransferUsd: fees.standardTransferSol * core.sol.priceUsd,
          fastSwapSol: fees.fastSwapSol,
          fastSwapUsd: fees.fastSwapSol * core.sol.priceUsd,
          newTokenAccountRentSol: fees.newTokenAccountRentSol,
          newTokenAccountRentUsd: fees.newTokenAccountRentSol * core.sol.priceUsd,
          medianPriorityMicroLamports: fees.medianPriorityMicroLamports,
          fastPriorityMicroLamports: fees.fastPriorityMicroLamports,
        },
        cached: coreRes.cached && feesRes.cached,
        source: core.source,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({ error: `Failed to fetch live market & gas data: ${err.message}` });
    }
  });

  router.get("/wallet/:address", async (req, res) => {
    try {
      const validAddr = validateSolanaAddress(req.params.address);
      if (!validAddr) {
        return res.status(400).json({
          error: "Invalid Solana wallet address. Please paste a valid base58 public key.",
        });
      }
      const limit = Number(req.query.limit || CONFIG.DEFAULT_SCAN_LIMIT);
      const forceRefresh = req.query.refresh === "true" || req.query.refresh === "1";

      const data = await runWalletXRay(validAddr, { limit, forceRefresh });
      return res.json(data);
    } catch (err) {
      const status = err.status === 429 ? 429 : 502;
      return res.status(status).json({
        error: `Wallet X-Ray failed: ${err.message}`,
      });
    }
  });

  router.get("/token/:mint", async (req, res) => {
    try {
      const validMint = validateSolanaAddress(req.params.mint);
      if (!validMint) {
        return res.status(400).json({
          error: "Invalid Solana SPL token mint address.",
        });
      }
      const forceRefresh = req.query.refresh === "true" || req.query.refresh === "1";
      const data = await runTokenXRay(validMint, { forceRefresh });
      return res.json(data);
    } catch (err) {
      const status = err.status === 429 ? 429 : 502;
      return res.status(status).json({
        error: `Token X-Ray failed: ${err.message}`,
      });
    }
  });

  router.get("/trending", async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === "true" || req.query.refresh === "1";
      const data = await fetchTrendingSolanaTokens({ forceRefresh });
      return res.json({
        ...data.data,
        cached: data.cached,
        stale: data.stale,
      });
    } catch (err) {
      return res.status(502).json({
        error: `Failed to fetch trending Solana tokens: ${err.message}`,
      });
    }
  });

  return router;
}
