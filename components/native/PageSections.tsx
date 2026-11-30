import Link from "next/link";
import type { ReactNode } from "react";
import type { PageSection, PageTable } from "@/lib/content";

/**
 * Renders [label](href) links, **bold** and plain text as inline nodes — the
 * one path frozen-copy prose takes into JSX.
 */
export function Inline({ text }: { text: string }): ReactNode {
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*/g;
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[0].startsWith("[")) {
      if (m[2].startsWith("/")) {
        parts.push(
          <Link key={key} href={m[2]}>
            {m[1]}
          </Link>,
        );
      } else {
        parts.push(
          <a key={key} href={m[2]} target="_blank" rel="noopener noreferrer">
            {m[1]}
          </a>,
        );
      }
    } else {
      parts.push(<strong key={key}>{m[3]}</strong>);
    }
    last = m.index + m[0].length;
    key += 1;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

/**
 * The one renderer a page uses when it prints a frozen-copy prose field as a
 * bare expression: each [label](href) becomes a link and **bold** a
 * <strong>, so approved copy never shows its markup as brackets
 * (js_admission raw_copy_prose).
 */
export function renderCopy(text: string): ReactNode {
  return <Inline text={text} />;
}

/** Splits a body string on blank lines into paragraphs. */
export function Body({ text }: { text: string }): ReactNode {
  const paragraphs = text.split(/\n{2,}/);
  return (
    <>
      {paragraphs.map((p, i) => (
        <p key={i}>
          <Inline text={p} />
        </p>
      ))}
    </>
  );
}

function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

export function TableBlock({ table }: { table: PageTable }): ReactNode {
  return (
    <>
      <div className="data-table-wrap">
        <table className="data-table">
          {table.caption ? <caption>{table.caption}</caption> : null}
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th scope="col" key={c}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {row.cells.map((cell, j) => (
                  <td key={j}>
                    <Inline text={String(cell)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt ? (
        <p className="table-note">
          Checked <time dateTime={table.lastCheckedAt}>{formatDay(table.lastCheckedAt)}</time>.
        </p>
      ) : null}
    </>
  );
}

type Faq = { question: string; answer: string };
type Aside = { src: string; alt: string; caption?: string };

/**
 * Renders a page's content sections in their approved order, choosing the
 * layout from each section's shape (steps → split row, items/table → prose
 * block), never from its id.
 */
export function PageSections({
  sections,
  faq,
  bare = false,
  stepsAside,
}: {
  sections: readonly PageSection[];
  faq?: readonly Faq[];
  bare?: boolean;
  stepsAside?: Aside;
}): ReactNode {
  const outer = (children: ReactNode, tint: boolean, key: string) =>
    bare ? (
      <section key={key} id={key}>{children}</section>
    ) : (
      <section className={tint ? "section section--tint" : "section"} key={key} id={key}>
        <div className="container">{children}</div>
      </section>
    );

  return (
    <>
      {sections.map((section) => {
        if (section.steps?.length) {
          return (
            <section className="section" key={section.id} id={section.id}>
              <div className="container split">
                <div>
                  <h2>{section.title}</h2>
                  {section.body ? <Body text={section.body} /> : null}
                  <ol className="steps">
                    {section.steps.map((st, i) => (
                      <li key={i}>
                        <h3>{st.title}</h3>
                        <p>
                          <Inline text={st.body} />
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
                <figure className="media-figure">
                  <img
                    src={stepsAside?.src ?? section.image?.src ?? ""}
                    alt={stepsAside?.alt ?? section.image?.alt ?? ""}
                    loading="lazy"
                  />
                  {stepsAside?.caption || section.image?.caption ? (
                    <figcaption>{stepsAside?.caption ?? section.image?.caption}</figcaption>
                  ) : null}
                </figure>
              </div>
            </section>
          );
        }
        return outer(
          <>
            <h2>{section.title}</h2>
            {section.body ? (
              <div className="reading">
                <Body text={section.body} />
              </div>
            ) : null}
            {section.items?.length ? (
              <div className="item-grid">
                {section.items.map((it, i) => (
                  <div className="prose-item" key={i}>
                    <h3>{it.title}</h3>
                    <p>
                      <Inline text={it.body} />
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
            {section.table ? <TableBlock table={section.table} /> : null}
          </>,
          true,
          section.id,
        );
      })}
      {faq?.length
        ? outer(
            <div className="reading">
              {faq.map((f) => (
                <div className="faq-item" key={f.question}>
                  <h3>{f.question}</h3>
                  <p>
                    <Inline text={f.answer} />
                  </p>
                </div>
              ))}
            </div>,
            false,
            "faq",
          )
        : null}
    </>
  );
}
