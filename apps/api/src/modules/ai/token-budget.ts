import { estimateTokens } from './llm-provider';

export interface DiffFile {
  path: string;
  changeType: string;
  isBinary: boolean;
  patch: string;
}

export interface SkippedFile {
  path: string;
  reason: 'binary' | 'generated' | 'empty' | 'over budget';
}

const GENERATED = [
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|go\.sum|poetry\.lock)$/,
  /\.min\.(js|css)$/,
  /\.(map|snap)$/,
  /(^|\/)(dist|build|vendor|node_modules)\//,
  /(^|\/)migrations\/meta\//,
];

/** One file may use at most this much, so a large one cannot crowd out the rest. */
const MAX_FILE_TOKENS = 2_000;
/** Less than this is too little to be worth showing. */
const MIN_FILE_TOKENS = 50;
export const CUT_MARKER = '\n[cut: the rest of this file is not shown]';

/** Lower comes first: source, then tests, then configuration, then documents. */
function priority(path: string): number {
  if (/\.(md|mdx|txt)$/.test(path)) return 3;
  if (/\.(json|ya?ml|toml|ini|lock)$/.test(path)) return 2;
  if (/\.(test|spec)\.|(^|\/)(tests?|__tests__)\//.test(path)) return 1;
  return 0;
}

/** Same input, same output: ties are broken by path. */
export function fitToBudget(files: readonly DiffFile[], budgetTokens: number) {
  const included: DiffFile[] = [];
  const skipped: SkippedFile[] = [];
  let remaining = budgetTokens;

  const ordered = [...files].sort(
    (a, b) => priority(a.path) - priority(b.path) || (a.path < b.path ? -1 : 1),
  );
  for (const file of ordered) {
    const skip = (reason: SkippedFile['reason']) => skipped.push({ path: file.path, reason });
    if (file.isBinary) skip('binary');
    else if (GENERATED.some((pattern) => pattern.test(file.path))) skip('generated');
    else if (file.patch.trim() === '') skip('empty');
    else if (remaining < MIN_FILE_TOKENS) skip('over budget');
    else {
      const limit = Math.min(remaining, MAX_FILE_TOKENS);
      const fits = estimateTokens(file.patch) <= limit;
      const patch = fits
        ? file.patch
        : file.patch.slice(0, limit * 4 - CUT_MARKER.length) + CUT_MARKER;
      remaining -= estimateTokens(patch);
      included.push({ ...file, patch });
    }
  }
  return { included, skipped };
}
