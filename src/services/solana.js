import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  CONFIG,
  DEFAULT_ATA_RENT_LAMPORTS,
  LAMPORTS_PER_SOL,
  MEMO_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "../config.js";
import { cache } from "../cache.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function validateSolanaAddress(address) {
  if (!address || typeof address !== "string") return null;
  const trimmed = address.trim();
  try {
    const pk = new PublicKey(trimmed);
    return pk.toBase58();
  } catch {
    return null;
  }
}

async function rawRpcFetch(rpcUrl, method, params, timeoutMs = 15000) {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method,
      params,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (res.status === 429) {
    const err = new Error(`Solana RPC rate-limited (429) on ${rpcUrl}`);
    err.status = 429;
    throw err;
  }

  if (!res.ok) {
    const err = new Error(`Solana RPC HTTP ${res.status} on ${rpcUrl}`);
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  if (json.error) {
    const err = new Error(`Solana RPC error (${json.error.code}): ${json.error.message}`);
    err.rpcCode = json.error.code;
    if (json.error.code === 429 || /too many requests/i.test(json.error.message || "")) {
      err.status = 429;
    }
    throw err;
  }

  return json.result;
}

/**
 * Resilient Solana JSON-RPC caller with retry & fallback support.
 * Note: getTokenAccountsByOwner stays on primary RPC (many public fallbacks disable heavy program scans).
 */
export async function solanaRpc(method, params, { allowFallback = true, retries = 2 } = {}) {
  const endpoints = allowFallback
    ? [CONFIG.SOLANA_RPC_URL, ...CONFIG.SOLANA_FALLBACK_RPCS]
    : [CONFIG.SOLANA_RPC_URL];

  let lastErr;
  for (let epIdx = 0; epIdx < endpoints.length; epIdx++) {
    const rpcUrl = endpoints[epIdx];
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await rawRpcFetch(rpcUrl, method, params);
      } catch (err) {
        lastErr = err;
        if (err.status === 429 && attempt < retries) {
          await sleep(800 * (attempt + 1));
          continue;
        }
        if (attempt < retries && !allowFallback) {
          await sleep(600 * (attempt + 1));
          continue;
        }
        break; // move to next fallback endpoint if available
      }
    }
  }
  throw lastErr;
}

/**
 * Reads live SOL balance + all SPL Token & Token-2022 accounts for any Solana wallet.
 */
export async function getWalletOnChainState(address, { forceRefresh = false } = {}) {
  const validAddr = validateSolanaAddress(address);
  if (!validAddr) {
    throw new Error("Invalid Solana wallet address (expected valid base58 public key).");
  }

  return cache.getOrFetch(
    `sol:wallet:${validAddr}`,
    90_000,
    async () => {
      // Fetch SOL balance and classic SPL token accounts first
      const [balanceRes, splRes] = await Promise.all([
        solanaRpc("getBalance", [validAddr, { commitment: "confirmed" }], { allowFallback: true }),
        solanaRpc(
          "getTokenAccountsByOwner",
          [validAddr, { programId: TOKEN_PROGRAM_ID }, { encoding: "jsonParsed", commitment: "confirmed" }],
          { allowFallback: false, retries: 3 }
        ),
      ]);

      // Small breath before Token-2022 query so public mainnet RPC doesn't burst-429
      await sleep(220);
      let spl2022Value = [];
      let token2022Warning = null;
      try {
        const spl2022Res = await solanaRpc(
          "getTokenAccountsByOwner",
          [validAddr, { programId: TOKEN_2022_PROGRAM_ID }, { encoding: "jsonParsed", commitment: "confirmed" }],
          { allowFallback: false, retries: 2 }
        );
        spl2022Value = spl2022Res?.value || [];
      } catch (err) {
        token2022Warning = `Token-2022 scan skipped due to RPC throttle: ${err.message}`;
      }

      const solLamports = Number(balanceRes?.value || 0);
      const solBalance = solLamports / LAMPORTS_PER_SOL;

      const taggedAccounts = [
        ...(splRes?.value || []).map((a) => ({ raw: a, program: "spl-token" })),
        ...spl2022Value.map((a) => ({ raw: a, program: "token-2022" })),
      ];

      const fungibleMap = new Map();
      const emptyAccounts = [];
      const nfts = [];

      for (const { raw, program } of taggedAccounts) {
        const parsedInfo = raw?.account?.data?.parsed?.info;
        if (!parsedInfo) continue;

        const mint = parsedInfo.mint;
        const tokenAmount = parsedInfo.tokenAmount || {};
        const decimals = Number(tokenAmount.decimals ?? 0);
        const uiAmount = Number(tokenAmount.uiAmount ?? Number(tokenAmount.uiAmountString || 0));
        const rawAmountStr = String(tokenAmount.amount || "0");
        const rentLamports = Number(raw?.account?.lamports || DEFAULT_ATA_RENT_LAMPORTS);
        const accountPubkey = raw.pubkey;
        const isFrozen = parsedInfo.state === "frozen";

        if (rawAmountStr === "0" || uiAmount === 0) {
          emptyAccounts.push({
            account: accountPubkey,
            mint,
            program,
            rentLamports,
            rentSol: rentLamports / LAMPORTS_PER_SOL,
            isFrozen,
          });
          continue;
        }

        // Standard 1-of-1 NFT heuristic (decimals = 0, raw amount = 1)
        if (decimals === 0 && rawAmountStr === "1") {
          nfts.push({
            account: accountPubkey,
            mint,
            program,
            rentLamports,
          });
          continue;
        }

        const existing = fungibleMap.get(mint);
        if (existing) {
          existing.uiAmount += uiAmount;
          existing.rentLamports += rentLamports;
          existing.accounts.push({ account: accountPubkey, uiAmount, rentLamports, isFrozen });
        } else {
          fungibleMap.set(mint, {
            mint,
            uiAmount,
            decimals,
            program,
            rentLamports,
            isFrozen,
            accounts: [{ account: accountPubkey, uiAmount, rentLamports, isFrozen }],
          });
        }
      }

      const totalRentLamports = emptyAccounts.reduce((sum, a) => sum + a.rentLamports, 0);

      return {
        address: validAddr,
        solLamports,
        solBalance,
        fungibleHoldings: Array.from(fungibleMap.values()),
        emptyAccounts,
        nfts,
        reclaimableRentLamports: totalRentLamports,
        reclaimableRentSol: totalRentLamports / LAMPORTS_PER_SOL,
        totalTokenAccounts: taggedAccounts.length,
        token2022Warning,
        rpcSource: CONFIG.SOLANA_RPC_URL,
        fetchedAt: new Date().toISOString(),
      };
    },
    { forceRefresh }
  );
}

/**
 * Live Solana Mainnet transaction fees via getRecentPrioritizationFees
 */
export async function getLiveSolanaFees({ forceRefresh = false } = {}) {
  return cache.getOrFetch(
    "sol:network-fees",
    45_000,
    async () => {
      const fees = await solanaRpc("getRecentPrioritizationFees", [], { allowFallback: true });
      const nonZero = (fees || [])
        .map((f) => Number(f.prioritizationFee || 0))
        .filter((v) => Number.isFinite(v))
        .sort((a, b) => a - b);

      const pickPercentile = (arr, p) => {
        if (!arr.length) return 0;
        const idx = Math.min(arr.length - 1, Math.floor(arr.length * p));
        return arr[idx];
      };

      const medianMicroLamports = pickPercentile(nonZero, 0.5);
      const fastMicroLamports = pickPercentile(nonZero, 0.75);
      const latestSlot = fees?.length ? fees[fees.length - 1].slot : null;

      // Standard transfer: 1 signature = 5,000 lamports base fee
      const standardTransferLamports = 5_000;
      // Typical DEX swap uses ~200,000 compute units; priority fee = (microLamports * CU) / 1e6 lamports
      const swapComputeUnits = 200_000;
      const fastPriorityLamports = Math.ceil((Math.max(fastMicroLamports, 5_000) * swapComputeUnits) / 1_000_000);
      const fastSwapLamports = standardTransferLamports + fastPriorityLamports;

      return {
        latestSlot,
        sampleCount: nonZero.length,
        baseFeeLamports: standardTransferLamports,
        standardTransferSol: standardTransferLamports / LAMPORTS_PER_SOL,
        medianPriorityMicroLamports: medianMicroLamports,
        fastPriorityMicroLamports: fastMicroLamports,
        fastSwapLamports,
        fastSwapSol: fastSwapLamports / LAMPORTS_PER_SOL,
        newTokenAccountRentLamports: DEFAULT_ATA_RENT_LAMPORTS,
        newTokenAccountRentSol: DEFAULT_ATA_RENT_LAMPORTS / LAMPORTS_PER_SOL,
        fetchedAt: new Date().toISOString(),
      };
    },
    { forceRefresh }
  );
}

/**
 * Build a real, spec-compliant unsigned Solana Mainnet Memo transaction for Solana Actions / Blinks.
 * Zero SOL transfer — records a lightweight, verifiable CoinGecko X-Ray proof on Solana!
 */
export async function buildBlinkMemoTransaction(payerAddress, memoText) {
  const validPayer = validateSolanaAddress(payerAddress);
  if (!validPayer) {
    throw new Error("Invalid payer account public key in Solana Action POST body.");
  }

  const blockhashRes = await solanaRpc(
    "getLatestBlockhash",
    [{ commitment: "confirmed" }],
    { allowFallback: true }
  );
  const blockhash = blockhashRes?.value?.blockhash;
  if (!blockhash) {
    throw new Error("Failed to fetch live recent blockhash from Solana Mainnet RPC.");
  }

  const payerPubkey = new PublicKey(validPayer);
  const memoProgramPubkey = new PublicKey(MEMO_PROGRAM_ID);

  const tx = new Transaction({
    feePayer: payerPubkey,
    recentBlockhash: blockhash,
  });

  tx.add(
    new TransactionInstruction({
      keys: [{ pubkey: payerPubkey, isSigner: true, isWritable: true }],
      programId: memoProgramPubkey,
      data: Buffer.from(memoText.slice(0, 480), "utf8"),
    })
  );

  const serialized = tx.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  return {
    transaction: serialized.toString("base64"),
    blockhash,
    payer: validPayer,
    memo: memoText.slice(0, 480),
  };
}
