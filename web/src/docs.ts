import "@fontsource-variable/familjen-grotesk/wght.css";
import "@fontsource/commit-mono/latin-400.css";
import "./style.css";
import { loadDeployment } from "./deployment.ts";
import { watchForTrouble } from "./recover.ts";
import { $, copies } from "./ui.ts";

watchForTrouble();

loadDeployment()
  .catch((error: unknown) => void console.warn("The host did not answer", error))
  .then((deployment) => {
    $("#open").textContent = deployment
      ? "Launches are open now"
      : "Launches from your own wallet are not open right now. You can check tokens and prepare a launch today, and the steps below are how it will work";
  });

for (const button of document.querySelectorAll<HTMLElement>("[data-copy]")) {
  copies(button, () => $("code", button.parentElement!).textContent);
}
