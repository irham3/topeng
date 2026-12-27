/** /app: check a token, make a sample proof, launch, and look after record keys. */
import "@fontsource-variable/familjen-grotesk/wght.css";
import "@fontsource/commit-mono/latin-400.css";
import "./style.css";
import "./app.css";
import type { Backend, Shelf, Standing } from "./backend.ts";
import { isLocal, loadDeployment } from "./deployment.ts";
import { loadKeys } from "./keys.ts";
import { startKeys } from "./keys-view.ts";
import { startOrder } from "./order.ts";
import { startTable } from "./table.ts";
import { $ } from "./ui.ts";
import { startViews } from "./views.ts";
import { drawBar } from "./wallet-view.ts";

/** How often to look again while the wallet waits for test BNB. */
const LOOK_AGAIN = 8_000;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const NOTHING: Shelf = { wallets: [], records: [], launches: [], keys: [] };
const savedKeys = () => loadKeys().map((secret) => ({ secret }));

/** Everything that reads a chain. It brings viem with it, so it loads after the page. */
async function openDesk() {
  const deployment = await loadDeployment();
  const [{ live, reason }, { publicDeployment }] = await Promise.all([import("./live.ts"), import("./lib/public.ts")]);
  const local = deployment !== null && isLocal(deployment);
  const mine = live(deployment ?? publicDeployment, deployment !== null);
  const { browser, importKey } = mine.chain!;
  const replay = local ? undefined : (await import("./recorded.ts")).recorded;
  const closed: Backend[] = replay ? [{ ...replay, mode: `${replay.mode}. Launching from your own wallet is not open yet` }] : [];
  const ways = deployment ? [mine, ...(replay ? [replay] : [])] : closed;
  /** Without open launches the table keeps to the tokens of our own run. */
  const shop = deployment ? mine : replay!;

  let round = 0;
  let timer = 0;
  /** The wallet changed while a launch was running. */
  let late = false;

  const table = startTable(shop, reason, reload);
  const order = startOrder(ways, { reason, reload, finished: () => void catchUp() });
  const drawKeys = startKeys({ reason, importKey, reload });
  const notice = (text: string) => {
    $("#notice").textContent = text;
    $("#notice").hidden = !text;
  };
  const bar = (standing: Standing) =>
    browser
      ? drawBar(standing, {
          done: reload,
          failed: (error) => notice(reason(error)),
          disconnect: async () => {
            if (order.busy()) throw new Error("Wait until this launch is finished, then disconnect");
            await browser.disconnect();
            forget();
            await reload();
          },
        })
      : ($("#wallet").textContent = "Local fork, demo wallets");

  /** The previous account's data leaves the screen before the next one is read. */
  const forget = () => {
    round++;
    clearTimeout(timer);
    notice("");
    order.update(mine);
    drawKeys(savedKeys(), local);
    if (deployment) table.draw([], "");
  };
  async function catchUp() {
    if (!late) return;
    late = false;
    forget();
    await reload();
  }

  /** Only the balance is read again, so nothing the visitor typed or opened moves. */
  function lookAgain({ gate }: Standing) {
    if (!deployment || !gate?.waiting) return;
    timer = window.setTimeout(() => {
      const turn = round;
      browser!.standing().then(
        (standing) => {
          if (turn !== round) return;
          if (standing.gate?.waiting) {
            bar(standing);
            lookAgain(standing);
          } else void reload();
        },
        () => turn === round && lookAgain({ gate }),
      );
    }, LOOK_AGAIN);
  }

  async function reload(token?: string) {
    const turn = ++round;
    clearTimeout(timer);
    try {
      const standing = (await browser?.standing()) ?? {};
      if (turn !== round) return;
      notice("");
      bar(standing);
      const { account, gate } = standing;
      // A wallet that only lacks test BNB can still show its records.
      const ready = local || (Boolean(account) && (!gate || Boolean(gate.waiting)));
      if (!ready) {
        // Connecting must not wait for the chain, or fail with it.
        order.update(mine, { shelf: NOTHING, gate });
        drawKeys(savedKeys(), false, gate);
        if (!deployment) return;
      }
      const shelf = await mine.shelf();
      if (turn !== round) return;
      if (ready) {
        order.update(mine, { shelf, gate });
        drawKeys(shelf.keys, true);
      }
      if (deployment) table.draw(shelf.launches, shelf.wallets[0]?.value ?? "", token);
      lookAgain(standing);
    } catch (error) {
      if (turn === round) notice(`The chain could not be read: ${reason(error)}. Reload the page to try again`);
    }
  }

  browser?.watch(() => {
    // A launch that is running keeps the account it started with.
    if (order.busy()) return void (late = true);
    forget();
    void reload();
  });
  $("#source").textContent = shop.source;
  drawKeys(savedKeys(), local);
  if (replay) {
    const shelf = await replay.shelf();
    order.update(ways.at(-1)!, { shelf });
    if (!deployment) table.draw(shelf.launches, "");
  }
  await reload();
}

let proofStarted = false;
startViews((view) => {
  if (view !== "prove" || proofStarted) return;
  proofStarted = true;
  import("./prove-demo.ts")
    .then(({ startProof }) => startProof())
    .catch((error: unknown) => ($("#prove-text").textContent = `The proof could not be set up: ${message(error)}. Reload the page to try again`));
});
openDesk().catch((error: unknown) => ($("#source").textContent = `The chain could not be read: ${message(error)}. Reload the page to try again`));
