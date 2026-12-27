/** /app: check a token, make a sample proof, launch, and look after record keys. */
import "@fontsource-variable/familjen-grotesk/wght.css";
import "@fontsource/commit-mono/latin-400.css";
import "./style.css";
import "./app.css";
import type { LaunchCard, NoRecord, Reason, Shelf, Standing } from "./backend.ts";
import { isLocal, loadDeployment } from "./deployment.ts";
import { drawExample } from "./example.ts";
import { loadKeys } from "./keys.ts";
import { startKeys } from "./keys-view.ts";
import { once } from "./once.ts";
import { Plain } from "./plain.ts";
import { watchForTrouble } from "./recover.ts";
import { startOrder } from "./order.ts";
import { copyLink, short, startTable } from "./table.ts";
import { $ } from "./ui.ts";
import { startViews } from "./views.ts";
import { drawBar } from "./wallet-view.ts";

/** How often to look again while the wallet waits for test BNB. */
const LOOK_AGAIN = 8_000;
/** How often the token table is read again. */
const READ_AGAIN = 30_000;

const NOTHING: Shelf = { wallets: [], records: [], launches: [], keys: [] };
const savedKeys = () => loadKeys().map((secret) => ({ secret }));

/** Everything that reads a chain. It brings viem with it, so it loads after the page. */
async function openDesk() {
  const deployment = await loadDeployment();
  const [{ live, reason }, { publicDeployment }] = await Promise.all([import("./live.ts"), import("./lib/public.ts")]);
  const local = deployment !== null && isLocal(deployment);
  const mine = live(deployment ?? publicDeployment, deployment !== null);
  const { browser, importKey } = mine;

  let round = 0;
  let timer = 0;
  /** The wallet changed while a launch was running. */
  let late = false;
  /** The token the visitor asked for, by the form or by a link. */
  let asked: LaunchCard | undefined;

  const table = startTable(mine, { reason, changed: reload });
  const order = startOrder(mine, { reason, reload, finished: (outcome) => void catchUp(outcome) });
  const drawKeys = startKeys({ reason, importKey, reload });
  const drawTable = ({ launches, wallets }: Shelf, open?: string) => {
    const others = launches.filter(({ id }) => id !== asked?.id);
    const listed = launches.find(({ id }) => id === asked?.id);
    table.draw(asked ? [listed ?? asked, ...others] : launches, wallets[0]?.value ?? "", open ?? asked?.id);
  };

  const notice = (text: string) => {
    $("#notice-text").textContent = text;
    $("#notice").hidden = !text;
  };
  $("#notice-again").addEventListener("click", () => void reload());
  const bar = (standing: Standing) =>
    browser
      ? drawBar(standing, {
          done: () => reload(),
          failed: (error) => notice(reason(error)),
          disconnect: async () => {
            if (order.busy()) throw new Plain("Wait until this launch is finished, then disconnect");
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
    order.update();
    drawKeys(savedKeys(), local);
    table.clear();
  };
  /** The account changed while a launch ran, so how it ended is said above the new account's page. */
  async function catchUp(outcome: string) {
    if (!late) return;
    late = false;
    forget();
    await reload();
    notice(outcome);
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

  /** Says when the table was read, or that it is old. */
  async function readTable() {
    const turn = round;
    const fresh = $("#fresh");
    try {
      await table.look();
      if (turn === round) fresh.textContent = `Read from the chain at ${new Date().toLocaleTimeString("en-GB")}`;
    } catch (error) {
      console.warn(error);
      if (turn === round) fresh.textContent = "The chain did not answer everything. The page keeps trying";
    }
  }

  async function reload(token?: string) {
    const turn = ++round;
    clearTimeout(timer);
    try {
      const standing = (await browser?.standing()) ?? {};
      if (turn !== round) return;
      notice("");
      bar(standing);
      const { account, gate, fee } = standing;
      // A wallet that only lacks test BNB can still show its records.
      const ready = local || (Boolean(account) && (!gate || Boolean(gate.waiting)));
      if (!ready) {
        // Connecting must not wait for the chain, or fail with it.
        order.update({ shelf: NOTHING, gate });
        drawKeys(savedKeys(), false, gate);
      }
      const shelf = await mine.shelf();
      if (turn !== round) return;
      if (ready) {
        order.update({ shelf, gate, fee });
        drawKeys(shelf.keys, true);
      }
      drawTable(shelf, token);
      lookAgain(standing);
      await readTable();
    } catch (error) {
      if (turn === round) notice(reason(error));
    }
  }

  startSearch(async (address) => {
    asked = undefined;
    table.fold();
    drawMissing();
    const found = await mine.find(address);
    if ("why" in found) drawMissing(found);
    else asked = found;
    await reload();
    return found;
  }, reason);

  browser?.watch(() => {
    // A launch that is running keeps the account it started with.
    if (order.busy()) return void (late = true);
    forget();
    void reload();
  });
  $("#source").textContent = mine.source;
  drawKeys(savedKeys(), local);
  await reload();
  setInterval(() => {
    if (!document.hidden && !$("#view-check").hidden) void readTable();
  }, READ_AGAIN);
}

/** The answer for an address without a record. */
function drawMissing(answer?: NoRecord) {
  const box = $("#missing");
  box.hidden = !answer;
  if (!answer) return;
  const title = Object.assign(document.createElement("h3"), { textContent: `No record for ${short(answer.id)}` });
  const why = Object.assign(document.createElement("p"), { textContent: answer.why });
  const look = Object.assign(document.createElement("a"), { target: "_blank", rel: "noopener", textContent: "See the address on BscScan" });
  if (answer.url) look.href = answer.url;
  const acts = Object.assign(document.createElement("div"), { className: "acts" });
  acts.append(copyLink(answer.id), ...(answer.url ? [look] : []));
  box.replaceChildren(title, why, acts);
}

/** The token a visitor brings. It is in the address, so the answer survives a reload and can be sent to someone. */
function startSearch(find: (address: string) => Promise<LaunchCard | NoRecord>, reason: Reason) {
  const field = $<HTMLInputElement>("#token");
  const note = $("#token-note");
  const keep = (token: string) => history.replaceState(null, "", `?token=${encodeURIComponent(token)}${location.hash || "#check"}`);
  const look = () =>
    once(
      $("#token-go"),
      async () => {
        const address = field.value.trim();
        note.textContent = "Reading the chain";
        // The page address must never belong to an earlier answer.
        keep(address);
        const found = await find(address);
        keep(found.id);
        field.ariaInvalid = "false";
        note.textContent = "name" in found ? `${found.name} is open below` : "The answer is below";
      },
      (error) => {
        field.ariaInvalid = "true";
        note.textContent = reason(error);
      },
    );
  $<HTMLFormElement>("#token-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void look();
  });
  const linked = new URLSearchParams(location.search).get("token");
  if (linked) {
    field.value = linked;
    void look();
  }
}

watchForTrouble();
drawExample();
let proofStarted = false;
startViews((view) => {
  if (view !== "prove" || proofStarted) return;
  proofStarted = true;
  import("./prove-demo.ts")
    .then(({ startProof }) => startProof())
    .catch((error: unknown) => {
      console.error(error);
      $("#prove-text").textContent = "The proof could not be set up. Check your connection, then reload the page";
    });
});
openDesk().catch((error: unknown) => {
  console.error(error);
  $("#source").textContent = "The app could not start. Check your connection, then reload the page";
});
