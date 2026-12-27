/** Says so when the page itself breaks, so nobody presses a dead button. */
const ours = (text: string | undefined) => Boolean(text?.includes(location.origin));

function show() {
  if (document.querySelector("#broken")) return;
  const box = Object.assign(document.createElement("div"), { id: "broken", className: "notice wrap" });
  box.setAttribute("role", "alert");
  const text = Object.assign(document.createElement("p"), {
    textContent: "Part of this page stopped working. Reload it to go on. Your record keys and launches are kept in this browser",
  });
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Reload" });
  button.addEventListener("click", () => location.reload());
  box.append(text, button);
  document.querySelector("main")?.prepend(box);
}

export function watchForTrouble() {
  // Wallet extensions run in the page too. Their errors are not ours to report.
  addEventListener("error", ({ filename }) => ours(filename) && show());
  addEventListener("unhandledrejection", ({ reason }) => ours((reason as Error | undefined)?.stack) && show());
  // A page that was open during a deploy asks for files that are gone.
  addEventListener("vite:preloadError", show);
}
