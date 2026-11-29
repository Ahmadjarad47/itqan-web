type CsvValue = string | number | null | undefined;

/** A text cell starting with one of these is read by Excel / LibreOffice / Sheets as a formula (CWE-1236). */
const FORMULA_START = /^[=+\-@\t\r]/;
/** Plain signed numbers (e.g. a formatted "-12.50") are data, not formulas. */
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * One CSV field. Text a spreadsheet would run as a formula gets a leading `'` so it shows as text.
 * Every text field is quoted, so commas, quotes, CR and LF inside a value never split a row.
 */
export function csvField(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const text = FORMULA_START.test(value) && !PLAIN_NUMBER.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}

/** The CSV text (CRLF between rows) for the given header and rows. */
export function toCsv(headers: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return [headers, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n');
}

/** Downloads rows as a UTF-8 CSV file that opens correctly in Excel (Arabic included). */
export function downloadCsv(fileName: string, headers: readonly string[], rows: readonly (readonly CsvValue[])[]): void {
  const blob = new Blob(['﻿' + toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
