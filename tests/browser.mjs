/* npm run preview and FastAPI should already be running. */
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {chromium} from 'playwright'
import {localConversions,offlineSamples} from './local-cases.mjs'

const app = process.env.BERKASFLOW_WEB || 'http://localhost:4173'
const api = process.env.BERKASFLOW_API || 'http://localhost:8000'
const root = await mkdtemp(join(tmpdir(),'berkasflow-test-'))
const browser = await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH || undefined})
const context = await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:1000}})
const page = await context.newPage()
page.setDefaultTimeout(10000)
page.on('pageerror',e=>console.error('Browser:',e.message))
page.on('console',m=>{if(m.type()==='error') console.error('Console:',m.text())})
const examples = resolve('public/contoh')
const upload = files => page.locator('input[type=file]').setInputFiles(files.map(f=>typeof f==='string' ? join(examples,f) : f))
const button = name => page.getByRole('button',{name,exact:true})
const nav = name => page.locator('.topbar-nav').getByRole('menuitem',{name,exact:true}).click()
async function select(label, selector='.output-panel .ant-select') {
  await page.locator(selector).first().click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').getByText(label,{exact:true}).click()
}
async function clear() {
  const removers = page.getByRole('button',{name:/^Hapus .*\./})
  while (await removers.count()) await removers.first().click()
}
async function result(id, {server=false}={}) {
  await button('Konversi berkas').click()
  if (server) {
    await page.getByRole('dialog',{name:'Kirim berkas untuk dikonversi?'}).waitFor()
    await button('Kirim & konversi').click()
  }
  try { await button('Unduh hasil').waitFor({timeout:35000}) }
  catch (e) { throw Error(id+': '+await page.locator('main').innerText(),{cause:e}) }
  const pending = page.waitForEvent('download')
  await button('Unduh hasil').click()
  const download = await pending
  const path = join(root,id+'.'+download.suggestedFilename().split('.').at(-1))
  await download.saveAs(path)
  assert((await readFile(path)).length > 5)
  console.log('PASS', id)
}
async function check(id, ext, choice, options={}) {
  await clear()
  await upload(typeof ext==='string' ? [ext.includes('.') ? ext : 'studio.'+ext] : ext)
  await select(choice)
  if (options.range) await page.getByPlaceholder('Semua · contoh: 1-3,5').fill(options.range)
  if (options.size) await page.getByRole('spinbutton',{name:'Lebar (px)'}).fill(String(options.size))
  if (options.reorder) await page.getByRole('button',{name:'Naikkan pindai.pdf'}).click()
  await result(id,options)
}
try {
  await page.goto(new URL('#konverter',app).href)
  await page.evaluate(()=>navigator.serviceWorker.ready)
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  if (process.env.BERKASFLOW_SCREENSHOT) await page.screenshot({path:process.env.BERKASFLOW_SCREENSHOT,fullPage:true})
  await button('Berkas contoh').click()
  await page.getByText('studio.png',{exact:true}).waitFor()
  await nav('Jelajah')
  await page.getByRole('heading',{name:'Konversi berkas dalam satu tempat'}).waitFor()
  await nav('Olah Berkas')
  for (const label of ['Dokumen','Presentasi','PDF','Gambar','Notebook','Data']) {
    await page.getByRole('tab',{name:label,exact:true}).click()
    assert(await page.locator('.map-row:visible').count()>0)
  }
  await nav('Modul Offline')
  for (const name of ['PDF','Data','Notebook','Office','OCR']) {
    await button('Unduh '+name+' Tools').click()
    await page.locator('.module-card').filter({has:page.getByRole('heading',{name:name+' Tools',exact:true})})
      .getByText('Terpasang',{exact:true}).waitFor({timeout:80000})
  }
  await nav('Ruang Lokal')
  await page.getByText('Cache aplikasi inti',{exact:true}).waitFor()
  await button('Bersihkan cache sementara').click()
  await nav('Preferensi')
  await page.getByRole('switch',{name:'Mode hemat sumber daya'}).click()
  await page.reload()
  assert.equal(await page.getByRole('switch',{name:'Mode hemat sumber daya'}).getAttribute('aria-checked'),'true')
  await page.getByRole('switch',{name:'Mode hemat sumber daya'}).click()
  await page.getByRole('textbox',{name:'Alamat API'}).fill(api)
  await page.getByRole('switch',{name:'Mode server'}).click()
  await page.getByText('Server siap digunakan.',{exact:true}).waitFor()
  await nav('Olah Berkas')
  await check('docx-md','docx','README (Markdown)',{server:true})
  await check('md-docx','md','DOCX',{server:true})
  await check('md-pdf','md','PDF',{server:true})
  await check('docx-pdf','docx','PDF',{server:true})
  for (const [id,label] of [['png','PNG'],['jpg','JPG'],['pdf','PDF'],['zip','Paket presentasi (PDF + PNG)']])
    await check('pptx-'+id,'pptx',label,{range:id==='zip'?'3,1':'2',server:true})
  await check('ipynb-pdf','ipynb','PDF',{server:true})
  await localConversions(check,async()=>{
    await clear()
    await upload(['studio.pdf'])
    await select('Pisah PDF')
    await page.getByPlaceholder('Semua · contoh: 1-3,5').fill('2-3')
    await select('Satu PDF dari rentang pilihan','.output-panel .field:last-child .ant-select')
    await result('pdf-split-range')
  })
  await clear()
  await upload([{name:'invalid.exe',mimeType:'application/octet-stream',buffer:Buffer.from('x')}])
  await page.getByText('Format berkas tidak didukung.',{exact:true}).waitFor()
  await upload([{name:'large.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(10*1024*1024+1)}])
  await page.getByText('Ukuran berkas melebihi batas 10 MB total.',{exact:true}).waitFor()
  await upload([{name:'fake.png',mimeType:'image/png',buffer:Buffer.from('This is not an image')}])
  await button('Konversi berkas').click()
  await page.getByText('Berkas gambar tidak bisa dibaca.',{exact:true}).waitFor()
  await clear()
  await upload(['studio.pdf'])
  await page.getByPlaceholder('Semua · contoh: 1-3,5').fill('9')
  await button('Konversi berkas').click()
  await page.getByText('Rentang harus berada antara 1 dan 3.',{exact:true}).waitFor()
  await clear()
  await upload(Array.from({length:13},()=> 'studio.pdf'))
  await page.getByText('Maksimal 12 berkas.',{exact:true}).waitFor()
  await nav('Preferensi')
  await page.getByRole('textbox',{name:'Alamat API'}).fill('http://localhost:1')
  await page.getByText('Server tidak dapat dihubungi.',{exact:true}).waitFor()
  await nav('Olah Berkas')
  await clear()
  await upload(['studio.docx'])
  await select('PDF')
  assert(await button('Konversi berkas').isDisabled())
  await context.setOffline(true)
  await page.reload()
  await page.getByText('Offline',{exact:true}).waitFor()
  await offlineSamples(check)
  await context.setOffline(false)
  await nav('Modul Offline')
  await page.locator('.module-card').filter({has:page.getByRole('heading',{name:'Data Tools',exact:true})})
    .getByRole('button',{name:'Hapus modul'}).click()
  await button('Unduh Data Tools').waitFor()
  const mobile = await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true})
  await mobile.goto(app)
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
  await mobile.getByRole('button',{name:'Buka navigasi'}).click()
  await mobile.locator('.ant-drawer').getByRole('menuitem',{name:'Preferensi',exact:true}).click()
  await mobile.getByRole('heading',{name:'Preferensi',exact:true}).waitFor()
  console.log('PASS validasi, offline enam mesin, lepas modul, Drawer HP')
  console.log('OUTPUT_DIR='+root)
} finally { await browser.close() }
