import type { DocView, ViewRow } from "@Biz4kit/api/biz/doc";

// The web side of the document: draws the same DocView the PDF writer draws (WBS 2.3).
// Every row is `data-row`, every cell `data-cell`, so a test can read the text back.

const LINE_ROW = "flex gap-2";
const COL_W = ["flex-1 min-w-0", "w-12", "w-20", "w-24"];

function Row({ row }: { row: ViewRow }) {
  const cells = row.cells.map((text, i) => ({ i, text }));
  switch (row.kind) {
    case "title": {
      return (
        <h3 className="text-title font-semibold" data-row={row.kind}>
          <span data-cell>{row.cells[0]}</span>
        </h3>
      );
    }
    case "meta": {
      return (
        <p className="text-muted-foreground" data-row={row.kind}>
          <span data-cell>{row.cells[0]}</span>
        </p>
      );
    }
    case "text": {
      return (
        <p data-row={row.kind}>
          <span data-cell>{row.cells[0]}</span>
        </p>
      );
    }
    case "comment": {
      return (
        <p
          className="text-caption bg-muted rounded-control px-2 py-1"
          data-row={row.kind}
        >
          <span data-cell>{row.cells[0]}</span>
        </p>
      );
    }
    case "head":
    case "line": {
      return (
        <div
          className={`${LINE_ROW} border-border border-t py-1 ${row.kind === "head" ? "bg-muted text-label font-semibold" : ""}`}
          data-row={row.kind}
        >
          {cells.map((c) => (
            <span
              className={`${COL_W[c.i] ?? ""} ${c.i ? "text-right font-mono tabular-nums" : ""} break-words`}
              data-cell
              key={c.i}
            >
              {c.text}
            </span>
          ))}
        </div>
      );
    }
    default: {
      return (
        <div
          className={`flex justify-between ${row.kind === "grand" ? "border-border border-t pt-1 font-semibold" : ""}`}
          data-row={row.kind}
        >
          {cells.map((c) => (
            <span
              className={
                c.i ? "font-mono tabular-nums" : "text-muted-foreground"
              }
              data-cell
              key={c.i}
            >
              {c.text}
            </span>
          ))}
        </div>
      );
    }
  }
}

export function DocViewRows({ view }: { view: DocView }) {
  return (
    <section
      aria-label="Document"
      className="rounded-control border-border flex flex-col gap-1 border p-3"
      data-doc
    >
      {view.rows.map((row, i) => (
        // The rows are a fixed, ordered list made by renderDoc.
        // oxlint-disable-next-line no-array-index-key -- fixed order
        <Row key={i} row={row} />
      ))}
    </section>
  );
}
