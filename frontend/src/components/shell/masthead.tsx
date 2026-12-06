import type { ReactNode } from "react";

/**
 * Clean page header: section title in crisp display sans, concise factual
 * subtitle, and right-aligned telemetry metadata. No decorative index numbers.
 */
export function Masthead({
  index,
  title,
  description,
  meta,
}: {
  index?: string;
  title: string;
  description?: string;
  meta?: ReactNode;
}) {
  return (
    <header className="masthead">
      <div className="min-w-0">
        {index && <p className="eyebrow mb-1.5">{index}</p>}
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] text-paper">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-[44rem] text-[14px] leading-relaxed text-muted">
            {description}
          </p>
        )}
      </div>
      {meta && (
        <div className="flex flex-wrap items-end gap-x-7 gap-y-2">{meta}</div>
      )}
    </header>
  );
}

/** One labelled figure in a masthead: what it is, then the value. */
export function MetaItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="text-right">
      <p className="eyebrow">{label}</p>
      <p className="numeral mt-1 text-[13px] font-medium text-paper">{value}</p>
    </div>
  );
}
