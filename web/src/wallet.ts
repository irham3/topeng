/** The visitor's own browser wallet: finding it, its network, and what it still needs before a launch. */
import { formatEther, getAddress, numberToHex, type Address, type EIP1193Provider } from "viem";

import type { Gate, Standing } from "./backend.ts";
import type { Wallet } from "./chain.ts";
import { loadDeployment } from "./deployment.ts";
import { waitingFor } from "./draft.ts";
import { bscTestnet } from "./lib/chain-config.ts";
import { orStop, Plain } from "./plain.ts";
import { read, write } from "./store.ts";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

const FAUCET = "https://www.bnbchain.org/en/testnet-faucet";
const MORE_FAUCETS = "https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/";
/** Gas of a launch, buying its curve and settling, from our testnet run. */
const LAUNCH_GAS = 7_500_000n;
/** Creating the token and attaching its record. */
const CREATE_GAS = 4_100_000n;
/** Attaching the record is all that is left of a launch that stopped halfway. */
const FINISH_GAS = 1_300_000n;
const UNKNOWN_CHAIN = 4902;
/** Set by Disconnect. Not every wallet can take its permission back, so the page remembers to look away. */
const LEFT = "topeng.disconnected";

/** Questions a wallet answers by itself. One that stays silent must not hold up the page. */
const quick = <T>(answer: Promise<T>): Promise<T> => orStop(AbortSignal.timeout(8_000), answer);

const codeOf = (error: unknown): unknown => {
  const { code, data } = (error ?? {}) as { code?: unknown; data?: { originalError?: { code?: unknown } } };
  return data?.originalError?.code ?? code;
};

/** Adds BSC testnet to the wallet when the wallet does not know it. */
async function useTestnet(provider: EIP1193Provider): Promise<void> {
  const chainId = numberToHex(bscTestnet.id);
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    if (codeOf(error) !== UNKNOWN_CHAIN) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: bscTestnet.name,
          nativeCurrency: bscTestnet.nativeCurrency,
          rpcUrls: bscTestnet.rpcUrls.default.http,
          blockExplorerUrls: [bscTestnet.blockExplorers.default.url],
        },
      ],
    });
  }
}

const walletLink = (): Gate =>
  matchMedia("(pointer: coarse)").matches
    ? {
        text: "This browser has no wallet. Open the page inside a wallet app",
        label: "Open in MetaMask",
        act: `https://metamask.app.link/dapp/${location.host}/app`,
      }
    : { text: "This browser has no wallet yet. Install one, then reload this page", label: "Get MetaMask", act: "https://metamask.io/download/" };

export interface Costs {
  balance: (address: Address) => Promise<bigint>;
  gasPrice: () => Promise<bigint>;
  /** What buying the whole curve takes, on top of gas. */
  budget: bigint;
}

/** The host is asked again, so the page does not have to be reloaded by hand. */
async function lookForOpening(): Promise<void> {
  if (!(await loadDeployment())) throw new Plain("Still not open. Your wallet and the name you typed stay here for next time");
  location.reload();
}

/** The account in use, and the one thing that stops it from launching, if any. */
export async function checkWallet(costs: Costs, open: boolean): Promise<Standing & { wallet?: Wallet }> {
  const provider = window.ethereum;
  if (!provider) return { gate: walletLink() };
  let connected: Address | undefined;
  let chainId: string;
  try {
    [connected] = read(LEFT) ? [] : await quick(provider.request({ method: "eth_accounts" }));
    chainId = await quick(provider.request({ method: "eth_chainId" }));
  } catch (error) {
    console.error(error);
    return { gate: { text: "Your wallet did not answer. Unlock it, then try again", label: "Try again", act: async () => {} } };
  }
  if (!connected) {
    const act = async () => {
      await provider.request({ method: "eth_requestAccounts" });
      write(LEFT, null);
    };
    return {
      gate: {
        text: "Connect the wallet you want to launch from. If you will show a record, use a new account, because buyers can see what this one launched before",
        textForKeys: "Connect a wallet to see which keys are ready, or to add a saved one",
        label: "Connect wallet",
        act,
      },
    };
  }
  const address = getAddress(connected);
  const label = `${address.slice(0, 6)}…${address.slice(-4)}`;
  if (Number(chainId) !== bscTestnet.id) {
    return {
      account: { label, network: "Another network" },
      gate: { text: "Your wallet is on another network. Topeng runs on BSC testnet", label: "Switch to BSC testnet", act: () => useTestnet(provider) },
    };
  }
  const wallet = { label, address, signer: address, provider };
  const [balance, gasPrice] = await Promise.all([costs.balance(address), costs.gasPrice()]);
  const account = { label, network: "BSC testnet", funds: `${Number(Number(formatEther(balance)).toFixed(4))} tBNB` };
  const unfinished = waitingFor(address).length > 0;
  const needed = unfinished ? FINISH_GAS * gasPrice : LAUNCH_GAS * gasPrice + costs.budget;
  const amount = Number(formatEther(needed)).toPrecision(1);
  const fee = Number(formatEther((unfinished ? FINISH_GAS : CREATE_GAS) * gasPrice)).toPrecision(1);
  if (!open) {
    const funds = balance >= needed ? "Your wallet is ready" : `Your wallet is connected. A launch will need about ${amount} tBNB`;
    return { account, wallet, gate: { text: `${funds}. Launches are not open right now`, label: "Check again", act: lookForOpening, waiting: true } };
  }
  if (balance >= needed) return { account, wallet, fee };
  return {
    account,
    wallet,
    gate: {
      text: `This wallet needs about ${amount} tBNB for fees. The official faucet is free, but asks for 0.002 BNB on BSC mainnet`,
      label: "Get test BNB",
      act: FAUCET,
      also: { label: "Other faucets", url: MORE_FAUCETS },
      waiting: true,
    },
  };
}

export async function leaveWallet(): Promise<void> {
  write(LEFT, 1);
  await window.ethereum
    ?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] })
    .catch((error: unknown) => console.info("This wallet keeps its permission, so the page looks away instead", error));
}

/** Calls back when the visitor changes account or network in the wallet. */
export function watchWallet(changed: () => void): void {
  window.ethereum?.on("accountsChanged", changed);
  window.ethereum?.on("chainChanged", changed);
}
