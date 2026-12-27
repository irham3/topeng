/** BSC testnet, declared here so the bundle does not pull every chain viem knows. */
import { defineChain } from "viem";

export const bscTestnet = defineChain({
  id: 97,
  name: "BSC Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: ["https://bsc-testnet.publicnode.com", "https://bsc-prebsc-dataseed.bnbchain.org", "https://bsc-testnet.drpc.org"] } },
  blockExplorers: { default: { name: "BscScan", url: "https://testnet.bscscan.com" } },
});

/** Keeps events that the default RPC drops after about an hour, and answers for 5,000 blocks at a time. */
export const ARCHIVE_RPC = "https://bsc-prebsc-dataseed.bnbchain.org";
