export function downloadFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

export function toCsv(rows: string[][]): string {
  const escaped = rows.map((row) =>
    row
      .map((cell) => {
        const value = String(cell);
        if (/[,"\n]/.test(value)) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      })
      .join(',')
  );
  return escaped.join('\n');
}

export function toArff(relationName: string, headers: string[], data: string[][]) {
  const lines: string[] = [];
  lines.push(`@RELATION ${relationName}`);
  for (const header of headers) {
    lines.push(`@ATTRIBUTE ${header} STRING`);
  }
  lines.push('@DATA');
  for (const row of data) {
    const quoted = row.map((val) => `"${String(val).replace(/"/g, '""')}"`);
    lines.push(quoted.join(','));
  }
  return lines.join('\n');
}
