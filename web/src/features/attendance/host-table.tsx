import { useState } from "react";
import { Pager, Table, type Column } from "@/components/table";
import type { Host } from "./model";

// Keep the original compact tables for small teams. Large schedules must not
// render seven cells per host for the entire business on every clock tick.
export function HostTable({ hosts, columns }: { hosts: Host[]; columns: Column<Host>[] }) {
  const [index, setIndex] = useState(1);
  const page = Math.min(index, Math.max(1, Math.ceil(hosts.length / 10)));
  return <>
    <Table key={page} columns={columns} rows={hosts.slice((page - 1) * 10, page * 10)} reset={() => setIndex(1)} />
    {hosts.length > 10 && <Pager page={page} total={hosts.length} onPage={setIndex} />}
  </>;
}
