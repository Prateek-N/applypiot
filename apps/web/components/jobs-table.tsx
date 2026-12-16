"use client";

import { ATS_TYPES, JOB_STATUSES } from "@applypilot/shared";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Input, Select, StatusBadge } from "@/components/ui";
import { fmtDate } from "@/lib/utils";

export interface JobRow {
  id: string;
  company: string;
  title: string;
  location: string | null;
  source: string;
  ats_type: string;
  score: number | null;
  status: string;
  queue: string;
  scam_flag: boolean;
  created_at: string;
  applied_at: string | null;
}

/** Applications table (F7.2): company, role, source, ATS, score, status, date; filters and search. */
export function JobsTable({ rows }: { rows: JobRow[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [sorting, setSorting] = useState<SortingState>([{ id: "created_at", desc: true }]);
  const [globalFilter, setGlobalFilter] = useState(params.get("q") ?? "");
  const [loc, setLoc] = useState("");
  const [remoteOnly, setRemoteOnly] = useState(false);

  // Distinct locations present in the jobs, for the location filter's suggestions.
  const locationOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.location).filter((l): l is string => Boolean(l)))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [rows],
  );

  // Location / remote filtering runs client-side (all rows are already loaded).
  const data = useMemo(
    () =>
      rows.filter((r) => {
        const l = (r.location ?? "").toLowerCase();
        if (remoteOnly && !l.includes("remote") && !l.includes("anywhere")) return false;
        if (loc.trim() && !l.includes(loc.trim().toLowerCase())) return false;
        return true;
      }),
    [rows, loc, remoteOnly],
  );

  const columns = useMemo<ColumnDef<JobRow>[]>(
    () => [
      {
        accessorKey: "company",
        header: "Company",
        cell: ({ row }) => (
          <Link href={`/jobs/${row.original.id}`} className="font-medium hover:underline">
            {row.original.company}
          </Link>
        ),
      },
      {
        accessorKey: "title",
        header: "Role",
        cell: ({ row }) => (
          <Link href={`/jobs/${row.original.id}`} className="hover:underline">
            {row.original.title}
            {row.original.scam_flag ? (
              <Badge tone="red" className="ml-2">
                scam?
              </Badge>
            ) : null}
          </Link>
        ),
      },
      {
        accessorKey: "location",
        header: "Location",
        cell: ({ getValue }) => getValue<string | null>() ?? "—",
      },
      { accessorKey: "source", header: "Source" },
      { accessorKey: "ats_type", header: "ATS" },
      {
        accessorKey: "score",
        header: "Score",
        cell: ({ getValue }) => <span className="tabular-nums">{getValue<number | null>() ?? "—"}</span>,
        sortUndefined: "last",
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <span className="flex items-center gap-1">
            <StatusBadge status={row.original.status} />
            {row.original.queue !== "none" ? <Badge>{row.original.queue}</Badge> : null}
          </span>
        ),
      },
      {
        accessorKey: "created_at",
        header: "Date",
        cell: ({ row }) => fmtDate(row.original.applied_at ?? row.original.created_at),
      },
    ],
    [],
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    globalFilterFn: "includesString",
  });

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`/jobs?${next.toString()}`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          placeholder="Search company, role, location…"
          value={globalFilter}
          onChange={(e) => setGlobalFilter(e.target.value)}
          className="max-w-xs"
        />
        <Input
          list="job-locations"
          placeholder="Location (e.g. India, Bengaluru, Remote)"
          value={loc}
          onChange={(e) => setLoc(e.target.value)}
          className="max-w-xs"
        />
        <datalist id="job-locations">
          {locationOptions.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <label className="flex items-center gap-1.5 self-center text-sm">
          <input
            type="checkbox"
            checked={remoteOnly}
            onChange={(e) => setRemoteOnly(e.target.checked)}
          />
          Remote only
        </label>
        <Select value={params.get("status") ?? ""} onChange={(e) => setParam("status", e.target.value)}>
          <option value="">All statuses</option>
          {JOB_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Select value={params.get("ats") ?? ""} onChange={(e) => setParam("ats", e.target.value)}>
          <option value="">All ATS</option>
          {ATS_TYPES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Select value={params.get("queue") ?? ""} onChange={(e) => setParam("queue", e.target.value)}>
          <option value="">Any queue</option>
          <option value="auto">auto</option>
          <option value="review">review</option>
          <option value="none">none</option>
        </Select>
        <a href="/api/jobs/export" className="ml-auto self-center text-sm text-primary hover:underline">
          Export CSV
        </a>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => (
                  <th key={h.id} className="whitespace-nowrap px-3 py-2 font-medium">
                    <button
                      type="button"
                      onClick={h.column.getToggleSortingHandler()}
                      className="hover:underline"
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {{ asc: " ↑", desc: " ↓" }[h.column.getIsSorted() as string] ?? ""}
                    </button>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr key={r.id} className="border-t border-border hover:bg-muted/50">
                {r.getVisibleCells().map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top">
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-muted-foreground">
                  No jobs yet. Add companies to the watchlist in Settings, or save a job from the extension.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{table.getRowModel().rows.length} jobs</p>
    </div>
  );
}
