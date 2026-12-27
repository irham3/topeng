/** An error whose message is already written for the visitor. Every other message goes to the console. */
export class Plain extends Error {}

/** The transaction is over and changed nothing, so it may be sent again. */
export class Undone extends Plain {}

/** Gives up on a promise when the signal does. */
export function orStop<T>(signal: AbortSignal, promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason as Error);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}
