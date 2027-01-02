// Code is quoted text, not an instruction.
const CODE = /```[\s\S]*?```|`[^`\n]*`/g;
const CLOSING = /(?<![\w/-])(?:fixes|closes|resolves)\s+#([1-9]\d{0,8})(?![\w-])/gi;

/** Issue numbers named by "fixes #1", "closes #2" or "resolves #3", without duplicates. */
export function closingReferences(text: string): number[] {
  const numbers = [...text.replace(CODE, ' ').matchAll(CLOSING)].map((match) => Number(match[1]));
  return [...new Set(numbers)];
}
