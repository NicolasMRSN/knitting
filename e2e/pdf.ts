/** Une grille de `columns` × `rows` cellules de 30 points, filets noirs, tracée sur la première page. */
export interface GridDrawing {
  readonly columns: number
  readonly rows: number
}

const GRID_LEFT = 100
const GRID_TOP = 700
const GRID_CELL = 30

function gridStream({ columns, rows }: GridDrawing): string {
  const lines: string[] = ['0 0 0 RG', '1 w']
  const bottom = GRID_TOP - rows * GRID_CELL
  const right = GRID_LEFT + columns * GRID_CELL
  for (let i = 0; i <= columns; i++) {
    const x = GRID_LEFT + i * GRID_CELL
    lines.push(`${x} ${GRID_TOP} m ${x} ${bottom} l S`)
  }
  for (let j = 0; j <= rows; j++) {
    const y = GRID_TOP - j * GRID_CELL
    lines.push(`${GRID_LEFT} ${y} m ${right} ${y} l S`)
  }
  return lines.join('\n')
}

/**
 * Un PDF minimal mais valide, de `pageCount` pages A4 : vides, ou avec une grille dessinée sur la première
 * si `grid` est donné. Assez pour que pdf.js l'ouvre et en rende les pages.
 */
export function makePdf(pageCount: number, grid?: GridDrawing): Buffer {
  const objects: string[] = []
  const kids = Array.from({ length: pageCount }, (_, index) => `${3 + index} 0 R`).join(' ')
  objects.push('<< /Type /Catalog /Pages 2 0 R >>')
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`)
  const contentObject = 3 + pageCount
  for (let index = 0; index < pageCount; index++) {
    const contents = grid && index === 0 ? ` /Contents ${contentObject} 0 R` : ''
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842]${contents} >>`)
  }
  if (grid) {
    const stream = gridStream(grid)
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
  }
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {
    offsets.push(body.length)
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}
