/**
 * PocketGecko SOL — Standalone Manifest V3 Chrome Extension Popup
 * Talks directly to live CoinGecko Public API + CoinGecko Onchain (GeckoTerminal) + Solana Mainnet RPC.
 * Zero mock data, zero backend required!
 */

const SOLANA_RPC = "https://api.mainnet-beta.solana.com";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const LOCAL_DASHBOARD_ORIGIN = "http://localhost:3040";
const DEFAULT_WALLET = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";

const PRIORITY_MINTS = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // jitoSOL
]);

let liveSolPrice = 0;
let currentAddress = DEFAULT_WALLET;

const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function fmtUsd(n) {
  if (!Number.isFinite(n)) return "$0.00";
  if (n >= 1000) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.01) return `$${n.toFixed(4)}`;
  if (n > 0) return `$${n.toPrecision(3)}`;
  return "$0.00";
}

function toast(msg) {
  const el = $("extToast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2400);
}

async function saveWallet(addr) {
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      await chrome.storage.local.set({ pocketGeckoWallet: addr });
    } else {
      localStorage.setItem("pocketGeckoWallet", addr);
    }
  } catch {
    // ignore storage errors
  }
}

async function loadSavedWallet() {
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      const res = await chrome.storage.local.get(["pocketGeckoWallet"]);
      if (res?.pocketGeckoWallet) return res.pocketGeckoWallet;
    } else {
      const saved = localStorage.getItem("pocketGeckoWallet");
      if (saved) return saved;
    }
  } catch {
    // fallback
  }
  return DEFAULT_WALLET;
}

async function rpcCall(method, params) {
  const res = await fetch(SOLANA_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
  });
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || "Solana RPC error");
  return j.result;
}

async function loadLiveSolMarket() {
  const res = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=solana,usd-coin&vs_currencies=usd&include_24hr_change=true"
  );
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
  const data = await res.json();
  liveSolPrice = Number(data?.solana?.usd || 0);
  const chg = Number(data?.solana?.usd_24h_change || 0);

  $("extSolPrice").textContent = fmtUsd(liveSolPrice);
  const chgEl = $("extSolChg");
  chgEl.textContent = `${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%`;
  chgEl.className = chg >= 0 ? "up" : "down";

  $("extGasSend").textContent = fmtUsd(0.000005 * liveSolPrice);
  $("extGasRent").textContent = fmtUsd(0.00203928 * liveSolPrice);
  return liveSolPrice;
}

async function enrichMintsViaGeckoTerminal(mints) {
  const map = new Map();
  if (!mints.length) return map;
  const batch = mints.slice(0, 30);
  const url = `https://api.geckoterminal.com/api/v2/networks/solana/tokens/multi/${batch.join(",")}?include=top_pools`;
  const res = await fetch(url, {
    headers: { Accept: "application/json;version=20230302" },
  });
  if (!res.ok) return map;
  const payload = await res.json();

  for (const tok of payload.data || []) {
    const a = tok.attributes || {};
    if (!a.address) continue;
    map.set(a.address, {
      symbol: a.symbol || a.address.slice(0, 4),
      name: a.name || "SPL Token",
      priceUsd: a.price_usd ? Number(a.price_usd) : null,
      liquidityUsd: Number(a.total_reserve_in_usd || 0),
      coingeckoCoinId: a.coingecko_coin_id || null,
    });
  }
  return map;
}

function isLikelySolanaPubkey(addr) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
}

async function scanWalletStandalone(address) {
  const trimmed = (address || "").trim();
  if (!isLikelySolanaPubkey(trimmed)) {
    $("extError").textContent = "Please enter a valid Solana base58 public address.";
    $("extError").classList.remove("hidden");
    return;
  }

  currentAddress = trimmed;
  saveWallet(trimmed);
  $("extError").classList.add("hidden");
  $("extResult").classList.add("hidden");
  $("extLoading").classList.remove("hidden");

  try {
    if (!liveSolPrice) await loadLiveSolMarket();

    const [balRes, splRes] = await Promise.all([
      rpcCall("getBalance", [trimmed, { commitment: "confirmed" }]),
      rpcCall("getTokenAccountsByOwner", [
        trimmed,
        { programId: TOKEN_PROGRAM },
        { encoding: "jsonParsed", commitment: "confirmed" },
      ]),
    ]);

    let spl2022 = [];
    try {
      const r22 = await rpcCall("getTokenAccountsByOwner", [
        trimmed,
        { programId: TOKEN_2022_PROGRAM },
        { encoding: "jsonParsed", commitment: "confirmed" },
      ]);
      spl2022 = r22?.value || [];
    } catch {
      // ignore if public RPC throttles second call
    }

    const solBal = Number(balRes?.value || 0) / 1e9;
    const allAccts = [...(splRes?.value || []), ...spl2022];

    const fungibles = [];
    let emptyCount = 0;
    let emptyLamports = 0;
    let nftCount = 0;

    for (const item of allAccts) {
      const info = item?.account?.data?.parsed?.info;
      if (!info) continue;
      const amt = Number(info.tokenAmount?.uiAmount || 0);
      const dec = Number(info.tokenAmount?.decimals ?? 0);
      const lamports = Number(item?.account?.lamports || 2039280);

      if (amt === 0) {
        emptyCount++;
        emptyLamports += lamports;
      } else if (dec === 0 && amt === 1) {
        nftCount++;
      } else {
        fungibles.push({ mint: info.mint, uiAmount: amt, decimals: dec });
      }
    }

    // Prioritize ecosystem tokens + meaningful balances for instant 30-token GeckoTerminal multi batch
    fungibles.sort((a, b) => {
      const ap = PRIORITY_MINTS.has(a.mint) ? 1 : 0;
      const bp = PRIORITY_MINTS.has(b.mint) ? 1 : 0;
      if (ap !== bp) return bp - ap;
      return b.uiAmount - a.uiAmount;
    });

    const toEnrich = fungibles.slice(0, 30);
    const gtMap = await enrichMintsViaGeckoTerminal(toEnrich.map((f) => f.mint));

    let splTotalUsd = 0;
    let longTailUsd = 0;
    let spamCount = 0;
    const rows = [];

    for (const f of toEnrich) {
      const m = gtMap.get(f.mint);
      const liq = m?.liquidityUsd || 0;
      const price = m?.priceUsd ?? null;
      const trustworthy = price && price > 0 && (m?.coingeckoCoinId || liq >= 250);
      const valUsd = trustworthy ? f.uiAmount * price : 0;

      let label = "Spam/Zero-Liq";
      let badgeCls = "b-spam";

      if (!m || !trustworthy || liq < 500) {
        spamCount++;
      } else if (valUsd < 1) {
        label = "Dust";
        badgeCls = "b-dust";
        splTotalUsd += valUsd;
      } else if (m.coingeckoCoinId && liq >= 250_000) {
        label = "Verified";
        badgeCls = "b-verified";
        splTotalUsd += valUsd;
      } else {
        label = "Long-Tail";
        badgeCls = "b-longtail";
        splTotalUsd += valUsd;
        longTailUsd += valUsd;
      }

      rows.push({
        symbol: m?.symbol || `${f.mint.slice(0, 4)}…`,
        name: m?.name || "Unverified SPL",
        amount: f.uiAmount,
        valueUsd: valUsd,
        label,
        badgeCls,
      });
    }

    rows.sort((a, b) => b.valueUsd - a.valueUsd);

    const solValUsd = solBal * liveSolPrice;
    const netWorth = solValUsd + splTotalUsd;
    const rentSol = emptyLamports / 1e9;
    const rentUsd = rentSol * liveSolPrice;

    $("extNetWorth").textContent = fmtUsd(netWorth);
    $("extSolBal").textContent = `${solBal.toFixed(4)} SOL (${fmtUsd(solValUsd)})`;
    $("extTokenSummary").textContent = `${fungibles.length} SPL · ${nftCount} NFTs`;
    $("extLongTail").textContent = fmtUsd(longTailUsd);
    $("extRentSol").textContent = `${rentSol.toFixed(4)} SOL`;
    $("extSpamCount").textContent = `${spamCount} shielded`;
    $("extRentNote").textContent = emptyCount > 0 ? `${emptyCount} empty accts (${fmtUsd(rentUsd)})` : "0 empty accts";

    const displayRows = [
      {
        symbol: "SOL",
        name: "Native Solana",
        amount: solBal,
        valueUsd: solValUsd,
        label: "Native",
        badgeCls: "b-verified",
      },
      ...rows.slice(0, 8),
    ];

    $("extHoldingsList").innerHTML = displayRows
      .map(
        (r) => `
        <div class="ext-token-row">
          <div class="ext-tok-left">
            <strong>${escapeHtml(r.symbol)} <span class="ext-badge ${r.badgeCls}">${r.label}</span></strong>
            <small>${escapeHtml(r.name)}</small>
          </div>
          <div class="ext-tok-right">
            <strong>${fmtUsd(r.valueUsd)}</strong>
            <small>${r.amount >= 1 ? r.amount.toLocaleString("en-US", { maximumFractionDigits: 3 }) : r.amount.toPrecision(3)}</small>
          </div>
        </div>
      `
      )
      .join("");

    $("extResult").classList.remove("hidden");
  } catch (err) {
    $("extError").textContent = `Live scan failed: ${err.message}`;
    $("extError").classList.remove("hidden");
  } finally {
    $("extLoading").classList.add("hidden");
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  $("extForm").addEventListener("submit", (e) => {
    e.preventDefault();
    scanWalletStandalone($("extWalletInput").value);
  });

  document.querySelectorAll(".ext-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("extWalletInput").value = btn.dataset.addr;
      scanWalletStandalone(btn.dataset.addr);
    });
  });

  $("extCopyBlinkBtn").addEventListener("click", async () => {
    const blinkUrl = `solana-action:${LOCAL_DASHBOARD_ORIGIN}/api/actions/wallet-check?address=${encodeURIComponent(currentAddress)}`;
    try {
      await navigator.clipboard.writeText(blinkUrl);
      toast("Copied live Solana Blink link!");
    } catch {
      toast("Copy failed — clipboard unavailable.");
    }
  });

  $("extOpenWebBtn").addEventListener("click", () => {
    const url = `${LOCAL_DASHBOARD_ORIGIN}/wallet/${encodeURIComponent(currentAddress)}`;
    if (typeof chrome !== "undefined" && chrome.tabs?.create) {
      chrome.tabs.create({ url });
    } else {
      window.open(url, "_blank");
    }
  });

  const saved = await loadSavedWallet();
  $("extWalletInput").value = saved;
  await loadLiveSolMarket().catch(() => {});
  scanWalletStandalone(saved);
});
