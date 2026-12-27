export function escapeCell(value) {
  let text = value == null
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

  // Prevent spreadsheet formula injection
  // for untrusted textual values.
  if (
    typeof value === 'string' &&
    (/^[\t\r\n]/.test(text) || /^[\s\uFEFF]*[=+\-@]/.test(text))
  ) {
    text = "'" + text
  }

  return `"${text.replaceAll('"', '""')}"`
}

export function exportCsv(filename, columns, rows) {
  const content = [
    columns.map(escapeCell).join(','),

    ...rows.map(row =>
      columns
        .map(column => escapeCell(row[column]))
        .join(',')
    ),
  ].join('\r\n')

  const blob = new Blob(
    ['\uFEFF', content],
    { type: 'text/csv;charset=utf-8;' }
  )

  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')

  link.href = url
  link.download = filename

  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
