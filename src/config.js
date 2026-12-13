export const CONFIG = {
  PORT: Number(process.env.PORT || 3040),
  SOLANA_RPC_URL: process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
  SOLANA_FALLBACK_RPCS: (
    process.env.SOLANA_FALLBACK_RPCS ||
    "https://solana-rpc.publicnode.com"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  COINGECKO_API_KEY: process.env.COINGECKO_API_KEY || "",
  COINGECKO_API_TIER: (process.env.COINGECKO_API_TIER || "demo").toLowerCase(),
  PUBLIC_BASE_URL: (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, ""),
  DEFAULT_SCAN_LIMIT: Number(process.env.DEFAULT_SCAN_LIMIT || 60),
};

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const SOLANA_MAINNET_CAIP2 = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
export const LAMPORTS_PER_SOL = 1_000_000_000;
export const DEFAULT_ATA_RENT_LAMPORTS = 2_039_280; // ~0.00203928 SOL

// Verified real public Solana wallets for 1-click consumer demos (zero mock data)
export const DEMO_PRESETS = [
  {
    id: "starter",
    label: "Everyday Starter",
    subtitle: "Compact Wallet · USDC + Long-Tail + Empty Rent",
    address: "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg",
    badge: "Instant 100%",
  },
  {
    id: "rent-goldmine",
    label: "Rent Goldmine",
    subtitle: "220+ Empty Token Accounts · Reclaimable SOL!",
    address: "CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQq",
    badge: "Rent Reclaim",
  },
  {
    id: "toly",
    label: "toly.sol",
    subtitle: "Solana Co-Founder · Deep Long-Tail + Dust Mix",
    address: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
    badge: "Founder",
  },
  {
    id: "active-defi",
    label: "Active DeFi",
    subtitle: "Long-Tail Tokens + Verified DeFi + NFTs",
    address: "2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S",
    badge: "DeFi User",
  },
];

// Used strictly to prioritize enrichment order on mega-wallets with 500+ SPL accounts.
// All prices, metadata, and liquidity are fetched 100% live from CoinGecko / GeckoTerminal.
export const PRIORITY_ECOSYSTEM_MINTS = new Set([
  USDC_MINT,
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  SOL_MINT,
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", // ORCA
  "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", // RENDER
  "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux", // HNT
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // jitoSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", // INF
  "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ", // W
  "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6", // TNSR
  "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS", // KMNO
  "DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7", // DRIFT
  "2zMMhcVQEXDtdEjfvsFS7S7D5oUodfJHE8vd1gnBouau", // PENGU
  "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", // POPCAT
  "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", // MEW
  "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", // FARTCOIN
  "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", // TRUMP
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", // WETH
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", // WBTC
  "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", // cbBTC
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4", // JLP
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey", // MNDE
  "SRMuApVNdxXokk5GT7XD5cUUgXMBCoAz2LHeuAoKWRt", // SRM
  "ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx", // ATLAS
]);
