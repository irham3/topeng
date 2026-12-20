/**
 * The crowd: identical masks, one per record that could be behind a launch.
 * Same outline as the logo, but whole. A launch splits one off; see `docs/brand`.
 */
export const FACE = "M128 16C62 18 28 56 28 112C28 180 76 236 128 240C180 236 228 180 228 112C228 56 194 18 128 16Z";
export const EYES = "M56 108C68 90 96 90 108 108C94 118 70 118 56 108ZM148 108C160 90 188 90 200 108C186 118 162 118 148 108Z";
const MASK = `<svg viewBox="0 0 256 256" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="${FACE}${EYES}"/></svg>`;

export function renderMasks(target: Element, count: number): void {
  target.innerHTML = MASK.repeat(count);
}

export const maskMarkup = (): string => MASK;
