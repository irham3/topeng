/** What this visitor wants to see, and when. */
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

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
