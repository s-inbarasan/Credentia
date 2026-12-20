export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  totalRows: number;
  columnCount: number;
}

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (""),
 * embedded newlines inside quotes, and custom delimiters.
 */
export function parseCsv(raw: string, delimiter = ',', hasHeader = true): ParsedCsv {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.trim()) {
    return { headers: [], rows: [], totalRows: 0, columnCount: 0 };
  }

  const allRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      allRows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      allRows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.length > 1 || row[0] !== '') {
    allRows.push(row);
  }

  const filtered = allRows.filter((r) => r.some((cell) => cell !== ''));
  if (filtered.length === 0) {
    return { headers: [], rows: [], totalRows: 0, columnCount: 0 };
  }

  const columnCount = Math.max(...filtered.map((r) => r.length));
  const normalize = (r: string[]) => {
    const copy = r.slice();
    while (copy.length < columnCount) copy.push('');
    return copy;
  };

  if (hasHeader) {
    const headers = normalize(filtered[0]).map((h, idx) => h.trim() || `column_${idx + 1}`);
    const rows = filtered.slice(1).map(normalize);
    return { headers, rows, totalRows: rows.length, columnCount };
  }

  const headers = Array.from({ length: columnCount }, (_, i) => `column_${i + 1}`);
  const rows = filtered.map(normalize);
  return { headers, rows, totalRows: rows.length, columnCount };
}

export function csvToJson(parsed: ParsedCsv): Record<string, string>[] {
  return parsed.rows.map((row) => {
    const obj: Record<string, string> = {};
    parsed.headers.forEach((h, i) => {
      obj[h] = row[i] ?? '';
    });
    return obj;
  });
}

function escapeCsvCell(value: string, delimiter: string, neutralizeFormulas: boolean): string {
  let safe = value;
  if (neutralizeFormulas && /^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (safe.includes('"') || safe.includes(delimiter) || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function jsonToCsv(
  rawJson: string,
  delimiter = ',',
  neutralizeFormulas = true
): { csv?: string; error?: string } {
  try {
    const data = JSON.parse(rawJson);
    if (!Array.isArray(data) || data.length === 0) {
      return { error: 'Expected a non-empty JSON array of objects.' };
    }
    const keySet = new Set<string>();
    for (const item of data) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        Object.keys(item as Record<string, unknown>).forEach((k) => keySet.add(k));
      }
    }
    const headers = Array.from(keySet);
    if (headers.length === 0) {
      return { error: 'No object keys found to create CSV columns.' };
    }
    const lines = [headers.map((h) => escapeCsvCell(h, delimiter, false)).join(delimiter)];
    for (const item of data) {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      lines.push(
        headers
          .map((h) => {
            const val = rec[h];
            const str =
              val === null || val === undefined
                ? ''
                : typeof val === 'object'
                  ? JSON.stringify(val)
                  : String(val);
            return escapeCsvCell(str, delimiter, neutralizeFormulas);
          })
          .join(delimiter)
      );
    }
    return { csv: lines.join('\n') };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid JSON input.' };
  }
}
