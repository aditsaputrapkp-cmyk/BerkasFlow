import { Document, Packer, PageBreak, Paragraph } from 'docx'

export async function word(pages: string[], name: string) {
  const paragraphs: Paragraph[] = []
  pages.forEach((text, index) => {
    if (index) paragraphs.push(new Paragraph({children:[new PageBreak()]}))
    for (const line of text.split(/\r?\n/)) paragraphs.push(new Paragraph(line))
  })
  const doc = new Document({creator:'BerkasFlow',sections:[{children:paragraphs}]})
  return {name,blob:await Packer.toBlob(doc)}
}
