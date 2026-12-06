import type { ReactNode } from "react";

/**
 * Editorial page header floating over the obsidian-gold masonry wall.
 * Supports bold uppercase display titles with a gold accent phrase (`accent`)
 * or raw ReactNode title, backed by a subtle dark ink veil for legibility.
 */
export function Masthead({
  index,
  title,
  accent,
  description,
  meta,
}: {
  index?: string;
  title: ReactNode;
  accent?: string;
  description?: string;
  meta?: ReactNode;
}) {
  return (
    <header className="masthead">
      <div className="min-w-0">
        {index && <p className="kicker-gold mb-2">{index}</p>}
        <h1 className="text-[28px] font-bold uppercase leading-[1.05] tracking-[-0.025em] text-paper md:text-[32px]">
          {title}
          {accent && (
            <>
              {" "}
              <span className="text-signal">{accent}</span>
            </>
          )}
        </h1>
        {description && (
          <p className="mt-2.5 max-w-[46rem] text-[13.5px] leading-relaxed text-muted">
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

/** One labelled figure in a masthead: what it is, then the tabular value. */
export function MetaItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="text-right">
      <p className="eyebrow">{label}</p>
      <p className="numeral mt-1 text-[13px] font-semibold text-paper">
        {value}
      </p>
    </div>
  );
}
