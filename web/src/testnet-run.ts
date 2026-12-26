/** The run on public BSC testnet that `npm run testnet` recorded. Its OpenFour set is our own deployment. */
import run from "../../testnet/run.json" with { type: "json" };

const EXPLORER = "https://testnet.bscscan.com";

export { run };

/** A transaction of the launch that carried a proof. */
export function sent(step: string) {
  const found = run.transactions.find((t) => t.name === `Arjuna: ${step}`);
  if (!found) throw new Error(`The recorded run has no step "${step}"`);
  return { ...found, url: `${EXPLORER}/tx/${found.hash}` };
}

export const tokenUrl = (token: string) => `${EXPLORER}/token/${token}`;
