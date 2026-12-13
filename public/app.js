const state = {
  presets: [],
  market: null,
  currentAddress: null,
  walletData: null,
  activeTab: "all",
  filterQuery: "",
  sortBy: "value",
  blinkMode: "wallet", // 'wallet' | 'token'
  blinkTarget: null,
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatUsd(n, { compact = false } = {}) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  const val = Number(n);
  if (compact) {
    if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
    if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  }
  if (val >= 1000) {
    return `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (val >= 1) return `$${val.toFixed(2)}`;
  if (val >= 0.01) return `$${val.toFixed(4)}`;
  if (val >= 0.0001) return `$${val.toFixed(6)}`;
  if (val > 0) return `$${val.toPrecision(3)}`;
  return "$0.00";
}

function formatAmount(n) {
  if (!Number.isFinite(Number(n))) return "0";
  const val = Number(n);
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 10_000) return Math.round(val).toLocaleString("en-US");
  if (val >= 1) return val.toLocaleString("en-US", { maximumFractionDigits: 4 });
  if (val > 0) return val.toPrecision(4);
  return "0";
}

function formatDelta(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) {
    return { text: "—", cls: "delta-flat" };
  }
  const val = Number(pct);
  const sign = val > 0 ? "+" : "";
  const cls = val > 0.05 ? "delta-up" : val < -0.05 ? "delta-down" : "delta-flat";
  return { text: `${sign}${val.toFixed(2)}%`, cls };
}

function monogramColor(seed) {
  const palette = ["#10B981", "#7C3AED", "#0EA5E9", "#F59E0B", "#EC4899", "#14B8A6", "#6366F1"];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

function showToast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 2800);
}

async function copyText(text, label = "Copied to clipboard!") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast("Copy failed — select and copy manually.");
  }
}

function showStatus(msg, type = "info") {
  const banner = $("statusBanner");
  if (!msg) {
    banner.classList.add("hidden");
    return;
  }
  banner.textContent = msg;
  banner.className = `status-banner ${type}`;
}

/* ---------------- Live Market & Gas Ticker ---------------- */
async function loadMarket() {
  try {
    const res = await fetch("/api/market");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.market = data;

    $("tickSolPrice").textContent = formatUsd(data.sol.priceUsd);
    const solDelta = formatDelta(data.sol.change24h);
    $("tickSolChange").textContent = solDelta.text;
    $("tickSolChange").className = `delta-pill ${solDelta.cls}`;

    $("tickUsdcPrice").textContent = `$${Number(data.usdc.priceUsd).toFixed(4)}`;
    $("tickTransferUsd").textContent = formatUsd(data.gas.standardTransferUsd);
    $("tickSwapUsd").textContent = formatUsd(data.gas.fastSwapUsd);

    $("gasSendUsd").textContent = formatUsd(data.gas.standardTransferUsd);
    $("gasSendSol").textContent = `${data.gas.standardTransferSol.toFixed(6)} SOL`;
    $("gasSwapUsd").textContent = formatUsd(data.gas.fastSwapUsd);
    $("gasSwapSol").textContent = `${data.gas.fastSwapSol.toFixed(6)} SOL`;
    $("gasRentUsd").textContent = formatUsd(data.gas.newTokenAccountRentUsd);
    $("gasRentSol").textContent = `${data.gas.newTokenAccountRentSol.toFixed(6)} SOL`;

    updateConverter();
  } catch (err) {
    console.warn("Market ticker load failed:", err);
  }
}

function updateConverter() {
  if (!state.market) return;
  const usd = Math.max(0, Number($("usdAmountInput").value || 0));
  const solAmt = state.market.sol.priceUsd > 0 ? usd / state.market.sol.priceUsd : 0;
  const usdcAmt = state.market.usdc.priceUsd > 0 ? usd / state.market.usdc.priceUsd : usd;
  $("convSolOut").textContent = `${solAmt.toFixed(4)} SOL`;
  $("convUsdcOut").textContent = `${usdcAmt.toFixed(2)} USDC`;
}

/* ---------------- Presets ---------------- */
async function loadPresets() {
  try {
    const res = await fetch("/api/presets");
    const data = await res.json();
    state.presets = data.presets || [];
    renderPresets();
  } catch (err) {
    console.warn("Presets load error:", err);
  }
}

function renderPresets() {
  const grid = $("presetsGrid");
  grid.innerHTML = state.presets
    .map(
      (p) => `
      <button type="button" class="preset-btn ${state.currentAddress === p.address ? "active" : ""}" data-address="${escapeHtml(p.address)}">
        <div class="preset-top">
          <strong>${escapeHtml(p.label)}</strong>
          <span class="preset-badge">${escapeHtml(p.badge)}</span>
        </div>
        <span class="preset-sub">${escapeHtml(p.subtitle)}</span>
      </button>
    `
    )
    .join("");

  grid.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const addr = btn.dataset.address;
      $("walletInput").value = addr;
      scanWallet(addr);
    });
  });
}

/* ---------------- Wallet X-Ray Scan ---------------- */
async function scanWallet(address, { forceRefresh = false } = {}) {
  const trimmed = (address || "").trim();
  if (!trimmed) {
    showStatus("Please paste a valid Solana wallet address or pick a live preset above.", "error");
    return;
  }

  state.currentAddress = trimmed;
  renderPresets();
  showStatus("");
  $("loadingCard").classList.remove("hidden");
  $("walletContent").classList.add("hidden");
  $("scanBtn").disabled = true;

  try {
    const qs = forceRefresh ? "?refresh=1" : "";
    const res = await fetch(`/api/wallet/${encodeURIComponent(trimmed)}${qs}`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || `Scan failed (HTTP ${res.status})`);
    }

    state.walletData = data;
    state.activeTab = "all";
    renderWalletDashboard(data);

    // Update Blink Studio to this wallet
    updateBlinkStudio("wallet", data.address);

    if (data.meta?.enrichmentStats?.rateLimitedBatches > 0) {
      showStatus(
        "Note: GeckoTerminal public API briefly rate-limited one batch on this mega-wallet. Core holdings and cached long-tail prices are shown; click Refresh in a few seconds for more.",
        "info"
      );
    }
  } catch (err) {
    showStatus(err.message, "error");
  } finally {
    $("loadingCard").classList.add("hidden");
    $("scanBtn").disabled = false;
  }
}

function renderWalletDashboard(data) {
  $("walletContent").classList.remove("hidden");

  $("resAddress").textContent = data.shortAddress;
  $("solscanLink").href = `https://solscan.io/account/${encodeURIComponent(data.address)}`;
  $("resHealthScore").textContent = data.summary.healthScore;
  $("resNetWorth").textContent = formatUsd(data.summary.totalNetWorthUsd);

  const delta = formatDelta(data.summary.portfolioChange24hPct);
  $("resPortfolioChange").textContent = `${delta.text} (24h)`;
  $("resPortfolioChange").className = `delta-pill delta-lg ${delta.cls}`;

  const total = Math.max(data.summary.totalNetWorthUsd, 0.000001);
  const solPct = Math.min(100, Math.max(0, (data.summary.solValueUsd / total) * 100));
  $("barSol").style.width = `${solPct.toFixed(1)}%`;
  $("barSpl").style.width = `${(100 - solPct).toFixed(1)}%`;

  $("resSolSplit").textContent = `${data.summary.solBalance.toFixed(4)} SOL (${formatUsd(data.summary.solValueUsd)})`;
  $("resSplSplit").textContent = formatUsd(data.summary.splValueUsd);

  $("resScanMeta").textContent = `Scanned ${data.counts.scannedFungible}/${data.counts.totalFungible} SPL mints · ${data.meta.cachedWallet ? "Cached live" : "Fresh Mainnet"}`;

  // Metric Cards
  $("resLongTailVal").textContent = formatUsd(data.summary.hiddenLongTailValueUsd);
  $("resLongTailDesc").textContent =
    data.summary.hiddenLongTailCount > 0
      ? `${data.summary.hiddenLongTailCount} active long-tail SPL token(s) priced live from Solana DEX liquidity.`
      : "No mid/small-cap long-tail tokens found in the scanned batch.";

  $("resRentSol").textContent = `${data.reclaimableRent.totalSol.toFixed(4)} SOL`;
  $("resRentDesc").textContent = `${data.reclaimableRent.emptyAccountCount} empty token account(s) locking ${formatUsd(data.reclaimableRent.totalUsd)}.`;

  $("resSpamCount").textContent = `${data.counts.spam_illiquid} filtered`;
  $("resSpamDesc").textContent = `${data.counts.dust} dust (<$1) · ${data.counts.spam_illiquid} zero-liquidity / unpriced tokens shielded.`;

  // Insights
  $("insightsGrid").innerHTML = (data.consumerInsights || [])
    .map(
      (ins) => `
      <div class="insight-pill tone-${escapeHtml(ins.tone)}">
        <strong>${escapeHtml(ins.title)}</strong>
        <span>${escapeHtml(ins.detail)}</span>
      </div>
    `
    )
    .join("");

  renderCategoryTabs(data);
  renderActiveTabView();
}

function renderCategoryTabs(data) {
  const c = data.counts;
  const tabs = [
    { id: "all", label: "All Holdings", count: data.holdings.length + 1 },
    { id: "verified", label: "Verified", count: c.verified + 1 },
    { id: "long_tail", label: "Long-Tail Gems", count: c.long_tail + c.low_liquidity },
    { id: "dust", label: "Dust (<$1)", count: c.dust },
    { id: "spam", label: "Spam / Zero-Liq", count: c.spam_illiquid },
    { id: "rent", label: "Empty Rent Accounts", count: c.emptyAccounts },
    { id: "nfts", label: "NFTs", count: c.nfts },
  ];

  $("categoryTabs").innerHTML = tabs
    .map(
      (t) => `
      <button type="button" class="tab-btn ${state.activeTab === t.id ? "active" : ""}" data-tab="${t.id}">
        ${escapeHtml(t.label)} <span class="count-badge">${t.count}</span>
      </button>
    `
    )
    .join("");

  $("categoryTabs").querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.dataset.tab;
      renderCategoryTabs(state.walletData);
      renderActiveTabView();
    });
  });
}

function renderActiveTabView() {
  const data = state.walletData;
  if (!data) return;

  $("holdingsTableWrap").classList.add("hidden");
  $("emptyRentWrap").classList.add("hidden");
  $("nftsWrap").classList.add("hidden");

  if (state.activeTab === "rent") {
    renderEmptyRentView(data);
    return;
  }
  if (state.activeTab === "nfts") {
    renderNftsView(data);
    return;
  }

  $("holdingsTableWrap").classList.remove("hidden");

  // Combine native SOL + SPL holdings for consumer view
  const nativeRow = {
    mint: data.nativeSol.mint,
    symbol: "SOL",
    name: "Solana (Native)",
    imageUrl: "https://coin-images.coingecko.com/coins/images/4128/large/solana.png",
    uiAmount: data.nativeSol.uiAmount,
    priceUsd: data.nativeSol.priceUsd,
    valueUsd: data.nativeSol.valueUsd,
    priceChange24h: data.nativeSol.priceChange24h,
    liquidityUsd: data.nativeSol.marketCapUsd || 0,
    volume24hUsd: null,
    category: "verified",
    badge: "Native SOL",
    safetyTone: "success",
    reason: "Native Solana network asset priced live via CoinGecko.",
    coingeckoUrl: data.nativeSol.coingeckoUrl,
    geckoTerminalUrl: "https://www.geckoterminal.com/solana/pools",
    isNative: true,
  };

  let rows = [nativeRow, ...data.holdings];

  if (state.activeTab === "verified") {
    rows = rows.filter((r) => r.category === "verified");
  } else if (state.activeTab === "long_tail") {
    rows = rows.filter((r) => r.category === "long_tail" || r.category === "low_liquidity");
  } else if (state.activeTab === "dust") {
    rows = rows.filter((r) => r.category === "dust");
  } else if (state.activeTab === "spam") {
    rows = rows.filter((r) => r.category === "spam_illiquid");
  }

  const q = state.filterQuery.trim().toLowerCase();
  if (q) {
    rows = rows.filter(
      (r) =>
        (r.symbol || "").toLowerCase().includes(q) ||
        (r.name || "").toLowerCase().includes(q) ||
        (r.mint || "").toLowerCase().includes(q)
    );
  }

  rows.sort((a, b) => {
    if (state.sortBy === "liquidity") return (b.liquidityUsd || 0) - (a.liquidityUsd || 0);
    if (state.sortBy === "change") return (b.priceChange24h ?? -9999) - (a.priceChange24h ?? -9999);
    return (b.valueUsd || 0) - (a.valueUsd || 0);
  });

  if (!rows.length) {
    $("holdingsTableWrap").innerHTML = `<p class="muted-text" style="padding: 18px 4px;">No holdings match this filter.</p>`;
    return;
  }

  $("holdingsTableWrap").innerHTML = `
    <table class="holdings-table">
      <thead>
        <tr>
          <th>Token</th>
          <th>Consumer Safety</th>
          <th>Balance</th>
          <th>Live Price</th>
          <th>Real USD Value</th>
          <th>24h</th>
          <th>DEX Liquidity</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map((r) => {
            const delta = formatDelta(r.priceChange24h);
            const initials = escapeHtml((r.symbol || "??").slice(0, 2).toUpperCase());
            const avatar = r.imageUrl
              ? `<img class="token-avatar" src="${escapeHtml(r.imageUrl)}" alt="" loading="lazy" onerror="this.style.display='none'" />`
              : `<span class="token-monogram" style="background:${monogramColor(r.mint)}">${initials}</span>`;
            const liqText = r.isNative
              ? "Native L1"
              : r.liquidityUsd > 0
              ? formatUsd(r.liquidityUsd, { compact: true })
              : "$0";

            return `
              <tr>
                <td>
                  <div class="token-cell">
                    ${avatar}
                    <div class="token-name-stack">
                      <strong>
                        ${escapeHtml(r.symbol)}
                        ${r.program === "token-2022" ? `<span class="tag-2022">Token-2022</span>` : ""}
                      </strong>
                      <small title="${escapeHtml(r.mint)}">${escapeHtml(r.name)}</small>
                    </div>
                  </div>
                </td>
                <td>
                  <span class="badge badge-${escapeHtml(r.safetyTone)}" title="${escapeHtml(r.reason)}">
                    ${escapeHtml(r.badge)}
                  </span>
                </td>
                <td class="mono">${escapeHtml(formatAmount(r.uiAmount))}</td>
                <td class="mono">${r.priceUsd ? formatUsd(r.priceUsd) : "—"}</td>
                <td class="mono"><strong>${r.valueUsd > 0 ? formatUsd(r.valueUsd) : "$0.00"}</strong></td>
                <td><span class="delta-pill ${delta.cls}">${delta.text}</span></td>
                <td class="mono">${escapeHtml(liqText)}</td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="mini-link js-token-xray" data-mint="${escapeHtml(r.mint)}">X-Ray</button>
                    <a class="mini-link" href="${escapeHtml(r.coingeckoUrl || r.geckoTerminalUrl)}" target="_blank" rel="noopener noreferrer">
                      ${r.coingeckoUrl ? "CG ↗" : "GT ↗"}
                    </a>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("")}
      </tbody>
    </table>
  `;

  $("holdingsTableWrap").querySelectorAll(".js-token-xray").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mint = btn.dataset.mint;
      $("tokenMintInput").value = mint;
      runSingleTokenCheck(mint);
      $("token-xray").scrollIntoView({ behavior: "smooth" });
    });
  });
}

function renderEmptyRentView(data) {
  const wrap = $("emptyRentWrap");
  wrap.classList.remove("hidden");
  const rent = data.reclaimableRent;

  if (!rent.emptyAccountCount) {
    wrap.innerHTML = `<p class="muted-text" style="padding: 16px 4px;">Zero empty token accounts detected — no idle SOL rent trapped in this wallet!</p>`;
    return;
  }

  wrap.innerHTML = `
    <div class="rent-banner">
      <div>
        <strong>${rent.emptyAccountCount} Empty SPL Token Accounts Locking ${rent.totalSol.toFixed(5)} SOL (${formatUsd(rent.totalUsd)})</strong>
        <p class="muted-text" style="margin-top:4px;">
          Every time you sell 100% of a Solana token, its empty Associated Token Account keeps ~0.002039 SOL in rent.
          Closing empty accounts in Phantom, Solflare, or Sol Incinerator returns 100% of this SOL back to your wallet!
        </p>
      </div>
      <span class="pill pill-emerald">Exact On-Chain Lamports Summed</span>
    </div>
    <div class="rent-list">
      ${rent.accounts
        .map(
          (a) => `
          <div class="rent-item">
            <div>
              <div class="mono" style="font-size:12.5px;font-weight:700;">${escapeHtml(a.account.slice(0, 6))}…${escapeHtml(a.account.slice(-6))}</div>
              <small class="muted-text">Mint: ${escapeHtml(a.mint.slice(0, 6))}…${escapeHtml(a.mint.slice(-4))} · ${escapeHtml(a.program)}</small>
            </div>
            <div style="text-align:right;">
              <strong class="mono" style="color:var(--emerald-dark);font-size:13px;">+${a.rentSol.toFixed(5)} SOL</strong>
              <div><small class="muted-text">${formatUsd(a.rentSol * data.summary.solPriceUsd)}</small></div>
            </div>
          </div>
        `
        )
        .join("")}
    </div>
    ${
      rent.emptyAccountCount > rent.accounts.length
        ? `<p class="muted-text" style="margin-top:12px;">Showing first ${rent.accounts.length} of ${rent.emptyAccountCount} empty rent accounts.</p>`
        : ""
    }
  `;
}

function renderNftsView(data) {
  const wrap = $("nftsWrap");
  wrap.classList.remove("hidden");
  if (!data.counts.nfts) {
    wrap.innerHTML = `<p class="muted-text" style="padding: 16px 4px;">No 1-of-1 NFTs (0-decimal supply=1) detected in this wallet.</p>`;
    return;
  }

  wrap.innerHTML = `
    <p class="muted-text" style="margin-bottom:12px;">
      Detected <strong>${data.counts.nfts}</strong> NFTs (separated cleanly so collectibles are never misclassified as zero-liquidity spam tokens).
    </p>
    <div class="rent-list">
      ${data.nftsPreview
        .map(
          (n) => `
          <div class="rent-item">
            <div>
              <div class="mono" style="font-size:12.5px;font-weight:700;">NFT Mint ${escapeHtml(n.mint.slice(0, 6))}…${escapeHtml(n.mint.slice(-6))}</div>
              <small class="muted-text">${escapeHtml(n.program)}</small>
            </div>
            <a class="mini-link" href="https://solscan.io/token/${encodeURIComponent(n.mint)}" target="_blank" rel="noopener noreferrer">Solscan ↗</a>
          </div>
        `
        )
        .join("")}
    </div>
  `;
}

/* ---------------- Live Solana Blink Studio ---------------- */
function updateBlinkStudio(mode, target) {
  state.blinkMode = mode;
  state.blinkTarget = target;

  const origin = window.location.origin;
  const endpoint =
    mode === "token"
      ? `${origin}/api/actions/token-check?mint=${encodeURIComponent(target)}`
      : `${origin}/api/actions/wallet-check?address=${encodeURIComponent(target)}`;

  const svgUrl =
    mode === "token"
      ? `${origin}/api/actions/card.svg?mint=${encodeURIComponent(target)}&t=${Date.now()}`
      : `${origin}/api/actions/card.svg?address=${encodeURIComponent(target)}&t=${Date.now()}`;

  $("blinkCardImg").src = svgUrl;
  $("blinkActionUrl").textContent = endpoint;
  $("blinkJsonOutput").classList.add("hidden");
}

async function inspectBlinkJson() {
  const out = $("blinkJsonOutput");
  const url = $("blinkActionUrl").textContent;
  out.classList.remove("hidden");
  out.textContent = "Fetching live Solana Action JSON…";
  try {
    const res = await fetch(url);
    const json = await res.json();
    out.textContent = JSON.stringify(
      {
        httpStatus: res.status,
        headers: {
          "X-Action-Version": res.headers.get("X-Action-Version"),
          "X-Blockchain-Ids": res.headers.get("X-Blockchain-Ids"),
        },
        body: json,
      },
      null,
      2
    );
  } catch (err) {
    out.textContent = `Error: ${err.message}`;
  }
}

async function testLiveBlinkPost() {
  const out = $("blinkJsonOutput");
  const url = $("blinkActionUrl").textContent;
  const payer = state.currentAddress || "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";
  out.classList.remove("hidden");
  out.textContent = "POSTing to Solana Actions endpoint to build a live Mainnet Memo transaction…";
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: payer }),
    });
    const json = await res.json();
    out.textContent = JSON.stringify(
      {
        httpStatus: res.status,
        verifiedSpec: Boolean(json.transaction && json.type === "transaction"),
        txByteLength: json.transaction ? Math.round((json.transaction.length * 3) / 4) : 0,
        message: json.message,
        transactionBase64Preview: json.transaction ? `${json.transaction.slice(0, 72)}…` : null,
      },
      null,
      2
    );
    if (res.ok && json.transaction) {
      showToast("Live Solana Blink transaction built & verified!");
    }
  } catch (err) {
    out.textContent = `Error: ${err.message}`;
  }
}

/* ---------------- Single Token X-Ray + Trending ---------------- */
async function runSingleTokenCheck(mint) {
  const trimmed = (mint || "").trim();
  if (!trimmed) return;

  const box = $("tokenXRayResult");
  box.classList.remove("hidden");
  box.innerHTML = `<div class="muted-text">Running live CoinGecko + GeckoTerminal safety X-Ray for <span class="mono">${escapeHtml(trimmed)}</span>…</div>`;

  try {
    const res = await fetch(`/api/token/${encodeURIComponent(trimmed)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

    const t = data.token;
    const delta = formatDelta(t.priceChange24h);
    const toneMap = { success: "badge-success", accent: "badge-accent", warning: "badge-warning", danger: "badge-danger" };

    box.innerHTML = `
      <div class="token-xray-grid">
        <div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
            ${t.imageUrl ? `<img class="token-avatar" src="${escapeHtml(t.imageUrl)}" alt="" />` : ""}
            <div>
              <strong style="font-size:18px;">${escapeHtml(t.symbol || "Unknown")}</strong>
              <div class="muted-text" style="margin:0;">${escapeHtml(t.name || trimmed.slice(0, 10) + "…")}</div>
            </div>
          </div>
          <span class="badge ${toneMap[data.safety.tone] || "badge-muted"}">
            Safety Grade ${escapeHtml(data.safety.grade)} · ${escapeHtml(data.safety.label)}
          </span>
        </div>

        <div>
          <span class="eyebrow">LIVE PRICE</span>
          <div style="font-size:22px;font-weight:800;" class="mono">${t.priceUsd ? formatUsd(t.priceUsd) : "Unpriced"}</div>
          <span class="delta-pill ${delta.cls}">${delta.text} 24h</span>
        </div>

        <div>
          <span class="eyebrow">DEX LIQUIDITY / 24H VOL</span>
          <div style="font-size:16px;font-weight:800;" class="mono">${formatUsd(t.liquidityUsd, { compact: true })}</div>
          <div class="muted-text" style="margin:2px 0 0;">Vol: ${formatUsd(t.volume24hUsd, { compact: true })}</div>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;">
          <button type="button" class="btn btn-primary btn-sm" id="loadTokenBlinkBtn">Load Token Blink Card</button>
          <a class="btn btn-outline btn-sm" href="${escapeHtml(t.coingeckoUrl || t.geckoTerminalUrl)}" target="_blank" rel="noopener noreferrer">
            Open on ${t.coingeckoUrl ? "CoinGecko" : "GeckoTerminal"} ↗
          </a>
        </div>
      </div>
      <p class="muted-text" style="margin-top:12px;">${escapeHtml(data.safety.note)}${t.topPool ? ` · Top Pool: ${escapeHtml(t.topPool.name)} (${escapeHtml(t.topPool.dex || "Solana DEX")})` : ""}</p>
    `;

    $("loadTokenBlinkBtn").addEventListener("click", () => {
      updateBlinkStudio("token", trimmed);
      $("blinkStudio").scrollIntoView({ behavior: "smooth" });
      showToast(`Loaded live Blink card for ${t.symbol || "token"}!`);
    });
  } catch (err) {
    box.innerHTML = `<div style="color:#be123c;font-weight:700;">${escapeHtml(err.message)}</div>`;
  }
}

async function loadTrending() {
  try {
    const res = await fetch("/api/trending");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const items = data.items || [];

    if (!items.length) {
      $("trendingGrid").innerHTML = `<div class="muted-text">Trending feed temporarily quiet — paste any SPL mint above.</div>`;
      return;
    }

    $("trendingGrid").innerHTML = items
      .map((t) => {
        const delta = formatDelta(t.change24h);
        return `
          <button type="button" class="trending-card" data-mint="${escapeHtml(t.mint)}">
            <div class="trending-top">
              <span class="trending-sym">
                ${t.imageUrl ? `<img src="${escapeHtml(t.imageUrl)}" alt="" loading="lazy" />` : ""}
                ${escapeHtml(t.symbol)}
              </span>
              <span class="delta-pill ${delta.cls}">${delta.text}</span>
            </div>
            <div class="mono" style="font-weight:800;font-size:15px;">${formatUsd(t.priceUsd)}</div>
            <div class="trending-meta">
              <span>Liq ${formatUsd(t.liquidityUsd, { compact: true })}</span>
              <span>Vol ${formatUsd(t.volume24hUsd, { compact: true })}</span>
            </div>
          </button>
        `;
      })
      .join("");

    $("trendingGrid").querySelectorAll(".trending-card").forEach((card) => {
      card.addEventListener("click", () => {
        const mint = card.dataset.mint;
        $("tokenMintInput").value = mint;
        runSingleTokenCheck(mint);
      });
    });
  } catch (err) {
    $("trendingGrid").innerHTML = `<div class="muted-text">Could not load trending pools right now (${escapeHtml(err.message)}).</div>`;
  }
}

/* ---------------- Event Wiring & Boot ---------------- */
function wireEvents() {
  $("walletForm").addEventListener("submit", (e) => {
    e.preventDefault();
    scanWallet($("walletInput").value);
  });

  $("copyAddrBtn").addEventListener("click", () => {
    if (state.currentAddress) copyText(state.currentAddress, "Wallet address copied!");
  });

  $("refreshWalletBtn").addEventListener("click", () => {
    if (state.currentAddress) scanWallet(state.currentAddress, { forceRefresh: true });
  });

  $("shareBlinkJumpBtn").addEventListener("click", () => {
    $("blinkStudio").scrollIntoView({ behavior: "smooth" });
  });

  $("filterLongTailBtn").addEventListener("click", () => {
    state.activeTab = "long_tail";
    renderCategoryTabs(state.walletData);
    renderActiveTabView();
    $("categoryTabs").scrollIntoView({ behavior: "smooth" });
  });

  $("filterRentBtn").addEventListener("click", () => {
    state.activeTab = "rent";
    renderCategoryTabs(state.walletData);
    renderActiveTabView();
    $("categoryTabs").scrollIntoView({ behavior: "smooth" });
  });

  $("filterSpamBtn").addEventListener("click", () => {
    state.activeTab = "spam";
    renderCategoryTabs(state.walletData);
    renderActiveTabView();
    $("categoryTabs").scrollIntoView({ behavior: "smooth" });
  });

  $("tokenFilterInput").addEventListener("input", (e) => {
    state.filterQuery = e.target.value;
    renderActiveTabView();
  });

  $("sortSelect").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderActiveTabView();
  });

  $("usdAmountInput").addEventListener("input", updateConverter);
  document.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("usdAmountInput").value = btn.dataset.usd;
      updateConverter();
    });
  });

  $("copyBlinkUrlBtn").addEventListener("click", () => {
    const endpoint = $("blinkActionUrl").textContent;
    copyText(`solana-action:${endpoint}`, "Copied solana-action: Blink URL!");
  });

  $("copyDialUrlBtn").addEventListener("click", () => {
    const endpoint = $("blinkActionUrl").textContent;
    copyText(`https://dial.to/?action=${encodeURIComponent(`solana-action:${endpoint}`)}`, "Copied dial.to Blink preview URL!");
  });

  $("toggleBlinkJsonBtn").addEventListener("click", inspectBlinkJson);
  $("testBlinkPostBtn").addEventListener("click", testLiveBlinkPost);

  $("tokenForm").addEventListener("submit", (e) => {
    e.preventDefault();
    runSingleTokenCheck($("tokenMintInput").value);
  });

  // Extension modal
  $("openExtModalBtn").addEventListener("click", () => $("extModal").classList.remove("hidden"));
  $("closeExtModalBtn").addEventListener("click", () => $("extModal").classList.add("hidden"));
  $("closeExtModalBtn2").addEventListener("click", () => $("extModal").classList.add("hidden"));
  $("extModal").addEventListener("click", (e) => {
    if (e.target === $("extModal")) $("extModal").classList.add("hidden");
  });
}

async function boot() {
  wireEvents();
  await Promise.all([loadMarket(), loadPresets()]);
  loadTrending();

  // Check if user opened a deep link (/wallet/:address or /token/:mint)
  const parts = window.location.pathname.split("/").filter(Boolean);
  if (parts[0] === "wallet" && parts[1]) {
    $("walletInput").value = parts[1];
    scanWallet(parts[1]);
  } else if (parts[0] === "token" && parts[1]) {
    $("tokenMintInput").value = parts[1];
    runSingleTokenCheck(parts[1]);
    if (state.presets[0]) {
      $("walletInput").value = state.presets[0].address;
      scanWallet(state.presets[0].address);
    }
  } else if (state.presets[0]) {
    // Immediately demonstrate live real Solana Mainnet data on first load!
    $("walletInput").value = state.presets[0].address;
    scanWallet(state.presets[0].address);
  }
}

boot();
