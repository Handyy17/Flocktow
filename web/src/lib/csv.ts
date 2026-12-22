export function csv(rows: (string | number)[][]) {
  function escape(value: string | number) {
    const text = String(value);
    const prefix = /^\s*[=+@-]/.test(text) ? "'" : "";
    return `"${prefix}${text.replaceAll('"', '""')}"`;
  }
  return "\ufeff" + rows.map(row => row.map(escape).join(",")).join("\r\n");
}

export function downloadCsv(name: string, contents: string) {
  const blob = new Blob([contents], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
