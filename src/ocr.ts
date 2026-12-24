import { createWorker } from 'tesseract.js'
import { imageCanvas, stem } from './bytes'
import { pageIndices, type Operation, type Options, type ProgressFn } from './catalog'
import { word } from './word'

export async function convert(file: File, op: Operation, opts: Options, progress: ProgressFn) {
  const pdf = op.id === 'ocr-pdf' ? await import('./pdf') : null
  const source = pdf ? await pdf.openPdf(file) : null
  const doc = source?.doc
  let engine: Awaited<ReturnType<typeof createWorker>> | undefined
  try {
    const indices = doc ? pageIndices(opts.range,doc.numPages) : [0]
    const pages: string[] = []
    let current = 0
    progress(null,'Menyiapkan mesin OCR')
    engine = await createWorker(opts.language === 'both' ? ['ind','eng'] : opts.language,1,{
      workerPath:'/engine/ocr/worker.min.js',corePath:'/engine/ocr/tesseract-core-lstm.wasm.js',
      langPath:'/engine/ocr/lang',gzip:false,cacheMethod:'none',
      logger: event => {
        if (event.status === 'recognizing text') progress(Math.round((current+event.progress)/indices.length*100),'Mengenali teks')
      },
    })
    for (const index of indices) {
      const canvas = doc && pdf ? await pdf.renderPage(doc,index,opts.eco ? 1.4 : 2.1,true) : await imageCanvas(file,undefined,undefined,true)
      try { pages.push((await engine.recognize(canvas)).data.text.trim()) }
      finally { canvas.width = 0 }
      current++
    }
    if (!pages.some(Boolean)) throw Error('OCR tidak menemukan teks. Coba gunakan pindai atau foto yang lebih jelas.')
    return word(pages,stem(file.name)+'-ocr.docx')
  } finally {
    await engine?.terminate()
    await source?.close()
  }
}
