type Cell = string | number | null | undefined;

/** Excel needs the mark to read the file as UTF-8. */
const BYTE_ORDER_MARK = '\uFEFF';

export function toCsv(header: string[], rows: Cell[][]): string {
  return (
    BYTE_ORDER_MARK +
    [header, ...rows].map((row) => row.map(toCell).join(',') + '\r\n').join('')
  );
}

function toCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  // A spreadsheet runs text that begins like this as a formula, and titles
  // and errors can contain text from the tested site.
  const text = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
