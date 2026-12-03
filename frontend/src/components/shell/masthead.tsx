import type { ReactNode } from "react";

/**
 * Every page opens the same way: where you are (an index number and a section),
 * what you are reading (a serif title), and on the right the provenance of what
 * is shown — how many, read when, from where.
 */
export function Masthead({
  index,
  title,
  description,
  meta,
}: {
  index: string;
  title: string;
  description?: string;
  meta?: ReactNode;
}) {
  return (
    <header className="masthead">
      <div className="min-w-0">
        <p className="eyebrow">{index}</p>
        <h1 className="mt-2 font-display text-[30px] leading-tight tracking-tight">{title}</h1>
        {description && (
          <p className="mt-2 max-w-[46rem] text-[13px] leading-relaxed text-muted">
            {description}
          </p>
        )}
      </div>
      {meta && (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2 font-mono text-[11px] text-muted">
          {meta}
        </div>
      )}
    </header>
  );
}

/** One labelled figure in a masthead: what it is, then the number. */
export function MetaItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="text-right">
      <p className="eyebrow">{label}</p>
      <p className="mt-1.5 font-mono text-[12px] tabular-nums text-paper">{value}</p>
    </div>
  );
}
