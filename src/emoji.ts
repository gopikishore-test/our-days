/**
 * Returns the first emoji found in `text` (including multi-part ones like 👨‍👩‍👧, 👍🏽 or flags), or ''.
 * Written by hand so it behaves the same on every JS engine.
 */
export function firstEmoji(text: string): string {
  const cps = Array.from((text || '').trim());
  const cp = (i: number) => cps[i].codePointAt(0)!;
  const isRegional = (c: number) => c >= 0x1f1e6 && c <= 0x1f1ff;

  let i = 0;
  while (i < cps.length) {
    const c = cp(i);
    const keycap = /[0-9#*]/.test(cps[i]) && (cp(i + 1 < cps.length ? i + 1 : i) === 0x20e3 || cp(i + 1 < cps.length ? i + 1 : i) === 0xfe0f);
    if (c >= 0x2190 || keycap) break; // symbols, dingbats and everything in the emoji planes
    i++;
  }
  if (i >= cps.length) return '';

  let end = i + 1;
  if (isRegional(cp(i)) && end < cps.length && isRegional(cp(end))) end++; // flag
  while (end < cps.length) {
    const c = cp(end);
    if (c === 0xfe0f || c === 0x20e3 || (c >= 0x1f3fb && c <= 0x1f3ff) || (c >= 0xe0020 && c <= 0xe007f)) end++;
    else if (c === 0x200d && end + 1 < cps.length) end += 2; // zero-width joiner + next part
    else break;
  }
  return cps.slice(i, end).join('');
}
