import type { ReactNode } from "react";
import type { PageSection, PageTable } from "@/lib/content";

/** Renders [label](href) links and **bold** runs as inline nodes. */
export function Inline({ text }: { text: string }): ReactNode {
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] && match[2]) {
      parts.push(
        <a key={key++} href={match[2]}>
          {match[1]}
        </a>,
      );
    } else if (match[3]) {
      parts.push(<strong key={key++}>{match[3]}</strong>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p, i) => (
          <p key={i}>
            <Inline text={p} />
          </p>
        ))}
    </>
  );
}

export function DataTable({ table }: { table: PageTable }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        {table.caption ? <caption>{table.caption}</caption> : null}
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={i} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r}>
              {row.cells.map((cell, c) => (
                <td key={c}>
                  <Inline text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.lastCheckedAt ? (
        <span className="time-note">
          Last checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
        </span>
      ) : null}
    </div>
  );
}

export function SectionBody({ section }: { section: PageSection }) {
  return (
    <>
      {section.body ? (
        <div className="prose">
          <Paragraphs text={section.body} />
        </div>
      ) : null}
      {section.items?.length ? (
        <ul className="section-items">
          {section.items.map((item, i) => (
            <li key={i}>
              {item.title ? <strong>{item.title}</strong> : null}
              {item.title && item.body ? ": " : null}
              <Inline text={item.body ?? ""} />
            </li>
          ))}
        </ul>
      ) : null}
      {section.steps?.length ? (
        <ol className="section-steps">
          {section.steps.map((step, i) => (
            <li key={i}>
              {step.title ? <strong>{step.title}</strong> : null}
              {step.title && step.body ? ": " : null}
              <Inline text={step.body ?? ""} />
            </li>
          ))}
        </ol>
      ) : null}
      {section.table ? <DataTable table={section.table} /> : null}
      {section.image?.src ? (
        <figure className="media-figure">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={section.image.src} alt={section.image.alt ?? ""} loading="lazy" />
          {section.image.caption ? <figcaption>{section.image.caption}</figcaption> : null}
        </figure>
      ) : null}
    </>
  );
}
