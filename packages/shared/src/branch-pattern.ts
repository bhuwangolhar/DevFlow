/**
 * "*" matches any run of characters, including "/". Written without a regular expression, so no
 * pattern can make matching take exponential time.
 */
export function matchesBranch(pattern: string, branch: string): boolean {
  const [first = '', ...rest] = pattern.split('*');
  if (rest.length === 0) return pattern === branch;
  const last = rest.pop() ?? '';
  if (!branch.startsWith(first)) return false;

  let position = first.length;
  for (const part of rest) {
    const found = branch.indexOf(part, position);
    if (found === -1) return false;
    position = found + part.length;
  }
  return branch.length - last.length >= position && branch.endsWith(last);
}
