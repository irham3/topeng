/** BSC testnet, declared here so the bundle does not pull every chain viem knows. */
import { defineChain } from "viem";

export const bscTestnet = defineChain({
  id: 97,
  name: "BSC Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: ["https://bsc-testnet.publicnode.com"] } },
});
