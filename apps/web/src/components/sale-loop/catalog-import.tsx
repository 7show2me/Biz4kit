import { Button } from "@Biz4kit/ui/components/button";
import { Label } from "@Biz4kit/ui/components/label";
import { Textarea } from "@Biz4kit/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import type { ChangeEvent } from "react";

import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type { ImportMapping, ImportPreview } from "@/lib/sale-loop-api";

import { ErrorLine, Page, SELECT } from "./parts";

// The fields an import can fill. Name and price are needed; the rest are optional.
export const IMPORT_COLUMNS = [
  { field: "name", label: "Name", required: true },
  { field: "price", label: "Price (rupees)", required: true },
  { field: "category", label: "Category", required: false },
  { field: "unit", label: "Unit", required: false },
  { field: "description", label: "Description", required: false },
  { field: "hsn", label: "HSN / SAC code", required: false },
  { field: "gstRate", label: "GST rate (%)", required: false },
  { field: "moq", label: "Minimum order (MOQ)", required: false },
] as const;
type Field = (typeof IMPORT_COLUMNS)[number]["field"];
type Choice = Partial<Record<Field, string>>;

const MAX_CSV_BYTES = 5 * 1024 * 1024;

// A column choice as the API takes it: only the fields that have a column.
export function toMapping(choice: Choice): ImportMapping {
  const out: ImportMapping = {};
  for (const { field } of IMPORT_COLUMNS) {
    const value = choice[field];
    if (value !== undefined && value !== "") {
      out[field] = Number(value);
    }
  }
  return out;
}

const choiceOf = (mapping: ImportMapping): Choice =>
  Object.fromEntries(
    Object.entries(mapping).map(([field, at]) => [field, String(at)])
  );

export function CatalogImport({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [choice, setChoice] = useState<Choice>({});
  const [fileError, setFileError] = useState("");

  const check = useMutation({
    mutationFn: () => loopClient.catalog.importPreview({ csvText, slug }),
    onSuccess: (p) => {
      setPreview(p);
      setChoice(choiceOf(p.mapping));
    },
  });
  const run = useMutation({
    mutationFn: () =>
      loopClient.catalog.import({
        csvText,
        mapping: toMapping(choice),
        slug,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: loopKeys.catalog(slug) }),
  });

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const [file] = e.target.files ?? [];
    if (!file) {
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setFileError("The file is larger than 5 MB.");
      return;
    }
    setFileError("");
    setPreview(null);
    run.reset();
    setCsvText(await file.text());
  };

  const ready =
    choice.name !== undefined &&
    choice.name !== "" &&
    choice.price !== undefined &&
    choice.price !== "";
  const done = run.data;

  return (
    <Page label="Import items">
      <h2 className="text-title font-semibold">Import items from CSV</h2>
      <p className="text-caption text-muted-foreground">
        Use an item export from your billing or shop tool. The first row holds
        the column names. You choose which column is which before anything is
        added.
      </p>
      <div className="rounded-card border-border bg-card p-card-sm flex flex-col gap-3 border">
        <div className="flex flex-col gap-1">
          <Label htmlFor="csv-file">CSV file</Label>
          <input
            accept=".csv,text/csv,text/plain"
            id="csv-file"
            onChange={onFile}
            type="file"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="csv-text">Or paste the lines</Label>
          <Textarea
            id="csv-text"
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreview(null);
              run.reset();
            }}
            placeholder={"Name,Price,Category\nBeard trim,300,Hair"}
            rows={5}
            value={csvText}
          />
        </div>
        {fileError ? (
          <p className="text-caption text-destructive" role="alert">
            {fileError}
          </p>
        ) : null}
        {check.error ? <ErrorLine error={check.error} /> : null}
        <div>
          <Button
            disabled={csvText.trim() === "" || check.isPending}
            onClick={() => check.mutate()}
          >
            <FileSpreadsheet />
            Check file
          </Button>
        </div>
      </div>

      {preview && !done ? (
        <div className="rounded-card border-border bg-card p-card-sm flex flex-col gap-3 border">
          <p className="font-medium">
            {preview.rowCount} item line{preview.rowCount === 1 ? "" : "s"}{" "}
            found. Match the columns.
          </p>
          <div className="web:grid-cols-2 grid grid-cols-1 gap-3">
            {IMPORT_COLUMNS.map(({ field, label, required }) => (
              <div className="flex flex-col gap-1" key={field}>
                <Label htmlFor={`map-${field}`}>
                  {label}
                  {required ? " (needed)" : ""}
                </Label>
                <select
                  className={SELECT}
                  id={`map-${field}`}
                  onChange={(e) =>
                    setChoice((c) => ({ ...c, [field]: e.target.value }))
                  }
                  value={choice[field] ?? ""}
                >
                  <option value="">Not in my file</option>
                  {preview.headers.map((h, i) => (
                    // The column position is the identity: two columns can share a name.
                    // oxlint-disable-next-line react/no-array-index-key
                    <option key={`${h}-${i}`} value={String(i)}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="text-caption w-full">
              <thead>
                <tr>
                  {preview.headers.map((h, i) => (
                    // oxlint-disable-next-line react/no-array-index-key
                    <th className="px-2 text-left" key={`${h}-${i}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.sample.map((row, r) => (
                  // oxlint-disable-next-line react/no-array-index-key
                  <tr key={r}>
                    {row.map((cell, c) => (
                      // oxlint-disable-next-line react/no-array-index-key
                      <td className="px-2" key={c}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {run.error ? <ErrorLine error={run.error} /> : null}
          <div>
            <Button
              disabled={!ready || run.isPending}
              onClick={() => run.mutate()}
            >
              Import {preview.rowCount} line{preview.rowCount === 1 ? "" : "s"}
            </Button>
          </div>
        </div>
      ) : null}

      {done ? (
        <div
          className="rounded-control border-border flex flex-col gap-1 border p-3"
          data-csv-log
        >
          <p className="font-medium">
            {done.added} added
            {done.errors.length > 0 ? `, ${done.errors.length} not added` : ""}
          </p>
          {done.errors.map((e) => (
            <p className="text-caption text-destructive" key={e.line}>
              Line {e.line}: {e.msg}
            </p>
          ))}
          <Link
            className="text-caption underline"
            params={{ slug }}
            to="/w/$slug/catalog"
          >
            Back to catalog
          </Link>
        </div>
      ) : null}
    </Page>
  );
}
