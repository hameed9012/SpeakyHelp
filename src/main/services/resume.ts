import { promises as fs } from 'fs'
import { extname, basename } from 'path'

/** Extract plain text from a PDF, DOCX or text resume. */
export async function extractResumeText(filePath: string): Promise<{ text: string; fileName: string }> {
  const ext = extname(filePath).toLowerCase()
  const buf = await fs.readFile(filePath)
  let text = ''
  if (ext === '.pdf') {
    const { PDFParse } = await import('pdf-parse')
    const parser = new PDFParse({ data: new Uint8Array(buf) })
    try {
      const res = await parser.getText()
      text = res.text
    } finally {
      await parser.destroy()
    }
  } else if (ext === '.docx') {
    const mammoth = await import('mammoth')
    const res = await mammoth.extractRawText({ buffer: buf })
    text = res.value
  } else if (ext === '.txt' || ext === '.md') {
    text = buf.toString('utf8')
  } else {
    throw new Error('Unsupported file type. Use PDF, DOCX or TXT.')
  }
  text = text
    .replace(/^-- \d+ of \d+ --$/gm, '') // pdf-parse page markers
    .replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!text) throw new Error('No text found in that file (is it a scanned image?). Paste the text instead.')
  return { text, fileName: basename(filePath) }
}
