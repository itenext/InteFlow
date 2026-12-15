import { StreamableFile } from '@nestjs/common';

export type CsvValue = string | number | boolean | null | undefined;

/** Characters that make spreadsheet apps treat a cell as a formula. */
const FORMULA_START = new Set(['=', '+', '-', '@', '\t', '\r']);

/**
 * One CSV cell. Text that a spreadsheet would run as a formula is prefixed
 * with a quote (CSV injection), and quotes, commas and line breaks are
 * escaped. Numbers are written as they are.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  let text = value;
  if (text.length > 0 && FORMULA_START.has(text[0])) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: CsvValue[][]): string {
  return [headers, ...rows]
    .map((row) => row.map((cell) => csvCell(cell)).join(','))
    .join('\r\n')
    .concat('\r\n');
}

/**
 * A CSV download. The byte-order mark lets Excel read UTF-8 names
 * correctly; the file name only ever uses safe characters.
 */
export function csvFile(baseName: string, csv: string): StreamableFile {
  const name = baseName.replace(/[^A-Za-z0-9._-]/g, '-');
  return new StreamableFile(Buffer.from(`﻿${csv}`, 'utf8'), {
    type: 'text/csv; charset=utf-8',
    disposition: `attachment; filename="${name}.csv"`,
  });
}
