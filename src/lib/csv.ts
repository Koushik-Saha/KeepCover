// Minimal RFC 4180 CSV with spreadsheet formula-injection protection.
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  // A cell starting with = + - @ (or tab/CR) can run as a formula in Excel/Sheets.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  // BOM so Excel opens UTF-8 (accents in names) correctly.
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
