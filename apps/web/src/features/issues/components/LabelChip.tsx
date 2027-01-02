import type { Label } from '@devflow/shared';

/** The colour is a dot, so the name stays readable whatever colour was chosen. */
export function LabelChip({ label }: { label: Label }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border px-2 text-xs">
      <span
        aria-hidden="true"
        className="size-2 rounded-full"
        style={{ backgroundColor: label.color }}
      />
      {label.name}
    </span>
  );
}
