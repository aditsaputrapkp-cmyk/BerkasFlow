import { Document, HeadingLevel, Packer, PageBreak, Paragraph } from 'docx'

export async function word(pages: string[], name: string, headings?: string[]) {
  const paragraphs: Paragraph[] = []
  pages.forEach((text, index) => {
    if (index) paragraphs.push(new Paragraph({children:[new PageBreak()]}))
    if (headings) paragraphs.push(new Paragraph({text:headings[index],heading:HeadingLevel.HEADING_1}))
    for (const line of text.split(/\r?\n/)) paragraphs.push(new Paragraph(line))
  })
  const doc = new Document({creator:'BerkasFlow',sections:[{children:paragraphs}]})
  return {name,blob:await Packer.toBlob(doc)}
}
