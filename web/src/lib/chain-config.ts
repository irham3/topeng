/** BSC testnet, declared here so the bundle does not pull every chain viem knows. */
import { defineChain } from "viem";

export const bscTestnet = defineChain({
  id: 97,
  name: "BSC Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: ["https://bsc-testnet.publicnode.com", "https://bsc-testnet.drpc.org", "https://data-seed-prebsc-1-s1.bnbchain.org:8545"] } },
  blockExplorers: { default: { name: "BscScan", url: "https://testnet.bscscan.com" } },
});

/** Keeps events the default RPC has dropped. It answers for few blocks at a time and limits requests. */
export const ARCHIVE_RPC = "https://97.rpc.thirdweb.com";
export const ARCHIVE_SPAN = 1_000;
