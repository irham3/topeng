import "./style.css";

import { BaseError, ContractFunctionRevertedError, type Address } from "viem";

import {
  createChain,
  injectedWallet,
  isLocal,
  loadDeployment,
  localWallets,
  type Chain,
  type Deployment,
  type HeldRecord,
  type Wallet,
} from "./chain.ts";
import { loadKeys, saveKey } from "./keys.ts";
import { newSecret, innerOf } from "./lib/record.ts";
import { maskMarkup, renderMasks } from "./masks.ts";
import { assemble, enter, startMotion } from "./motion.ts";
import { startObserver } from "./observer.ts";
import { startStory } from "./story.ts";
import { startTry } from "./try.ts";

const TREE_SIZE = 8;

function $<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`missing ${selector}`);
  return element;
}

const tokenSelect = $<HTMLSelectElement>("#token-select");
const walletSelect = $<HTMLSelectElement>("#wallet-select");
const recordSelect = $<HTMLSelectElement>("#record-select");
const steps = $<HTMLOListElement>("#steps");

let wallets: Wallet[] = [];
let held: HeldRecord[] = [];

function reason(error: unknown): string {
  if (error instanceof BaseError) {
    const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError && revert.data) return revert.data.errorName;
    return error.shortMessage;
  }
  return error instanceof Error ? error.message : String(error);
}

function step(text: string, state: "ok" | "error" = "ok"): void {
  const item = document.createElement("li");
  item.textContent = text;
  item.dataset.state = state;
  steps.append(item);
  enter(item);
}

/** Run one user action, ignoring repeat presses; the button stays focusable while it runs. */
async function run(
  button: HTMLButtonElement,
  action: () => Promise<void>,
  report: (message: string) => void,
): Promise<void> {
  if (button.ariaDisabled === "true") return;
  button.ariaDisabled = "true";
  try {
    await action();
  } catch (error) {
    report(reason(error));
  } finally {
    button.ariaDisabled = "false";
  }
}

const stepError = (message: string): void => {
  step(message, "error");
  steps.scrollIntoView({ block: "nearest" });
};

const say = (selector: string) => (message: string) => {
  $(selector).textContent = message;
};

const wallet = (): Wallet => {
  const chosen = wallets[walletSelect.selectedIndex];
  if (!chosen) throw new Error("Connect a wallet first.");
  return chosen;
};

const option = (value: string, label: string) => new Option(label, value);

const lockText = (seconds: number) =>
  seconds > 0 ? `Locked for ${Math.ceil(seconds / 3600)} more hours` : "Lock has ended";

async function showLaunch(chain: Chain, deployment: Deployment): Promise<void> {
  const card = $("#record");
  if (!tokenSelect.value) {
    card.hidden = true;
    return;
  }
  const launch = await chain.launch(tokenSelect.value as Address);
  $("#record-tier").textContent = String(launch.tier);
  $("#record-tier-label").textContent =
    launch.tier === 1 ? "earlier launch sold out its curve" : "earlier launches sold out their curve";
  $("#record-lock").textContent = lockText(launch.lockedFor);
  $("#record-set").textContent = launch.tier === 0 ? "No record shown" : String(launch.unused);
  $<HTMLButtonElement>("#buy").hidden = launch.graduated || !isLocal(deployment);
  $<HTMLButtonElement>("#settle").hidden = !launch.graduated || launch.settled;
  card.hidden = false;
  enter(card);
}

async function refresh(chain: Chain, deployment: Deployment, select?: Address): Promise<void> {
  const [tokens, records] = await Promise.all([chain.tokens(), chain.held(loadKeys())]);
  held = records;

  const chosen = select ?? (tokenSelect.value || tokens.at(-1)?.token);
  tokenSelect.replaceChildren(...tokens.map((t) => option(t.token, `${t.label} ${t.token.slice(0, 8)}…`)));
  if (chosen) tokenSelect.value = chosen;
  else tokenSelect.replaceChildren(option("", "No launches yet. Make the first one below."));

  recordSelect.replaceChildren(
    option("", "No record (first launch)"),
    ...held.map((record, i) => option(String(i), `Tier ${record.tier} record`)),
  );
  if (held.length > 0) recordSelect.value = "0";

  const list = $("#keys");
  list.replaceChildren(
    ...loadKeys().map((key) => {
      const item = document.createElement("li");
      const found = held.find((record) => record.secret === key);
      const label = document.createElement("span");
      label.textContent = found ? `Tier ${found.tier}, ready` : "Waiting to settle, or already used";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "Copy key";
      copy.setAttribute("aria-label", found ? `Copy the tier ${found.tier} key` : "Copy the pending or used key");
      copy.addEventListener("click", () => {
        navigator.clipboard.writeText(String(key)).then(
          () => (copy.textContent = "Copied"),
          () => (copy.textContent = "Copy failed"),
        );
      });
      item.append(label, copy);
      return item;
    }),
  );

  await showLaunch(chain, deployment);
}

async function launchToken(chain: Chain, deployment: Deployment): Promise<void> {
  steps.replaceChildren();
  const creator = wallet();
  const record = recordSelect.value === "" ? undefined : held[Number(recordSelect.value)];
  const name = $<HTMLInputElement>("#name").value.trim();
  const symbol = $<HTMLInputElement>("#symbol").value.trim();

  if (record && (await chain.unused(record.tier)) < deployment.minSet) {
    throw new Error(`Too few unused tier ${record.tier} records to hide among. Launch without a record for now.`);
  }

  // Saved before anything is sent, so a closed tab cannot lose the next record.
  const next = newSecret();
  saveKey(next);

  step("Creating the token on OpenFour…");
  const token = await chain.createToken(creator, name, symbol);
  step(`Token created: ${token}`);

  if (record) {
    step("Proving in your browser that you hold a record. This takes a few seconds…");
    const added = await chain.leaves();
    const started = performance.now();
    const { proveRecord } = await import("./lib/prove.ts");
    const proof = await proveRecord({
      secret: record.secret,
      tier: BigInt(record.tier),
      leaves: added.map((r) => r.leaf),
      nextSecret: next,
      token,
    });
    step(`Proof ready in ${((performance.now() - started) / 1000).toFixed(1)} s. Sending it…`);
    await chain.attachProven(creator, token, record.tier, proof);
    step(`Attached: tier ${record.tier}. Which record it was stays hidden.`);
  } else {
    await chain.attachFresh(creator, token, innerOf(next));
    step("Attached with no record. Sell out the curve to earn tier 1.");
  }
  await refresh(chain, deployment, token);
}

async function start(): Promise<void> {
  startMotion();
  startTry($("#try"));
  assemble($("#portrait"));
  startObserver($("#observer"));
  // Decoration loads after the page is usable.
  void import("./backdrop.ts").then(({ startBackdrop }) => {
    startBackdrop($(".hero"));
    startBackdrop($(".limits"), 0.45);
  });
  const stage = $("#stage");
  renderMasks($("#stage-tree"), TREE_SIZE);
  stage.querySelectorAll(".wallet").forEach((slot) => slot.insertAdjacentHTML("afterbegin", maskMarkup()));
  startStory(stage);

  const deployment = await loadDeployment();
  if (!deployment) {
    $("#network").textContent = "Not on a network yet";
    const notice = $("#setup");
    notice.textContent =
      "This hosted copy has no deployment, so launching and checking are off. The proof above is real. The whole flow runs as a local simulation: see the README in the source code.";
    notice.hidden = false;
    $("#chain-app").hidden = true;
    $(".actions a[href='#check']").hidden = true;
    return;
  }

  const local = isLocal(deployment);
  $("#network").textContent = local ? "Local simulation on a fork of BSC testnet" : "BSC testnet";
  if (local) {
    wallets = localWallets();
    if (deployment.demoKey) saveKey(BigInt(deployment.demoKey));
  } else {
    const connect = $<HTMLButtonElement>("#connect");
    connect.hidden = false;
    connect.addEventListener("click", () => {
      void run(
        connect,
        async () => {
          wallets = [await injectedWallet(deployment)];
          walletSelect.replaceChildren(...wallets.map((w) => option(w.address, w.label)));
        },
        stepError,
      );
    });
  }
  walletSelect.replaceChildren(...wallets.map((w) => option(w.address, w.label)));

  const chain = createChain(deployment);
  tokenSelect.addEventListener("change", () => void showLaunch(chain, deployment));
  $<HTMLFormElement>("#launch-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void run($<HTMLButtonElement>("#submit"), () => launchToken(chain, deployment), stepError);
  });
  for (const action of ["buy", "settle"] as const) {
    const button = $<HTMLButtonElement>(`#${action}`);
    button.addEventListener("click", () => {
      const note = say("#record-status");
      void run(
        button,
        async () => {
          note(action === "buy" ? "Buying…" : "Settling…");
          await chain[action](wallet(), tokenSelect.value as Address);
          await refresh(chain, deployment);
          note(action === "buy" ? "Bought from the curve." : "Settled. The next record is in the tree.");
        },
        note,
      );
    });
  }
  const input = $<HTMLInputElement>("#import-key");
  const importError = (message: string): void => {
    say("#import-error")(message);
    input.ariaInvalid = String(message !== "");
  };
  $<HTMLFormElement>("#import-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void run(
      $<HTMLButtonElement>("#import"),
      async () => {
        importError("");
        if (!/^\d{20,80}$/.test(input.value.trim())) throw new Error("A record key is a long number.");
        saveKey(BigInt(input.value.trim()));
        input.value = "";
        await refresh(chain, deployment);
      },
      importError,
    );
  });

  await refresh(chain, deployment);
}

start().catch((error: unknown) => {
  $("#network").textContent = "Chain unreachable";
  $("#chain-app").hidden = true;
  $(".actions a[href='#check']").hidden = true;
  const notice = $("#setup");
  notice.textContent = `Could not read the chain: ${reason(error)}`;
  notice.hidden = false;
  notice.scrollIntoView({ block: "center" });
});
