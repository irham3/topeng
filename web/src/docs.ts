import "@fontsource-variable/familjen-grotesk/wght.css";
import "@fontsource/commit-mono/latin-400.css";
import "./style.css";
import { loadDeployment } from "./deployment.ts";
import { $ } from "./ui.ts";

loadDeployment()
  .catch(() => null)
  .then((deployment) => {
    $("#open").textContent = deployment
      ? "Launches are open now"
      : "Launches from your own wallet are not open yet. Until then the page replays our testnet run, and the steps below are how it will work";
  });

for (const button of document.querySelectorAll<HTMLElement>("[data-copy]")) {
  button.addEventListener("click", () => {
    navigator.clipboard.writeText($("code", button.parentElement!).textContent).then(
      () => (button.textContent = "Copied"),
      () => (button.textContent = "Copy failed"),
    );
  });
}
