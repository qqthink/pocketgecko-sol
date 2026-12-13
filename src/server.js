import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG } from "./config.js";
import { createActionsRouter } from "./routes/actions.js";
import { createApiRouter } from "./routes/api.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");

export function createApp() {
  const app = express();

  app.set("trust proxy", true);
  app.use(cors());
  app.use(express.json({ limit: "256kb" }));

  // Solana Actions / Blinks routes (/actions.json & /api/actions/*)
  app.use(createActionsRouter());

  // Consumer companion REST API (/api/*)
  app.use("/api", createApiRouter());

  // Static consumer web app
  app.use(express.static(PUBLIC_DIR));

  // Friendly shareable routes (/wallet/:address and /token/:mint render the SPA!)
  app.get(["/wallet/:address", "/token/:mint"], (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, "index.html"));
  });

  app.use((err, _req, res, _next) => {
    res.status(500).json({ error: err?.message || "Internal server error" });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const app = createApp();
  app.listen(CONFIG.PORT, () => {
    console.log(`\n🦎 PocketGecko SOL running at http://localhost:${CONFIG.PORT}`);
    console.log(`   • Consumer Web App:     http://localhost:${CONFIG.PORT}/`);
    console.log(`   • Solana Actions Map:   http://localhost:${CONFIG.PORT}/actions.json`);
    console.log(`   • Live Wallet Blink:    http://localhost:${CONFIG.PORT}/api/actions/wallet-check`);
    console.log(`   • Solana RPC:           ${CONFIG.SOLANA_RPC_URL}`);
    console.log(
      `   • CoinGecko API Mode:   ${CONFIG.COINGECKO_API_KEY ? `API Key (${CONFIG.COINGECKO_API_TIER})` : "Public + GeckoTerminal Onchain (Zero-Key)"}\n`
    );
  });
}
