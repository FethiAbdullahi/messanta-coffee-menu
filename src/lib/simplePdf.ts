/** Minimal single-font PDF so reports download without an extra library. */

function escapePdf(text: string): string {
  const ascii = text.replace(/[^\x20-\x7E]/g, '?')
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

export function downloadTextPdf(filename: string, title: string, lines: string[]) {
  const pageWidth = 595
  const pageHeight = 842
  const margin = 48
  const lineHeight = 14
  const usable = pageHeight - margin * 2 - 28
  const perPage = Math.floor(usable / lineHeight)

  const pages: string[][] = []
  let current: string[] = []
  for (const line of lines) {
    const chunks = line.length > 90 ? line.match(/.{1,90}/g) || [line] : [line]
    for (const chunk of chunks) {
      if (current.length >= perPage) {
        pages.push(current)
        current = []
      }
      current.push(chunk)
    }
  }
  if (current.length || pages.length === 0) pages.push(current)

  const objects: string[] = []
  const add = (body: string) => {
    objects.push(body)
    return objects.length
  }

  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const pageIds: number[] = []
  const contentIds: number[] = []

  pages.forEach((pageLines, pageIndex) => {
    const commands = [
      'BT',
      '/F1 16 Tf',
      `${margin} ${pageHeight - margin} Td`,
      `(${escapePdf(title)}) Tj`,
      '/F1 10 Tf',
      `0 -24 Td`,
    ]
    pageLines.forEach((line, i) => {
      if (i > 0) commands.push(`0 -${lineHeight} Td`)
      commands.push(`(${escapePdf(line)}) Tj`)
    })
    commands.push(
      `/F1 9 Tf`,
      `0 -${lineHeight * 2} Td`,
      `(${escapePdf(`Page ${pageIndex + 1} of ${pages.length}`)}) Tj`,
      'ET'
    )
    const stream = commands.join('\n')
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    contentIds.push(contentId)
    const pageId = add(
      `<< /Type /Page /Parent PAGES 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`
    )
    pageIds.push(pageId)
  })

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ')
  const pagesId = add(`<< /Type /Pages /Count ${pageIds.length} /Kids [${kids}] >>`)
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`)

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((body, index) => {
    offsets.push(pdf.length)
    const fixed = body.replace('Parent PAGES 0 R', `Parent ${pagesId} 0 R`)
    pdf += `${index + 1} 0 obj\n${fixed}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`

  const blob = new Blob([pdf], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
