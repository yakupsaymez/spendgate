import type { ReactNode } from "react";
import { FormCell, FormCells } from "../ui/form-cell";
import { Inked } from "../ui/ink";
import { Stack } from "../ui/layout";
import { type CellMarks, HeaderSum, type Line, LinesTable, PLAIN } from "./lines-table";

export type CellSpec = {
  label: string;
  /** Contract path, for the original reading (Q1); absent for facts no one can correct. */
  path?: string;
  raw?: unknown;
  value: ReactNode;
  figure?: boolean;
};

/**
 * The printed invoice as the gate holds it: form cells, line items and the header sum. Shared by
 * the internal sheet and the APPROVER, so both read corrections the same way (Q2).
 */
export function InvoiceBody({
  cells,
  lines,
  sums,
  linesCaption,
  marks = PLAIN,
}: {
  cells: CellSpec[];
  lines: readonly Line[];
  sums: { netMinor: number | null; vatMinor: number | null; grossMinor: number | null };
  linesCaption: string;
  marks?: CellMarks;
}) {
  return (
    <Stack gap={4}>
      <FormCells>
        {cells.map((c) => (
          <FormCell key={c.label} label={c.label} figure={c.figure}>
            <Inked original={c.path ? marks.original(c.path, c.raw) : null}>{c.value}</Inked>
          </FormCell>
        ))}
      </FormCells>
      <LinesTable lines={lines} caption={linesCaption} marks={marks} />
      <HeaderSum values={sums} marks={marks} />
    </Stack>
  );
}
