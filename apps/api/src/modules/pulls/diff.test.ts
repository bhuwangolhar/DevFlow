import { DiffError, MAX_PATCH_LINES, parseDiff, parsePatch } from '@devflow/shared';
import { describe, expect, it } from 'vitest';
import { FIXTURES } from './diff-fixtures';

const only = (raw: string) => {
  const [file, ...rest] = parseDiff(raw);
  if (!file || rest.length > 0) throw new Error('expected one file');
  return file;
};

describe('parseDiff', () => {
  it('reads a pure rename', () => {
    expect(only(FIXTURES.rename)).toMatchObject({
      path: 'src/new-name.ts',
      oldPath: 'src/old-name.ts',
      changeType: 'renamed',
      additions: 0,
      deletions: 0,
    });
  });

  it('flags a binary file', () => {
    expect(only(FIXTURES.binary)).toMatchObject({ path: 'logo.png', isBinary: true });
  });

  it('does not count the no-newline marker as a line', () => {
    const file = only(FIXTURES.noNewline);
    expect(file).toMatchObject({ additions: 1, deletions: 1 });
    expect(parsePatch(file.patch)[0]?.lines).toEqual([
      { type: 'del', oldLine: 1, newLine: null, content: 'old', noNewline: true },
      { type: 'add', oldLine: null, newLine: 1, content: 'new', noNewline: true },
    ]);
  });

  it('reads several files, with added, deleted and dash-like lines', () => {
    const files = parseDiff(FIXTURES.several);
    expect(files.map((f) => [f.path, f.changeType, f.additions, f.deletions])).toEqual([
      ['notes.md', 'modified', 1, 1],
      ['added.txt', 'added', 2, 0],
      ['gone.txt', 'deleted', 0, 1],
    ]);
  });

  it('numbers context, removed and added lines', () => {
    const [hunk] = parsePatch(parseDiff(FIXTURES.context)[0]?.patch ?? '');
    expect(hunk?.lines.map((line) => [line.type, line.oldLine, line.newLine])).toEqual([
      ['context', 10, 10],
      ['del', 11, null],
      ['add', null, 11],
      ['add', null, 12],
      ['context', 12, 13],
    ]);
  });

  it('accepts a plain diff without git headers, and Windows line endings', () => {
    expect(only(FIXTURES.plain.replaceAll('\n', '\r\n'))).toMatchObject({
      path: 'plain.txt',
      additions: 1,
      deletions: 1,
    });
  });

  it('truncates a huge file but keeps full counts', () => {
    const size = MAX_PATCH_LINES + 500;
    const raw = `diff --git a/big b/big\n--- a/big\n+++ b/big\n@@ -0,0 +1,${String(size)} @@\n${'+x\n'.repeat(size)}`;
    const file = only(raw);
    expect(file).toMatchObject({ isTruncated: true, additions: size });
    expect(file.patch.split('\n')).toHaveLength(MAX_PATCH_LINES);
    expect(parsePatch(file.patch)[0]?.lines.length).toBeGreaterThan(1900);
  });

  it.each([
    ['plain text', 'hello'],
    ['a cut-off hunk', '--- a/x\n+++ b/x\n@@ -1,3 +1,3 @@\n a\n'],
    ['the same file twice', FIXTURES.plain + FIXTURES.plain],
  ])('rejects %s', (_name, raw) => {
    expect(() => parseDiff(raw)).toThrow(DiffError);
  });
});
