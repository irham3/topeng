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

/** Runs once, shortly before the element scrolls into view. */
export function near(element: Element, action: () => void) {
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      action();
    },
    { rootMargin: "700px" },
  );
  observer.observe(element);
}
