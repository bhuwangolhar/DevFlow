/**
 * Removes things that look like secrets before text leaves the server. It recognises
 * common shapes only, so it lowers the risk and does not remove it.
 */
const REDACTED = '[REDACTED]';

const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  // Private key blocks, including one cut off before its end line.
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, REDACTED],
  // Keys with a recognisable prefix.
  [
    /\b(?:AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[0-9A-Za-z]{30,}|github_pat_\w{20,}|xox[abprs]-[0-9A-Za-z-]{10,}|sk-[0-9A-Za-z_-]{20,}|sk_(?:live|test)_[0-9A-Za-z]{16,}|npm_[0-9A-Za-z]{30,}|whsec_[0-9A-Za-z_-]{20,}|dfp_[0-9A-Za-z]{20,})/g,
    REDACTED,
  ],
  // JSON Web Tokens.
  [/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, REDACTED],
  [/\b(Bearer\s+)[\w.~+/-]{16,}=*/g, `$1${REDACTED}`],
  // The password inside a connection string.
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+@/gi, `$1${REDACTED}@`],
  // Lines in the style of a .env file, with or without a diff marker.
  [/^([+\- ]?(?:export )?[A-Z][A-Z0-9_]{2,}=)\S.*$/gm, `$1${REDACTED}`],
  // Quoted values given to a name that says it is secret.
  [
    /((?:password|passwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key)[\w-]{0,20}["']?\s{0,4}[:=]\s{0,4})(["'])[^"'\n]{4,}\2/gi,
    `$1$2${REDACTED}$2`,
  ],
];

export function redactSecrets(text: string): string {
  return RULES.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    text,
  );
}
