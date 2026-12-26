/* Run against the production preview. */
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {chromium} from 'playwright'

const app = process.env.BERKASFLOW_WEB || 'http://localhost:4173/'
const screenshotFolder = process.env.BERKASFLOW_REEF_SCREENSHOTS
const browser = await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH || undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
})

function button(page,name) {
  return page.getByRole('button',{name,exact:true})
}

async function navigate(page,name,mobile=false) {
  let scope = page.locator('.topbar-nav')
  if (mobile) {
    await button(page,'Buka navigasi').click()
    scope = page.getByRole('dialog')
  }
  await scope.getByRole('menuitem',{name,exact:true}).click()
}

async function convert(page) {
  const pending = page.waitForEvent('filechooser')
  await page.getByText('Pilih berkas',{exact:true}).last().click()
  await (await pending).setFiles(resolve('public/contoh/studio.png'))
  await page.getByText('studio.png',{exact:true}).waitFor()
  await page.locator('.output-panel .ant-select').first().click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').getByText('JPG',{exact:true}).click()
  await button(page,'Konversi berkas').click()
  const ready = page.waitForEvent('download')
  await button(page,'Unduh hasil').click()
  const download = await ready
  assert.match(download.suggestedFilename(),/\.jpg$/)
  assert.deepEqual((await readFile(await download.path())).subarray(0,3),Buffer.from([255,216,255]))
}

async function checkRendering(page) {
  const rendering = ()=>page.evaluate(()=>window.reefDrawCalls)
  async function stopped() {
    // Allow an already queued frame to finish after visibility changes.
    await page.waitForTimeout(150)
    const before = await rendering()
    await page.waitForTimeout(150)
    assert.equal(await rendering(),before)
  }
  await page.waitForFunction(()=>window.reefDrawCalls>0)
  await page.locator('.guide').scrollIntoViewIfNeeded()
  const before = await rendering()
  await page.waitForFunction(count=>window.reefDrawCalls>count,before)
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await stopped()
  await page.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const inactiveCount = await rendering()
  await page.waitForFunction(count=>window.reefDrawCalls>count,inactiveCount)
}

try {
  for (const mobile of [false,true]) {
    const page = await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},
      isMobile:mobile,hasTouch:mobile,acceptDownloads:true,serviceWorkers:'block'})
    page.setDefaultTimeout(12000)
    const errors = []
    const models = []
    page.on('pageerror',error=>errors.push(error.message))
    page.on('request',request=>{if (request.url().endsWith('.glb')) models.push(request.url())})
    if (!mobile) await page.addInitScript(()=>{
      window.reefDrawCalls = 0
      for (const method of ['drawElements','drawArrays']) {
        const draw = WebGL2RenderingContext.prototype[method]
        WebGL2RenderingContext.prototype[method] = function (...args) {
          window.reefDrawCalls++
          return draw.apply(this,args)
        }
      }
    })
    await page.goto(new URL('#konverter',app).href)
    await page.getByRole('heading',{name:'Olah Berkas',exact:true}).waitFor()
    await page.locator('.reef-canvas-ready').waitFor()
    await page.waitForFunction(()=>document.querySelector('.reef-canvas-ready')?.width>300)
    assert.ok(await page.locator('.reef-canvas-ready').evaluate(canvas=>{
      const bounds = canvas.getBoundingClientRect()
      return bounds.width===innerWidth && bounds.height===innerHeight && canvas.width*canvas.height<=1_050_000
    }))
    assert.match(await page.locator('.upload-panel').evaluate(panel=>getComputedStyle(panel).backgroundColor),/rgba\(.+, 0\.71\)/)
    assert.equal(models.length,1)
    await page.evaluate(()=>{window.initialReefCanvas = document.querySelector('.reef-canvas')})
    for (const name of ['Daftar Format','Modul Offline','Ruang Lokal','Preferensi','Jelajah']) {
      await navigate(page,name,mobile)
      await page.getByRole('heading',{name:name==='Jelajah'?'Konversi berkas dalam satu tempat':name,exact:true,level:1}).waitFor()
      assert.ok(await page.locator('.reef-canvas-ready').evaluate(canvas=>canvas===window.initialReefCanvas))
      if (screenshotFolder && name==='Modul Offline') {
        await page.screenshot({path:join(screenshotFolder,mobile?'reef-modules-mobile.png':'reef-modules-desktop.png'),timeout:30000})
      }
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    if (screenshotFolder) {
      await page.screenshot({path:join(screenshotFolder,mobile?'reef-mobile.png':'reef-desktop.png'),timeout:30000})
    }
    if (!mobile) await checkRendering(page)
    await button(page,'Jeda animasi').click()
    await button(page,'Putar animasi').waitFor()
    assert.equal(await page.locator('.reef-canvas').isVisible(),false)
    assert.equal(await page.locator('.reef-illustration').isVisible(),true)
    assert.equal(await page.locator('.reef-environment').getAttribute('data-motion'),'static')
    await navigate(page,'Modul Offline',mobile)
    await button(page,'Putar animasi').waitFor()
    assert.equal(await page.locator('.reef-canvas').isVisible(),false)
    await navigate(page,'Jelajah',mobile)
    await button(page,'Putar animasi').press('Enter')
    await page.locator('.reef-canvas-ready').waitFor()
    await button(page,'Mulai konversi').click()
    await page.waitForFunction(()=>document.querySelector('.converter-workbench').getBoundingClientRect().top<80)
    await convert(page)

    await button(page,'Gambar (PNG)').click()
    await page.getByRole('heading',{name:'Daftar Format',exact:true,level:1}).waitFor()
    assert.equal(await page.getByRole('tab',{name:'Gambar',exact:true}).getAttribute('aria-selected'),'true')
    assert.ok(await page.locator('.reef-canvas-ready').evaluate(canvas=>canvas===window.initialReefCanvas))
    for (const name of ['Dokumen','Presentasi','PDF','Gambar','Notebook','Data']) {
      await page.getByRole('tab',{name,exact:true}).click()
      assert.ok(await page.locator('.map-row:visible').count()>0)
    }
    await navigate(page,'Preferensi',mobile)
    await page.getByRole('switch',{name:'Animasi laut 3D'}).click()
    await page.reload()
    assert.equal(await page.getByRole('switch',{name:'Animasi laut 3D'}).getAttribute('aria-checked'),'false')
    await navigate(page,'Jelajah',mobile)
    assert.equal(await page.locator('.reef-illustration').isVisible(),true)
    assert.equal(await page.locator('.reef-canvas').count(),0)
    await button(page,'Mulai konversi').click()
    await convert(page)

    await navigate(page,'Preferensi',mobile)
    await page.getByRole('switch',{name:'Mode hemat sumber daya'}).click()
    await page.getByRole('switch',{name:'Animasi laut 3D'}).click()
    await navigate(page,'Jelajah',mobile)
    assert.equal(await page.locator('.reef-illustration').isVisible(),true)
    assert.equal(await page.locator('.reef-canvas').count(),0)
    assert.equal(models.length,1)
    assert.deepEqual(errors,[])
    await page.close()
    console.log(`PASS ${mobile?'ponsel':'desktop'}: navigasi, enam kategori, jeda, preferensi, dan unggah–unduh JPG pada kedua mode`)
  }

  const reduced = await browser.newPage({reducedMotion:'reduce',serviceWorkers:'block'})
  await reduced.goto(new URL('#beranda',app).href)
  await reduced.locator('.reef-illustration').waitFor()
  assert.equal(await reduced.locator('.reef-canvas').count(),0)
  await reduced.close()

  const unavailable = await browser.newPage({serviceWorkers:'block'})
  await unavailable.route('**/*.glb',route=>route.abort())
  await unavailable.goto(new URL('#modul',app).href)
  await unavailable.locator('.reef-illustration').waitFor()
  await button(unavailable,'Jeda animasi').waitFor({state:'hidden'})
  assert.equal(await unavailable.locator('.reef-canvas').count(),0)
  await unavailable.close()

  const noWebgl = await browser.newPage({serviceWorkers:'block'})
  await noWebgl.addInitScript(()=>{
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type,...args) {
      return type.startsWith('webgl')?null:original.call(this,type,...args)
    }
  })
  await noWebgl.goto(new URL('#beranda',app).href)
  await noWebgl.locator('.reef-illustration').waitFor()
  await button(noWebgl,'Jeda animasi').waitFor({state:'hidden'})
  assert.equal(await noWebgl.locator('.reef-canvas').count(),0)
  await noWebgl.close()

  const offline = await browser.newContext({reducedMotion:'reduce'})
  const offlinePage = await offline.newPage()
  await offlinePage.goto(app)
  await offlinePage.getByRole('heading',{name:'Konversi berkas dalam satu tempat',exact:true}).waitFor()
  await offlinePage.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  await offline.setOffline(true)
  await offlinePage.goto(new URL('#beranda',app).href)
  await offlinePage.waitForFunction(()=>document.querySelector('.reef-illustration')?.naturalWidth>0)
  await offlinePage.getByRole('status').getByText('Offline',{exact:true}).waitFor()
  await offline.close()
  console.log('PASS gambar statis: reduced motion, aset gagal, WebGL tidak tersedia, dan Jelajah offline')
} finally {
  await browser.close()
}
