import { parsePatch, type DiffLine, type PullFile } from '@devflow/shared';
import { ChevronDownIcon, ChevronRightIcon, PlusIcon } from 'lucide-react';
import { Fragment, useId, useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { DiffStat } from './DiffStat';

/** Longer files start collapsed, so a big diff does not freeze the page. */
const COLLAPSE_ABOVE_LINES = 500;

const ROW: Record<DiffLine['type'], string> = {
  add: 'bg-green-500/15',
  del: 'bg-red-500/15',
  context: '',
};
// The sign repeats what the colour says, for people who cannot tell the colours apart.
const SIGN: Record<DiffLine['type'], string> = { add: '+', del: '−', context: ' ' };

const number = 'w-12 px-2 text-right align-top text-muted-foreground select-none';

/** Line comments, supplied by the page. Without this the diff is read-only. */
export interface LineComments {
  /** What to show under a line: its threads and, when open, the new comment box. */
  render: (line: DiffLine) => ReactNode;
  /** Absent when the reader may not comment. */
  onStart?: (side: 'left' | 'right', line: number) => void;
}

export function DiffFileView({ file, comments }: { file: PullFile; comments?: LineComments }) {
  const [open, setOpen] = useState(() => file.patch.split('\n').length <= COLLAPSE_ABOVE_LINES);
  // Parsed only when shown.
  const hunks = useMemo(() => (open ? parsePatch(file.patch) : []), [open, file.patch]);
  const bodyId = useId();
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;

  return (
    <section aria-label={file.path} className="overflow-hidden rounded-lg border">
      <h2 className="bg-muted">
        <button
          type="button"
          className="flex w-full items-center gap-2 p-2 text-left text-sm"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
        >
          <Chevron className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 font-mono break-all">
            {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
          </span>
          <span className="text-xs text-muted-foreground">{file.changeType}</span>
          <DiffStat additions={file.additions} deletions={file.deletions} />
        </button>
      </h2>
      <div id={bodyId} hidden={!open}>
        {file.isBinary ? (
          <p className="p-3 text-sm text-muted-foreground">Binary file not shown.</p>
        ) : hunks.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">No content changes.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full font-mono text-xs">
              <caption className="sr-only">Changes to {file.path}</caption>
              <thead className="sr-only">
                <tr>
                  <th>Old line</th>
                  <th>New line</th>
                  <th>Content</th>
                </tr>
              </thead>
              {hunks.map((hunk, index) => (
                <tbody key={index}>
                  <tr className="bg-muted/50 text-muted-foreground">
                    <td colSpan={3} className="px-2 py-1">
                      {hunk.header}
                    </td>
                  </tr>
                  {hunk.lines.map((line) => {
                    const side = line.type === 'del' ? 'left' : 'right';
                    const at = (side === 'left' ? line.oldLine : line.newLine) ?? 0;
                    const below = comments?.render(line);
                    return (
                      <Fragment key={`${String(line.oldLine)}:${String(line.newLine)}`}>
                        <tr className={cn('group', ROW[line.type])}>
                          <td className={number}>{line.oldLine}</td>
                          <td className={number}>{line.newLine}</td>
                          <td className="relative px-2 whitespace-pre">
                            {comments?.onStart && (
                              <button
                                type="button"
                                aria-label={`Comment on ${side === 'left' ? 'removed ' : ''}line ${String(at)}`}
                                className="absolute top-0 -left-2 rounded bg-primary text-primary-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                                onClick={() => comments.onStart?.(side, at)}
                              >
                                <PlusIcon className="size-4" aria-hidden="true" />
                              </button>
                            )}
                            <span className="select-none">{SIGN[line.type]} </span>
                            {line.content}
                            {line.noNewline && (
                              <span className="ml-2 text-muted-foreground select-none">
                                (no newline at end of file)
                              </span>
                            )}
                          </td>
                        </tr>
                        {below && (
                          <tr>
                            <td colSpan={3} className="space-y-2 p-2">
                              {below}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}
        {file.isTruncated && (
          <p role="note" className="border-t p-2 text-sm">
            This file was too large and is cut off here. The line counts include everything.
          </p>
        )}
      </div>
    </section>
  );
}
