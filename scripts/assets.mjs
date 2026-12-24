import { cp, mkdir, rm } from 'node:fs/promises'
const pdf = 'public/engine/pdf'
const ocr = 'public/engine/ocr'
await mkdir(pdf,{recursive:true})
await mkdir(ocr+'/lang',{recursive:true})
for (const folder of ['cmaps','standard_fonts','wasm','iccs']) await cp('node_modules/pdfjs-dist/'+folder,pdf+'/'+folder,{recursive:true})
await cp('node_modules/tesseract.js/dist/worker.min.js',ocr+'/worker.min.js')
for (const file of ['tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm','LICENSE']) await cp('node_modules/tesseract.js-core/'+file,ocr+'/'+file)
for (const lang of ['ind','eng']) {
  const destination = `${ocr}/lang/${lang}.traineddata`
  // Tesseract detects gzip from the bytes. Avoid a .gz URL so static servers
  // do not decode the model as HTTP Content-Encoding before it is cached.
  await cp(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,destination)
  await rm(destination+'.gz',{force:true})
}
