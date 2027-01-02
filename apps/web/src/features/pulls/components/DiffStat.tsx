export function DiffStat({ additions, deletions }: { additions: number; deletions: number }) {
  return (
    <span className="font-mono text-xs whitespace-nowrap">
      <span className="text-green-700 dark:text-green-400">+{additions}</span>{' '}
      <span className="text-red-700 dark:text-red-400">−{deletions}</span>
    </span>
  );
}
