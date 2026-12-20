/** The signature mark: identical carved masks, one per record that could be behind a launch. */
const MASK = `<svg viewBox="0 0 40 48" aria-hidden="true" focusable="false">
<path fill="#b3361f" d="M20 2C9 2 4 8 4 19c0 14 8 27 16 27s16-13 16-27C36 8 31 2 20 2Z"/>
<path fill="#c8992f" d="M6 13c4-7 8-9 14-9s10 2 14 9c-5-3-9-3-14 0-5-3-9-3-14 0Z"/>
<path fill="#f3eee4" d="M9 21c3-4 7-4 9 0-3 2-6 2-9 0Zm13 0c2-4 6-4 9 0-3 2-6 2-9 0Z"/>
<path fill="#201a15" d="M12.500 21a1.500 1.500 0 1 0 3 0 1.500 1.500 0 1 0-3 0Zm12 0a1.500 1.500 0 1 0 3 0 1.500 1.500 0 1 0-3 0ZM14 34c4 3 8 3 12 0-2 5-10 5-12 0Z"/>
</svg>`;

export function renderMasks(target: Element, count: number): void {
  target.innerHTML = MASK.repeat(count);
}
