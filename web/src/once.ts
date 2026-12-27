/** Run one action at a time per button. It stays focusable while it runs. */
export async function once(button: HTMLElement, action: () => Promise<void>, failed: (error: unknown) => void) {
  if (button.ariaDisabled === "true") return;
  button.ariaDisabled = "true";
  try {
    await action();
  } catch (error) {
    failed(error);
  } finally {
    button.ariaDisabled = "false";
  }
}
