import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Transaction } from "@solana/web3.js";
import { createApp } from "../src/server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const TEST_WALLET = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";
const TEST_TOKEN_BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

let server;
let baseUrl;

test.before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("1. Consumer Web App frontend & static assets serve cleanly", async () => {
  const [htmlRes, cssRes, jsRes] = await Promise.all([
    fetch(`${baseUrl}/`),
    fetch(`${baseUrl}/styles.css`),
    fetch(`${baseUrl}/app.js`),
  ]);

  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /PocketGecko SOL/i);
  assert.match(html, /id="walletForm"/);

  assert.equal(cssRes.status, 200);
  assert.equal(jsRes.status, 200);
});

test("2. Health & 1-click real public Solana presets endpoints", async () => {
  const [healthRes, presetsRes] = await Promise.all([
    fetch(`${baseUrl}/api/health`),
    fetch(`${baseUrl}/api/presets`),
  ]);

  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.app, "PocketGecko SOL");

  assert.equal(presetsRes.status, 200);
  const { presets } = await presetsRes.json();
  assert.ok(Array.isArray(presets) && presets.length >= 3);
  assert.ok(presets.some((p) => p.address === TEST_WALLET));
});

test("3. Live CoinGecko SOL/USDC market prices + live Solana Mainnet gas fees", async () => {
  const res = await fetch(`${baseUrl}/api/market`);
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.ok(data.sol.priceUsd > 1, `Expected live SOL price > $1, got ${data.sol.priceUsd}`);
  assert.ok(data.usdc.priceUsd > 0.9 && data.usdc.priceUsd < 1.1, `Unexpected USDC price ${data.usdc.priceUsd}`);
  assert.ok(data.gas.standardTransferUsd > 0 && data.gas.standardTransferUsd < 1);
  assert.ok(data.gas.fastSwapSol >= data.gas.standardTransferSol);
  assert.ok(data.gas.newTokenAccountRentUsd > 0);
});

test("4. Live Solana Wallet X-Ray: RPC balances + CoinGecko/GeckoTerminal enrichment + Rent Reclaim", async () => {
  const res = await fetch(`${baseUrl}/api/wallet/${TEST_WALLET}`);
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.equal(data.address, TEST_WALLET);
  assert.ok(data.summary.solBalance >= 0);
  assert.ok(data.summary.totalNetWorthUsd > 10, `Expected real net worth > $10 (holds USDC+SOL), got ${data.summary.totalNetWorthUsd}`);
  assert.ok(Array.isArray(data.holdings) && data.holdings.length >= 1);

  // Verify USDC or priced SPL token was enriched live via CoinGecko Onchain / GeckoTerminal
  const pricedSpl = data.holdings.filter((h) => h.priceUsd && h.priceUsd > 0);
  assert.ok(pricedSpl.length >= 1, "Expected at least 1 SPL token enriched with live USD price");

  // Verify SOL Rent Reclaim Estimator found the real empty token account on vines1...
  assert.ok(
    data.reclaimableRent.emptyAccountCount >= 1,
    `Expected >=1 empty rent account on ${TEST_WALLET}, got ${data.reclaimableRent.emptyAccountCount}`
  );
  assert.ok(data.reclaimableRent.totalSol > 0);
  assert.ok(data.reclaimableRent.totalUsd > 0);
  assert.ok(Array.isArray(data.consumerInsights) && data.consumerInsights.length >= 1);
});

test("5. Invalid Solana address returns HTTP 400 cleanly", async () => {
  const res = await fetch(`${baseUrl}/api/wallet/not-a-valid-solana-pubkey`);
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.ok(data.error);
});

test("6. Live Single SPL Token Consumer Safety X-Ray (BONK)", async () => {
  const res = await fetch(`${baseUrl}/api/token/${TEST_TOKEN_BONK}`);
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.equal(data.mint, TEST_TOKEN_BONK);
  assert.equal(data.token.indexed, true);
  assert.ok(data.token.priceUsd > 0);
  assert.ok(data.token.liquidityUsd > 10_000);
  assert.ok(["A", "B"].includes(data.safety.grade), `Expected BONK grade A/B, got ${data.safety.grade}`);
});

test("7. Official Solana Actions /actions.json + CORS & spec headers", async () => {
  const res = await fetch(`${baseUrl}/actions.json`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(res.headers.get("x-action-version"), "2.2");
  assert.match(res.headers.get("x-blockchain-ids") || "", /^solana:/);

  const manifest = await res.json();
  assert.ok(Array.isArray(manifest.rules) && manifest.rules.length >= 2);

  const optRes = await fetch(`${baseUrl}/api/actions/wallet-check`, { method: "OPTIONS" });
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get("access-control-allow-origin"), "*");
});

test("8. Solana Blink GET + POST (/api/actions/wallet-check) builds real verifiable Solana Memo Tx", async () => {
  const getRes = await fetch(`${baseUrl}/api/actions/wallet-check?address=${TEST_WALLET}`);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get("x-action-version"), "2.2");
  const action = await getRes.json();

  assert.equal(action.type, "action");
  assert.match(action.icon, /\/api\/actions\/card\.svg\?address=/);
  assert.match(action.title, /PocketGecko SOL/);
  assert.ok(action.description.includes("Real Net Worth:"));
  assert.ok(Array.isArray(action.links?.actions) && action.links.actions.length >= 2);

  // Verify dynamic SVG Blink card renders cleanly
  const svgRes = await fetch(action.icon);
  assert.equal(svgRes.status, 200);
  assert.match(svgRes.headers.get("content-type") || "", /image\/svg\+xml/);
  const svgBody = await svgRes.text();
  assert.match(svgBody, /<svg[\s\S]*PocketGecko SOL[\s\S]*<\/svg>/);

  // Verify Solana Action POST builds a genuine deserializable Solana Mainnet Memo transaction
  const postRes = await fetch(`${baseUrl}/api/actions/wallet-check?address=${TEST_WALLET}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ account: TEST_WALLET }),
  });
  assert.equal(postRes.status, 200);
  const txPayload = await postRes.json();
  assert.equal(txPayload.type, "transaction");
  assert.ok(typeof txPayload.transaction === "string" && txPayload.transaction.length > 50);

  const tx = Transaction.from(Buffer.from(txPayload.transaction, "base64"));
  assert.equal(tx.feePayer.toBase58(), TEST_WALLET);
  assert.ok(tx.recentBlockhash && tx.recentBlockhash.length >= 32);
  assert.equal(tx.instructions.length, 1);
  assert.match(tx.instructions[0].data.toString("utf8"), /PocketGecko SOL X-Ray/);
});

test("9. Solana Blink Token Check (/api/actions/token-check) works live", async () => {
  const res = await fetch(`${baseUrl}/api/actions/token-check?mint=${TEST_TOKEN_BONK}`);
  assert.equal(res.status, 200);
  const action = await res.json();
  assert.equal(action.type, "action");
  assert.match(action.title, /Bonk/i);
  assert.ok(Array.isArray(action.links?.actions) && action.links.actions.length >= 1);
});

test("10. Live Trending Solana Long-Tail Tokens feed (/api/trending)", async () => {
  const res = await fetch(`${baseUrl}/api/trending`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.items) && data.items.length >= 3, `Expected >=3 trending Solana tokens, got ${data.items?.length}`);
  assert.ok(data.items[0].mint && data.items[0].priceUsd >= 0);
});

test("11. Manifest V3 Chrome Extension files & PNG icons are complete and valid", () => {
  const extDir = path.join(ROOT_DIR, "extension");
  const manifestPath = path.join(extDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.ok(manifest.host_permissions.includes("https://api.coingecko.com/*"));
  assert.ok(manifest.host_permissions.includes("https://api.geckoterminal.com/*"));
  assert.ok(manifest.host_permissions.includes("https://api.mainnet-beta.solana.com/*"));

  for (const rel of ["popup.html", "popup.css", "popup.js"]) {
    assert.ok(fs.existsSync(path.join(extDir, rel)), `Missing extension/${rel}`);
  }

  // Validate PNG magic header (89 50 4E 47) on all 3 extension icons
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  for (const icon of ["icon16.png", "icon48.png", "icon128.png"]) {
    const buf = fs.readFileSync(path.join(extDir, "icons", icon));
    assert.ok(buf.subarray(0, 4).equals(pngMagic), `Invalid PNG signature in ${icon}`);
  }
});
