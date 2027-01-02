import parseWithLibrary from 'parse-diff';

export const MAX_DIFF_CHARS = 1_500_000;
export const MAX_DIFF_FILES = 300;
export const MAX_PATCH_CHARS = 100_000;
export const MAX_PATCH_LINES = 2_000;

export type ChangeType = 'added' | 'modified' | 'deleted' | 'renamed';

export interface DiffFile {
  path: string;
  /** Set only for renames. */
  oldPath: string | null;
  changeType: ChangeType;
  isBinary: boolean;
  isTruncated: boolean;
  additions: number;
  deletions: number;
  /** This file's part of the raw diff, possibly cut short. */
  patch: string;
}

export interface DiffLine {
  type: 'add' | 'del' | 'context';
  oldLine: number | null;
  newLine: number | null;
  content: string;
  noNewline: boolean;
}

export interface Hunk {
  header: string;
  lines: DiffLine[];
}

export class DiffError extends Error {
  override name = 'DiffError';
}

interface Section {
  lines: string[];
  isGit: boolean;
  hasHunk: boolean;
  additions: number;
  deletions: number;
}

const HUNK = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/;

/**
 * Splits a unified diff into files. It follows each hunk's line counts, so a removed line such as
 * "--- a" is never mistaken for the start of the next file.
 */
function split(raw: string): Section[] {
  const lines = raw.replaceAll('\r\n', '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();

  const sections: Section[] = [];
  let current: Section | undefined;
  let oldLeft = 0;
  let newLeft = 0;
  const open = (isGit: boolean) => {
    current = { lines: [], isGit, hasHunk: false, additions: 0, deletions: 0 };
    sections.push(current);
  };

  for (const [index, line] of lines.entries()) {
    if (current && (oldLeft > 0 || newLeft > 0)) {
      if (line.startsWith('+')) {
        newLeft -= 1;
        current.additions += 1;
      } else if (line.startsWith('-')) {
        oldLeft -= 1;
        current.deletions += 1;
      } else if (line.startsWith(' ') || line === '') {
        oldLeft -= 1;
        newLeft -= 1;
      } else if (!line.startsWith('\\')) {
        throw new DiffError(`Unexpected line inside a hunk at line ${String(index + 1)}`);
      }
      current.lines.push(line);
      continue;
    }

    if (line.startsWith('diff --git ')) open(true);
    else if (
      line.startsWith('--- ') &&
      lines[index + 1]?.startsWith('+++ ') &&
      (!current || (!current.isGit && current.hasHunk))
    ) {
      open(false);
    }
    if (!current) continue; // Text before the first file, such as a commit message.

    const hunk = HUNK.exec(line);
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1);
      newLeft = Number(hunk[2] ?? 1);
      current.hasHunk = true;
    } else if (current.hasHunk && !line.startsWith('\\') && !line.startsWith('diff --git ')) {
      continue; // Trailing text after the last hunk, such as an email signature.
    }
    current.lines.push(line);
  }

  if (oldLeft > 0 || newLeft > 0) throw new DiffError('The diff ends in the middle of a hunk');
  return sections;
}

function truncate(lines: string[]) {
  let size = 0;
  let count = 0;
  for (const line of lines) {
    size += line.length + 1;
    if (count === MAX_PATCH_LINES || size > MAX_PATCH_CHARS) break;
    count += 1;
  }
  return { patch: lines.slice(0, count).join('\n'), isTruncated: count < lines.length };
}

function toFile(section: Section): DiffFile {
  const { patch, isTruncated } = truncate(section.lines);
  const header = section.lines.slice(0, 12);
  const has = (prefix: string) => header.some((line) => line.startsWith(prefix));
  const [parsed] = parseWithLibrary(patch);

  const renamed = has('rename from ');
  const added = has('new file mode') || parsed?.from === '/dev/null';
  const deleted = has('deleted file mode') || parsed?.to === '/dev/null';
  const path = deleted ? parsed?.from : parsed?.to;
  if (!path || path === '/dev/null') throw new DiffError('A file in the diff has no readable path');

  return {
    path,
    oldPath: renamed ? (parsed?.from ?? null) : null,
    changeType: renamed ? 'renamed' : added ? 'added' : deleted ? 'deleted' : 'modified',
    isBinary: has('Binary files ') || has('GIT binary patch'),
    isTruncated,
    additions: section.additions,
    deletions: section.deletions,
    patch,
  };
}

export function parseDiff(raw: string): DiffFile[] {
  if (raw.length > MAX_DIFF_CHARS) throw new DiffError('The diff is too large');
  const sections = split(raw);
  if (sections.length === 0) throw new DiffError('This does not look like a unified diff');
  if (sections.length > MAX_DIFF_FILES) {
    throw new DiffError(`A diff can change at most ${String(MAX_DIFF_FILES)} files`);
  }
  const files = sections.map(toFile);
  if (new Set(files.map((file) => file.path)).size !== files.length) {
    throw new DiffError('The same file appears twice in the diff');
  }
  return files;
}

/** Hunks with old and new line numbers, for the viewer and for anchoring comments. */
export function parsePatch(patch: string): Hunk[] {
  const [file] = parseWithLibrary(patch);
  return (file?.chunks ?? []).map((chunk) => {
    const lines: DiffLine[] = [];
    for (const change of chunk.changes) {
      // "\ No newline at end of file" describes the line before it.
      if (change.content.startsWith('\\')) {
        const previous = lines.at(-1);
        if (previous) previous.noNewline = true;
        continue;
      }
      const content = change.content.slice(1);
      lines.push(
        change.type === 'normal'
          ? {
              type: 'context',
              oldLine: change.ln1,
              newLine: change.ln2,
              content,
              noNewline: false,
            }
          : {
              type: change.type,
              oldLine: change.type === 'del' ? change.ln : null,
              newLine: change.type === 'add' ? change.ln : null,
              content,
              noNewline: false,
            },
      );
    }
    return { header: chunk.content, lines };
  });
}
