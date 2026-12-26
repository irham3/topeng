/** What this browser can and wants to show. Kept free of three.js so the first paint stays light. */
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function webgl(): boolean {
  if (new URLSearchParams(location.search).has("still")) return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/** Runs once, shortly before any of the elements scrolls into view. A jump can skip the first ones. */
export function near(elements: Iterable<Element>, action: () => void) {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      action();
    },
    { rootMargin: "700px" },
  );
  for (const element of elements) observer.observe(element);
}
