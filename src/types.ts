export type TokenStatus = "new" | "active" | "nearGraduation" | "graduated";

export interface Token {
  id: string;
  name: string;
  ticker: string;
  marketCap: number;        // USD (0 when the data source has no market data)
  volume24h: number;        // USD (0 when unavailable)
  priceChange24h: number;   // percent (0 when unavailable)
  uniqueTraders: number;
  launchedAt: number;       // unix ms
  graduationProgress: number; // 0..1 (0 when unavailable)
  status: TokenStatus;
  creatorId: string;
  holders: number;
  transfers: number;
  pair?: string; // what the coin was launched against, e.g. ETH, VIBEVIBE, NVDA
}

export interface CreatorTx {
  id: string;
  type: "create" | "graduate" | "buy" | "sell";
  tokenId: string;
  tokenTicker: string;
  amountUsd?: number;
  at: number; // unix ms
  hash: string;
}

export interface Creator {
  id: string;
  address: string;
  transactions: CreatorTx[];
}

export interface TokenSnapshot {
  tokens: Token[];
  creators: Creator[];
  updatedAt: number;
  isDemo: boolean;
  notice?: string;
  cursor?: string | null; // where the next page of older launches starts (live data only)
}

export interface DataProvider {
  getTokens(): Promise<TokenSnapshot>;
}

export type FilterKey = "all" | TokenStatus;

export type SizeMetric = "marketCap" | "volume24h" | "uniqueTraders" | "holders" | "transfers";
export type ColorMetric = "priceChange24h" | "graduationProgress" | "activity" | "holders";