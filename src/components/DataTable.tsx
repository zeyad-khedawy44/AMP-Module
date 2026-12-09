import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, Text, tokens } from "@fluentui/react-components";
import { useMemo, useState, type ReactNode } from "react";
import { Empty, useStyles } from "./ui";

export interface Column<T> {
  key: string;
  label: string;
  render?: (r: T) => ReactNode;
  sortValue?: (r: T) => string | number;
  width?: string | number;
}

export function DataTable<T>({ rows, columns, onRowClick, empty = "No records yet.", rowKey, max }: {
  rows: T[]; columns: Column<T>[]; onRowClick?: (r: T) => void; empty?: string; rowKey: (r: T) => string; max?: number;
}) {
  const s = useStyles();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const val = col.sortValue ?? ((r: T) => String((col.render?.(r) as any) ?? (r as any)[col.key] ?? ""));
    return [...rows].sort((a, b) => { const x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
  }, [rows, sort, columns]);
  const shown = max ? sorted.slice(0, max) : sorted;
  if (!rows.length) return <Empty text={empty} />;
  return (
    <div className={s.tableWrap}>
      <Table size="small" aria-label="table">
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHeaderCell key={c.key} style={{ width: c.width, cursor: "pointer", fontWeight: 600 }}
                onClick={() => setSort((o) => (o?.key === c.key ? { key: c.key, dir: (o.dir * -1) as 1 | -1 } : { key: c.key, dir: 1 }))}>
                {c.label}{sort?.key === c.key ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((r) => (
            <TableRow key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} style={onRowClick ? { cursor: "pointer" } : undefined}>
              {columns.map((c) => <TableCell key={c.key}>{c.render ? c.render(r) : String((r as any)[c.key] ?? "")}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {max && sorted.length > max && <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Showing {max} of {sorted.length}</Text>}
    </div>
  );
}
