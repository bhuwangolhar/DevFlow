export type Segment =
  | { type: 'text'; value: string }
  | { type: 'mention'; value: string; login: string }
  | { type: 'reference'; value: string; number: number };

// A GitHub login (1-39 letters, digits, inner hyphens) or an issue number. The lookarounds
// reject emails, URL fragments, paths and words that merely contain @ or #.
const PATTERN =
  /(?<![\w/#@.&-])(?:@([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)|#([1-9]\d{0,8}))(?![\w-]|\.\w)/g;

export function splitAutolinks(text: string): Segment[] {
  const segments: Segment[] = [];
  let end = 0;
  for (const match of text.matchAll(PATTERN)) {
    const [value, login, number] = match;
    if (match.index > end) segments.push({ type: 'text', value: text.slice(end, match.index) });
    segments.push(
      login
        ? { type: 'mention', value, login }
        : { type: 'reference', value, number: Number(number) },
    );
    end = match.index + value.length;
  }
  if (end < text.length) segments.push({ type: 'text', value: text.slice(end) });
  return segments;
}
