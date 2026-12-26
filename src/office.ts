import { unzipSync } from 'fflate'
import { checkOffice, fromBytes, stem } from './bytes'
import { word } from './word'
import { pageIndices, type Operation, type Options } from './catalog'
const decoder = new TextDecoder()
function xml(bytes?: Uint8Array) {
  if (!bytes) throw Error('Bagian utama dokumen Office tidak ditemukan.')
  const doc = new DOMParser().parseFromString(decoder.decode(bytes),'application/xml')
  if (doc.querySelector('parsererror')) throw Error('XML Office tidak valid.')
  return doc
}
function paragraphs(doc: Document) {
  return Array.from(doc.getElementsByTagNameNS('*','p')).map(p =>
    Array.from(p.getElementsByTagNameNS('*','t')).map(t=>t.textContent).join('')
  ).join('\n')
}
export async function convert(file: File, op: Operation, opts: Options) {
  const entries = unzipSync(await checkOffice(file))
  let result: string
  if (op.id === 'docx-txt') result = paragraphs(xml(entries['word/document.xml']))
  else {
    const deck = xml(entries['ppt/presentation.xml'])
    const relations = new Map(Array.from(xml(entries['ppt/_rels/presentation.xml.rels']).getElementsByTagNameNS('*','Relationship')).map(r=>[r.getAttribute('Id'),r.getAttribute('Target') ?? '']))
    const slides = Array.from(deck.getElementsByTagNameNS('*','sldId')).map(node => {
      const id = Array.from(node.attributes).find(attr => attr.localName === 'id' && attr.namespaceURI)?.value
      const target = relations.get(id ?? '') ?? ''
      return new URL(target,'https://office.invalid/ppt/').pathname.slice(1)
    })
    if (!slides.length) throw Error('Presentasi tidak berisi slide.')
    const selected = pageIndices(opts.range,slides.length)
    const content = selected.map(i=>paragraphs(xml(entries[slides[i]])))
    const headings = selected.map(i=>`Slide ${i+1}`)
    if (op.id === 'pptx-docx') {
      if (!content.some(text=>text.trim())) throw Error('Tidak ada teks pada slide yang dipilih.')
      return word(content,stem(file.name)+'.docx',headings)
    }
    result = content.map((text,i)=>headings[i]+'\n'+text).join('\n\n')
  }
  if (!result.trim()) throw Error('Tidak ada teks yang dapat diekspor.')
  return fromBytes(stem(file.name)+'.txt',result,'text/plain;charset=utf-8')
}
