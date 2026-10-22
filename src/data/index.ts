import { mockProvider } from "./mockProvider";
import { liveProvider } from "./liveProvider";
import type { DataProvider } from "../types";

export const provider: DataProvider = {
  async getTokens() {
    const p = new URLSearchParams(window.location.search);

    // Test links and ?demo=1 always use the demo generator
    if (p.get("demo") === "1" || p.get("tokens") || p.get("fail")) {
      return mockProvider.getTokens();
    }

    try {
      return await liveProvider.getTokens();
    } catch (e) {
      console.warn("Live data failed, using demo data instead:", e);
      const demo = await mockProvider.getTokens();
      return { ...demo, notice: "Live testnet data unavailable, showing demo data" };
    }
  },
};