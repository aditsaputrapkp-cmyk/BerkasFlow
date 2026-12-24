import { degrees, PDFDocument } from 'pdf-lib'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { fromBytes, canvasAt, encode, imageCanvas, pack, stem } from './bytes'
import { OUTPUT_LIMIT, pageIndices, type Operation, type Options, type Output, type ProgressFn } from './catalog'
import { word } from './word'

GlobalWorkerOptions.workerSrc = worker
const assets = new URL('/engine/pdf/', location.origin).href
export async function openPdf(file: File) {
  const task = getDocument({
    data:await file.arrayBuffer(), cMapUrl:assets+'cmaps/', cMapPacked:true, standardFontDataUrl:assets+'standard_fonts/',
    wasmUrl:assets+'wasm/', iccUrl:assets+'iccs/',
  })
  try { return {doc:await task.promise,close:()=>task.destroy()} }
  catch(error) { await task.destroy(); throw error }
}

export async function renderPage(doc: Awaited<ReturnType<typeof openPdf>>['doc'], index: number, factor: number, uprightWhite = false) {
  const page = await doc.getPage(index + 1)
  const natural = page.getViewport({scale:1})
  const viewport = page.getViewport({scale:Math.min(factor, 3900 / Math.max(natural.width,natural.height))})
  const canvas = canvasAt(Math.ceil(viewport.width), Math.ceil(viewport.height))
  await page.render({canvas, canvasContext:canvas.getContext('2d')!, viewport, background:uprightWhite ? '#fff' : undefined}).promise
  page.cleanup()
  return canvas
}

const pdf = (name: string, bytes: Uint8Array) => fromBytes(name,bytes,'application/pdf')
function addEntry(entries: Output[], entry: Output) {
  entries.push(entry)
  if (entries.reduce((sum, item) => sum + item.blob.size, 0) > OUTPUT_LIMIT) throw Error('Hasil melebihi 40 MB. Kurangi rentang atau dimensi.')
}

async function compressPdf(file:File,opts:Options,progress:ProgressFn):Promise<Output> {
  const name = stem(file.name)+'-kompres.pdf'
  const original = {name,blob:file.slice(0,file.size,'application/pdf')}
  if (opts.pdfCompression==='preserve') {
    const source = await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false})
    const bytes = await source.save({useObjectStreams:true,updateFieldAppearances:false})
    return bytes.byteLength<file.size ? pdf(name,bytes) : original
  }

  const {doc,close} = await openPdf(file)
  try {
    const target = await PDFDocument.create()
    const factor = opts.eco ? 0.95 : 1.05+opts.quality/400
    let imageBytes = 0
    for (let index=0; index<doc.numPages; index++) {
      const viewport = (await doc.getPage(index+1)).getViewport({scale:1})
      const canvas = await renderPage(doc,index,factor,true)
      try {
        const image = await encode(canvas,'JPG',opts.quality)
        imageBytes += image.size
        if (imageBytes>=file.size) return original
        const jpeg = await target.embedJpg(await image.arrayBuffer())
        const page = target.addPage([viewport.width,viewport.height])
        page.drawImage(jpeg,{x:0,y:0,width:viewport.width,height:viewport.height})
      } finally { canvas.width = 0 }
      progress(Math.round((index+1)/doc.numPages*100),'Mengompres halaman PDF')
    }
    const bytes = await target.save()
    return bytes.byteLength<file.size ? pdf(name,bytes) : original
  } finally { await close() }
}

export async function convert(files: File[], op: Operation, opts: Options, progress: ProgressFn): Promise<Output> {
  if (op.id==='pdf-compress') return compressPdf(files[0],opts,progress)
  const base = stem(files[0].name)
  if (op.id === 'images-pdf' || op.id === 'pdf-merge') {
    const result = await PDFDocument.create()
    for (const [i,file] of files.entries()) {
      if (op.id === 'images-pdf') {
        const canvas = await imageCanvas(file, undefined, undefined, true)
        try {
          const image = await result.embedJpg(await (await encode(canvas,'JPG',opts.eco ? 75 : 90)).arrayBuffer())
          const scale = Math.min(1, 842 / Math.max(image.width,image.height))
          const page = result.addPage([image.width * scale,image.height * scale])
          page.drawImage(image,{x:0,y:0,width:page.getWidth(),height:page.getHeight()})
        } finally { canvas.width = 0 }
      } else {
        const source = await PDFDocument.load(await file.arrayBuffer())
        for (const page of await result.copyPages(source,source.getPageIndices())) result.addPage(page)
      }
      progress(Math.round((i+1)/files.length*100),'Menata berkas')
    }
    return pdf(op.id === 'pdf-merge' ? 'gabungan.pdf' : 'gambar-gabungan.pdf',await result.save())
  }
  if (op.id === 'pdf-split' || op.id === 'pdf-rotate') {
    const source = await PDFDocument.load(await files[0].arrayBuffer())
    const indices = pageIndices(opts.range,source.getPageCount())
    if (op.id === 'pdf-rotate') {
      for (const index of indices) {
        const page = source.getPage(index)
        page.setRotation(degrees((page.getRotation().angle + opts.rotation) % 360))
      }
      return pdf(base + '-diputar.pdf', await source.save())
    }
    const sets = opts.split === 'each' ? indices.map(index => [index]) : [indices]
    const entries: Output[] = []
    for (const [i,set] of sets.entries()) {
      const target = await PDFDocument.create()
      for (const page of await target.copyPages(source,set)) target.addPage(page)
      addEntry(entries,pdf(base + (opts.split === 'each' ? '-halaman-' + (set[0]+1) : '-rentang') + '.pdf',await target.save()))
      progress(Math.round((i+1)/sets.length*100),'Memisahkan halaman')
    }
    return pack(entries,base + '-pisah')
  }
  const {doc,close} = await openPdf(files[0])
  try {
    const indices = pageIndices(opts.range,doc.numPages)
    const raster = ['PNG','JPG'].includes(op.out)
    const pages: string[] = []
    const entries: Output[] = []
    for (const [i,index] of indices.entries()) {
      if (raster) {
        const canvas = await renderPage(doc,index,opts.eco ? 1 : 1.6,op.out === 'JPG')
        try {
          addEntry(entries,{name:`${base}-halaman-${index+1}.${op.out.toLowerCase()}`,blob:await encode(canvas,op.out,opts.quality)})
        } finally { canvas.width = 0 }
      } else {
        const page = await doc.getPage(index + 1)
        const content = await page.getTextContent()
        pages.push(content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim())
      }
      progress(Math.round((i+1)/indices.length*100),'Membaca halaman PDF')
    }
    if (raster) return pack(entries,base + '-gambar')
    if (!pages.some(Boolean)) throw Error('Tidak ada teks yang bisa dipilih. Gunakan DOCX (OCR) untuk PDF hasil pindai.')
    return op.out === 'DOCX' ? word(pages,base + '.docx') : fromBytes('README.md',pages.map((s,i)=>`## Halaman ${indices[i]+1}\n\n${s}`).join('\n\n'),'text/markdown;charset=utf-8')
  } finally { await close() }
}
