/* Run against a production preview. FastAPI is not required. */
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {chromium} from 'playwright'
import {localConversions,offlineSamples} from './local-cases.mjs'

const app = process.env.BERKASFLOW_WEB || 'http://localhost:4173/'
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--no-sandbox']})
const context = await browser.newContext({reducedMotion:'reduce',acceptDownloads:true})
const page = await context.newPage()
const root = await mkdtemp(join(tmpdir(),'berkasflow-offline-'))
page.setDefaultTimeout(45_000)
const button = name=>page.getByRole('button',{name,exact:true})
const nav = name=>page.locator('.topbar-nav').getByRole('menuitem',{name,exact:true}).click()

const upload = files=>page.locator('input[type=file]').setInputFiles(files.map(file=>
  typeof file==='string'?resolve('public/contoh',file):file))
const range = page.getByPlaceholder('Semua · contoh: 1-3,5')
const convertButton = button('Konversi berkas')
const clear = async ()=>{
  const removers = page.getByRole('button',{name:/^Hapus .*\./})
  while (await removers.count()) await removers.first().click()
}
async function select(format,selector='.output-panel .ant-select') {
  await page.locator(selector).first().click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').getByText(format,{exact:true}).click()
}
async function result(id) {
  await convertButton.click()
  const downloadButton = button('Unduh hasil')
  try { await downloadButton.waitFor() }
  catch (error) { throw Error(id+': '+await page.locator('main').innerText(),{cause:error}) }
  const [download] = await Promise.all([page.waitForEvent('download'),downloadButton.click()])
  const path = join(root,id+'.'+download.suggestedFilename().split('.').at(-1))
  await download.saveAs(path)
  assert.ok((await readFile(path)).length>5)
  console.log('PASS offline',id)
}
async function check(id,ext,format,options={}) {
  await clear()
  await upload(typeof ext==='string'?[ext.includes('.')?ext:'studio.'+ext]:ext)
  await select(format)
  if (options.range) await range.fill(options.range)
  if (options.size) await page.getByRole('spinbutton',{name:'Lebar (px)'}).fill(String(options.size))
  if (options.hdScale) await select(options.hdScale,'.output-panel .field:has([aria-label="Skala resolusi"]) .ant-select')
  if (options.pdfMode) await select(options.pdfMode,'.output-panel .field:has([aria-label="Mode kompresi PDF"]) .ant-select')
  if (options.reorder) await button('Naikkan pindai.pdf').click()
  await result(id)
}
async function checkValidation() {
  await clear()
  for (const [file,error] of [
    [{name:'invalid.exe',mimeType:'application/octet-stream',buffer:Buffer.from('x')},'Format berkas tidak didukung.'],
    [{name:'kosong.png',mimeType:'image/png',buffer:Buffer.alloc(0)},'Berkas kosong tidak dapat diproses.'],
    [{name:'besar.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(10*1024*1024+1)},'Ukuran berkas melebihi batas 10 MB total.'],
  ]) {
    await upload([file])
    await page.getByText(error,{exact:true}).waitFor()
  }
  await upload(Array.from({length:13},()=> 'studio.pdf'))
  await page.getByText('Maksimal 12 berkas.',{exact:true}).waitFor()
  await upload([{name:'palsu.png',mimeType:'image/png',buffer:Buffer.from('This is not an image')}])
  await convertButton.click()
  await page.getByText('Berkas gambar tidak bisa dibaca.',{exact:true}).waitFor()
  await clear()
  await upload(['studio.pdf'])
  await range.fill('9')
  await convertButton.click()
  await page.getByText('Rentang harus berada antara 1 dan 3.',{exact:true}).waitFor()
  await clear()
  console.log('PASS offline: format, berkas kosong/rusak, batas ukuran/jumlah, dan rentang halaman')
}

try {
  await page.goto(new URL('#modul',app).href)
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  const bundles = await page.evaluate(()=>fetch('/modules.json').then(response=>response.json()))
  assert.ok(Object.keys(bundles.pdf.assets).some(url=>url.startsWith('/engine/pdf/cmaps/')))
  assert.ok(Object.keys(bundles.pdf.assets).some(url=>url.startsWith('/engine/pdf/standard_fonts/')))
  for (const path of [
    '/engine/ocr/worker.min.js','/engine/ocr/tesseract-core-lstm.wasm.js','/engine/ocr/tesseract-core-lstm.wasm',
    '/engine/ocr/lang/ind.traineddata','/engine/ocr/lang/eng.traineddata',
  ]) assert.ok(bundles.ocr.assets[path]>0,path)
  for (const [id,title] of Object.entries({pdf:'PDF Tools',data:'Data Tools',notebook:'Notebook Tools',office:'Office Tools',ocr:'OCR Tools'})) {
    await button('Unduh '+title).click()
    await page.locator('.module-card').filter({has:page.getByRole('heading',{name:title,exact:true})})
      .getByText('Terpasang',{exact:true}).waitFor()
    const files = await page.evaluate(async ({id,version})=>{
      const cache = await caches.open(`berkasflow-module-${id}-${version}`)
      return (await cache.keys()).map(request=>new URL(request.url).pathname).sort()
    },{id,version:bundles[id].version})
    assert.deepEqual(files,[...Object.keys(bundles[id].assets),'/__ready__'].sort())
    console.log('PASS download',title,files.length-1,'assets')
  }

  await context.setOffline(true)
  await page.reload()
  await page.getByRole('status').getByText('Offline',{exact:true}).waitFor()
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.module-card .ant-tag'))
    .filter(tag=>tag.textContent==='Terpasang').length===5)
  assert.equal(await page.evaluate(()=>fetch('/contoh/studio.png').then(response=>response.ok)),true)
  await nav('Olah Berkas')
  await localConversions(check,async()=>{
    await clear()
    await upload(['studio.pdf'])
    await select('Pisah PDF')
    await range.fill('2-3')
    await select('Satu PDF dari rentang pilihan','.output-panel .field:last-child .ant-select')
    await result('pdf-split-range')
  })
  await offlineSamples(check)
  await check('hd-png','png','Tingkatkan HD')
  await check('hd-jpg','jpg','Tingkatkan HD',{hdScale:'Hingga 3×'})
  await check('hd-webp','webp','Tingkatkan HD',{hdScale:'Hingga 1.5×'})
  await check('compress-pdf-text','pdf','Kompres PDF')
  await check('compress-pdf-scan','pindai.pdf','Kompres PDF',{pdfMode:'Lebih kecil untuk PDF pindai'})
  await check('zip-one-file','csv','Buat arsip ZIP')
  await check('zip-mixed',['studio.png','studio.csv','studio.docx'],'Buat arsip ZIP')
  await clear()
  await upload(['studio.csv'])
  await select('Buat arsip ZIP')
  await upload(['studio.pdf'])
  await page.getByText('2 berkas',{exact:true}).waitFor()
  await result('zip-sequential')
  await checkValidation()

  await nav('Modul Offline')
  const dataTools = page.locator('.module-card').filter({has:page.getByRole('heading',{name:'Data Tools',exact:true})})
  await dataTools.getByRole('button',{name:'Hapus modul'}).click()
  const installData = button('Unduh Data Tools')
  await installData.waitFor()
  assert.equal(await installData.isDisabled(),true)
  await nav('Olah Berkas')
  await upload(['studio.csv'])
  await page.getByText('Operasi ini memerlukan Data Tools.',{exact:true}).waitFor()
  assert.equal(await convertButton.isDisabled(),true)
  await context.setOffline(false)
  await nav('Modul Offline')
  await installData.click()
  await dataTools.getByText('Terpasang',{exact:true}).waitFor()
  await context.setOffline(true)
  await nav('Olah Berkas')
  await check('offline-reinstalled-data','csv','JSON')
  console.log('PASS hapus dan unduh ulang modul, lalu konversi offline')
  console.log('OUTPUT_DIR='+root)
} finally {
  await browser.close()
}
