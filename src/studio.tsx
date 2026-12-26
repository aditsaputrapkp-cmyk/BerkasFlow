import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Alert, App, Button, Collapse, Drawer, Input, InputNumber, Menu, Progress, Result, Select, Slider,
  Spin, Steps, Switch, Tabs, Tag, Tooltip, Upload,
} from 'antd'
import {
  AppstoreOutlined, ArrowDownOutlined, ArrowRightOutlined, ArrowUpOutlined, BarsOutlined,
  CloudDownloadOutlined, CloudUploadOutlined, DatabaseOutlined, DeleteOutlined, DownloadOutlined, ExperimentOutlined,
  FileExcelOutlined, FileImageOutlined, FileOutlined, FilePdfOutlined, FileTextOutlined, FolderOpenOutlined,
  CompassOutlined, HddOutlined, HomeOutlined, InfoCircleOutlined, LaptopOutlined, MenuOutlined, PauseOutlined, PlayCircleOutlined, ReadOutlined, RedoOutlined,
  SafetyCertificateOutlined, SettingOutlined, SlidersOutlined, SwapOutlined, ThunderboltOutlined,
} from '@ant-design/icons'
import { bundleSize, clearTemp, installedBundles, installBundle, manifest, removeBundle, storage, type Bundles } from './cache'
import {
  defaults, groups, humanSize, mergeOperation, modules, normalize, operations,
  type Group, type Module, type Operation, type Options, type Output,
} from './catalog'
import { convert, validate } from './run'
import ReefHero from './reef-hero'
import {useReefAnimation} from './reef-animation'
import reefPanorama from './assets/terumbu-panorama.webp'

const views = [
  {key:'beranda',name:'Jelajah',icon:<HomeOutlined aria-hidden="true"/>},
  {key:'konverter',name:'Olah Berkas',icon:<SwapOutlined aria-hidden="true"/>},
  {key:'format',name:'Daftar Format',icon:<CompassOutlined aria-hidden="true"/>},
  {key:'modul',name:'Modul Offline',icon:<AppstoreOutlined aria-hidden="true"/>},
  {key:'penyimpanan',name:'Ruang Lokal',icon:<HddOutlined aria-hidden="true"/>},
  {key:'pengaturan',name:'Preferensi',icon:<SettingOutlined aria-hidden="true"/>},
] as const
type View = typeof views[number]['key']
type InstallPrompt = Event & { prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}> }
type Prefs = {eco:boolean;seaAnimation:boolean;serverEnabled:boolean;endpoint:string}
const preset:Prefs = {eco:false,seaAnimation:true,serverEnabled:false,endpoint:import.meta.env.VITE_API_URL ?? ''}
const publicApi = location.hostname === 'berkasflow.vercel.app' ? 'https://berkasflow-api.vercel.app' : ''
const sampleFor:Record<Group,string> = {Dokumen:'docx',Presentasi:'pptx',PDF:'pdf',Gambar:'png',Notebook:'ipynb',Data:'csv'}
const groupIcons: Record<Group,ReactNode> = {Dokumen:<FileTextOutlined aria-hidden="true"/>,Presentasi:<BarsOutlined aria-hidden="true"/>,PDF:<FilePdfOutlined aria-hidden="true"/>,Gambar:<FileImageOutlined aria-hidden="true"/>,Notebook:<ReadOutlined aria-hidden="true"/>,Data:<FileExcelOutlined aria-hidden="true"/>}
const guidance = [
  {key:'mulai',label:'Konversi berkas dalam 4 langkah',children:<ol className="guide-steps">
    <li>Klik <strong>Pilih berkas</strong> atau gunakan <strong>Berkas contoh</strong> untuk mencoba.</li>
    <li>Pilih <strong>Format tujuan</strong>. Isi opsi tambahan jika diperlukan.</li>
    <li>Klik <strong>Konversi berkas</strong> dan tunggu sampai hasil siap.</li>
    <li>Klik <strong>Unduh hasil</strong>. Jika hasilnya ZIP, buka ZIP untuk melihat semua berkas.</li>
  </ol>},
  {key:'offline',label:'Unduh modul agar bisa dipakai offline',children:<div className="guide-copy">
    <p>Saat masih terhubung ke internet, buka <strong>Modul Offline</strong>, klik <strong>Unduh</strong> pada modul yang diperlukan, lalu tunggu status <strong>Terpasang</strong>.</p>
    <ul className="guide-steps">
      <li><strong>PDF Tools</strong> untuk pekerjaan PDF. Untuk mengenali teks dari PDF pindai, pasang <strong>OCR Tools</strong> juga.</li>
      <li><strong>Office Tools</strong> untuk mengambil teks DOCX atau PPTX. <strong>Data Tools</strong> untuk CSV, JSON, dan XLSX. <strong>Notebook Tools</strong> untuk IPYNB ke Markdown.</li>
      <li>Ubah format, ukuran, atau kompres PNG, JPG, dan WebP langsung dari browser. Gabung gambar ke PDF memakai <strong>PDF Tools</strong>.</li>
    </ul>
    <p>Di <strong>Daftar Format</strong>, status <strong>Siap offline</strong> berarti operasi itu bisa dijalankan tanpa internet di browser ini. Operasi berstatus <strong>Perlu server</strong> membutuhkan koneksi dan server aktif.</p>
  </div>},
  {key:'kompres-hd',label:'Kompres berkas atau tingkatkan resolusi gambar',children:<ul className="guide-steps">
    <li><strong>Kompres gambar</strong> mengurangi ukuran PNG, JPG, atau WebP. Coba turunkan kualitas jika ingin berkas lebih ringan.</li>
    <li><strong>Kompres PDF</strong> menyediakan mode yang menjaga teks dan mode lebih kecil untuk PDF pindai. Mode pindai mengubah halaman menjadi gambar jika hasilnya lebih kecil.</li>
    <li><strong>Buat arsip ZIP</strong> menyatukan hingga 12 berkas yang didukung. Berkas di dalam arsip tetap dalam format asal.</li>
    <li><strong>Tingkatkan HD</strong> memperbesar gambar dan mempertajam tepi. Resolusi mengikuti batas 16 megapiksel dan detail yang hilang dari gambar asli tidak bisa dipulihkan.</li>
  </ul>},
  {key:'bantuan',label:'Jika unduhan atau konversi belum berhasil',children:<ul className="guide-steps">
    <li>Jika unduhan modul gagal, pastikan internet tersambung. Buka kembali <strong>Modul Offline</strong> dan klik <strong>Unduh</strong> lagi.</li>
    <li>Jika tombol konversi belum aktif, periksa format tujuan, berkas yang dipilih, dan pesan di bawah pengaturan output.</li>
    <li>Ukuran semua berkas maksimal <strong>10 MB</strong>. Untuk menggabungkan berkas, masukkan hingga 12 PDF atau hingga 12 gambar dalam satu konversi.</li>
    <li>Jika unduhan hasil selesai, cari berkas di daftar unduhan browser. Buka hasilnya dan periksa halaman, gambar, serta teks yang terbaca.</li>
  </ul>},
  {key:'halaman',label:'Pilih halaman atau slide tertentu',children:<p className="guide-copy">Isi <strong>Rentang halaman</strong> atau <strong>Rentang slide</strong> dengan <code>1-3,5</code> untuk memilih 1, 2, 3, dan 5. Kosongkan kolom untuk memilih semuanya. Untuk penggabungan, atur urutan berkas dengan tombol naik dan turun.</p>},
  {key:'notebook',label:'Buka hasil Notebook dan README',children:<p className="guide-copy">Ekspor Notebook mengambil kode, catatan, dan output teks yang sudah tersimpan. Buka hasil Markdown (.md) di editor teks atau penampil Markdown.</p>},
]
function currentView(): View {
  const hash = location.hash.slice(1).split('/')[0]
  return views.find(v=>v.key===hash)?.key ?? 'beranda'
}
function loadPrefs():Prefs {
  try { return {...preset,...JSON.parse(localStorage.getItem('berkasflow-prefs') ?? '{}')} }
  catch { return preset }
}
function serverUrl(value:string) {
  try {
    const url = new URL(value)
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return ''
    if (url.protocol === 'http:' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname)) return ''
    return url.href.replace(/\/$/,'')
  } catch { return '' }
}
function PageTitle({title,subtitle,action}:{title:string;subtitle:string;action?:ReactNode}) {
  return <div className="page-title"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}
function CardTitle({icon,title,detail}:{icon:ReactNode;title:string;detail:string}) {
  return <div className="card-title"><span className="title-icon">{icon}</span><div><h2>{title}</h2><p>{detail}</p></div></div>
}
function OperationStatus({op,installed,online,serverReady}:{op:Operation;installed:Module[];online:boolean;serverReady:boolean}) {
  if (op.server) return <Tag color={serverReady && online ? 'green':'blue'}>{serverReady && online?'Server siap':'Perlu server'}</Tag>
  const missing = op.modules?.filter(id=>!installed.includes(id))
  if (missing?.length) return <Tag color="purple">Perlu modul</Tag>
  return <Tag color="green">Siap offline</Tag>
}

export default function Studio() {
  const {message,modal} = App.useApp()
  const [view,setView] = useState<View>(currentView)
  const [drawer,setDrawer] = useState(false)
  const [online,setOnline] = useState(navigator.onLine)
  const [pwa,setPwa] = useState<InstallPrompt>()
  const [standalone,setStandalone] = useState(matchMedia('(display-mode: standalone)').matches)
  const [bundles,setBundles] = useState<Bundles>()
  const [installed,setInstalled] = useState<Module[]>([])
  const [downloads,setDownloads] = useState<Partial<Record<Module,number>>>({})
  const busyModules = useRef(new Set<Module>())
  const [moduleError,setModuleError] = useState('')
  const [disk,setDisk] = useState<Awaited<ReturnType<typeof storage>>>()
  const [prefs,setPrefs] = useState(loadPrefs)
  const reef = useReefAnimation(prefs.seaAnimation,prefs.eco)
  const animationLabel = reef.paused?'Putar animasi':'Jeda animasi'
  const [health,setHealth] = useState<{url:string;operations:string[]}>()
  const [checking,setChecking] = useState(false)
  const [files,setFiles] = useState<File[]>([])
  const [opId,setOpId] = useState('')
  const [opts,setOpts] = useState<Options>(defaults)
  const [group,setGroup] = useState<Group>('Dokumen')
  const [sample,setSample] = useState('png')
  const [loadingSample,setLoadingSample] = useState(false)
  const [running,setRunning] = useState(false)
  const runLock = useRef(false)
  const [percent,setPercent] = useState<number|null>(null)
  const [processLabel,setProcessLabel] = useState('Memproses berkas')
  const [result,setResult] = useState<Output>()
  const [error,setError] = useState('')
  const workbench = useRef<HTMLElement>(null)
  const map = useRef<HTMLElement>(null)
  const guide = useRef<HTMLElement>(null)
  const api = publicApi || serverUrl(prefs.endpoint)
  const serverEnabled = !!publicApi || prefs.serverEnabled
  const serverReady = serverEnabled && health?.url === api && health.operations.length > 0
  const ext = files[0] ? normalize(files[0].name) : ''
  const baseOps = operations(ext)
  const merge = mergeOperation(files.map(file=>normalize(file.name)))
  const allowed = baseOps.filter(item=>files.length<2 || item.id===merge || item.id==='archive-zip')
  const op = allowed.find(item=>item.id===opId) ?? allowed[0]
  const missing = op?.modules?.filter(id=>!installed.includes(id)) ?? []
  const total = files.reduce((sum,file)=>sum+file.size,0)
  const stage = result ? 3 : running ? 2 : files.length ? 1 : 0

  useEffect(()=>{
    const hash = ()=>setView(currentView())
    const connectivity = ()=>setOnline(navigator.onLine)
    const install = (event: Event)=>{event.preventDefault();setPwa(event as InstallPrompt)}
    const completed = ()=>{setPwa(undefined);setStandalone(true)}
    window.addEventListener('hashchange',hash)
    window.addEventListener('online',connectivity)
    window.addEventListener('offline',connectivity)
    window.addEventListener('beforeinstallprompt',install)
    window.addEventListener('appinstalled',completed)
    return ()=>{
      window.removeEventListener('hashchange',hash)
      window.removeEventListener('online',connectivity)
      window.removeEventListener('offline',connectivity)
      window.removeEventListener('beforeinstallprompt',install)
      window.removeEventListener('appinstalled',completed)
    }
  },[])
  useEffect(()=>{ localStorage.setItem('berkasflow-prefs',JSON.stringify(prefs)) },[prefs])
  useEffect(()=>{
    let active = true
    manifest().then(async list=>{
      const installed = await installedBundles(list)
      if (active) {setBundles(list);setInstalled(installed);setModuleError('')}
    }).catch(()=>{if(active)setModuleError('Daftar modul belum bisa dibaca. Muat ulang saat online.')})
    return ()=>{active=false}
  },[online])
  useEffect(()=>{
    if (view==='penyimpanan') storage().then(setDisk).catch(()=>message.error('Statistik penyimpanan tidak dapat dibaca.'))
  },[view,installed,message])
  useEffect(()=>{
    if (!api || !online || !serverEnabled) return
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(()=>controller.abort(),6000)
    setChecking(true)
    fetch(api+'/health',{signal:controller.signal,cache:'no-store'}).then(async r=>{
      if (!r.ok) throw Error()
      const data = await r.json()
      if (data.status !== 'ok' || !Array.isArray(data.operations)) throw Error()
      if (active) setHealth({url:api,operations:data.operations})
    }).catch(()=>{if(active)setHealth(current=>current?.url===api ? undefined : current)})
      .finally(()=>{clearTimeout(timer);if (active) setChecking(false)})
    return ()=>{active=false;clearTimeout(timer);controller.abort();setChecking(false)}
  },[api,online,serverEnabled])

  function go(next:View,section?:'map'|'guide'|'workbench') {
    setView(next);setDrawer(false)
    if (location.hash !== '#'+next) history.pushState(null,'','#'+next)
    if (section) requestAnimationFrame(()=>{
      const target = {map,guide,workbench}[section].current
      if (section==='workbench') target?.focus({preventScroll:true})
      target?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    })
    else window.scrollTo({top:0,behavior:'instant'})
  }
  async function saveModule(id:Module) {
    if (!bundles || busyModules.current.has(id)) return
    busyModules.current.add(id)
    setDownloads(old=>({...old,[id]:0}))
    try {
      await installBundle(id,bundles[id],n=>setDownloads(old=>({...old,[id]:n})))
      setInstalled(await installedBundles(bundles))
      message.success('Modul terpasang.')
    } catch (e) { message.error(e instanceof Error ? e.message : 'Modul gagal diunduh.') }
    finally {
      busyModules.current.delete(id)
      setDownloads(old=>{const copy={...old};delete copy[id];return copy})
    }
  }
  async function deleteModule(id:Module) {
    if (!bundles || busyModules.current.has(id)) return
    try { await removeBundle(id,bundles[id]);setInstalled(await installedBundles(bundles));message.success('Modul dihapus.') }
    catch { message.error('Modul gagal dihapus.') }
  }
  async function installApp() {
    if (!pwa) {
      modal.info({title:'Pasang BerkasFlow',content:'Buka menu browser dan pilih Instal aplikasi atau Tambahkan ke layar utama jika tersedia. Pemasangan membutuhkan HTTPS atau localhost.'})
      return
    }
    await pwa.prompt()
    if ((await pwa.userChoice).outcome==='accepted') setStandalone(true)
    setPwa(undefined)
  }
  function changeFiles(next:File[]) {
    if (runLock.current) return
    try {
      if (next.length) validate(next)
      const oldExt = files[0] && normalize(files[0].name)
      const newExt = next[0] && normalize(next[0].name)
      if (newExt!==oldExt || next.length === 0) {setOpId('');setOpts(defaults)}
      if (next.length>1) setOpId(opId==='archive-zip'?'archive-zip':mergeOperation(next.map(file=>normalize(file.name))) ?? 'archive-zip')
      setFiles(next); setError('');setResult(undefined)
    } catch(e) {setError((e as Error).message)}
  }
  function accept(incoming: File[]) {
    const all = [...files,...incoming]
    const append = op?.id==='archive-zip' || mergeOperation(all.map(file=>normalize(file.name)))
    changeFiles(incoming.length===1 && !append ? incoming : all)
  }
  function move(index:number,direction:number) {
    const list = [...files]
    const swap = index + direction
    if (swap<0 || swap>=list.length) return
    ;[list[index],list[swap]] = [list[swap],list[index]]
    changeFiles(list)
  }
  async function demo(ext = sample, selected?: Operation, onHome = false) {
    if (runLock.current) return
    if (onHome) go('beranda','workbench')
    else go('konverter')
    setLoadingSample(true)
    try {
      const url = ext==='scan' ? '/contoh/pindai.pdf' : '/contoh/studio.'+ext
      const res = await fetch(url)
      if (!res.ok) throw Error()
      changeFiles([new File([await res.blob()],url.split('/').at(-1)!)])
      if (selected) {setOpId(selected.id);setOpts(defaults)}
    } catch {setError('Berkas contoh tidak tersedia saat ini.')}
    finally {setLoadingSample(false)}
  }
  function openFormat(source:string, item:Operation) {
    if (runLock.current) return
    if (item.modules?.some(id=>!installed.includes(id))) {go('modul');return}
    if (item.server && (!serverReady || !online || !health?.operations.includes(item.id))) {go('pengaturan');return}
    if (ext===source && allowed.some(option=>option.id===item.id)) {
      setOpId(item.id);setOpts(defaults);setError('');setResult(undefined);go('konverter')
    } else {
      void demo(item.id==='ocr-pdf' ? 'scan' : source.toLowerCase(),item)
    }
  }
  function update(key:keyof Options,value:Options[keyof Options]) {
    setOpts(old=>({...old,[key]:value}));setResult(undefined);setError('')
  }
  async function process(selected:Operation) {
    if (runLock.current) return
    runLock.current=true
    setRunning(true);setError('');setResult(undefined);setPercent(null);setProcessLabel('Memproses berkas')
    try {
      const output = await convert(files,selected,{...opts,eco:prefs.eco},(value,label)=>{
        setPercent(value);if(label)setProcessLabel(label)
      },selected.server ? api : undefined)
      setResult(output)
    } catch(e) {
      const msg = e instanceof Error ? e.message : ''
      setError(!msg || e instanceof SyntaxError || /failed to fetch|invalid pdf|password|encrypted|error load/i.test(msg)
        ? 'Berkas tidak dapat dibaca. Periksa format, isi, atau kata sandi berkas.' : msg)
    } finally {runLock.current=false;setRunning(false)}
  }
  function start() {
    if (!op || missing.length || running) return
    if (op.server) {
      if (!serverReady || !online || !health.operations.includes(op.id)) {
        setError('Server belum tersedia untuk operasi ini. Periksa koneksi dan status server di Preferensi.');return
      }
      modal.confirm({title:'Kirim berkas untuk dikonversi?',content:`Berkas “${files[0].name}” akan dikirim ke ${api} untuk diproses.`,okText:'Kirim & konversi',cancelText:'Batal',onOk:()=>process(op)})
    } else void process(op)
  }
  function download() {
    if (!result) return
    const link = document.createElement('a')
    const url = URL.createObjectURL(result.blob)
    link.href=url;link.download=result.name
    document.body.append(link);link.click();link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  }
  function resetPrefs() {
    modal.confirm({title:'Reset preferensi?',content:'Preferensi akan kembali ke pengaturan awal.',okText:'Reset',cancelText:'Batal',
      onOk:()=>{setPrefs({...preset});setHealth(undefined);message.success('Preferensi direset.')}})
  }
  const home = view==='beranda'
  const nav = (horizontal = false)=><nav className={horizontal?'topbar-nav':undefined} aria-label="Navigasi utama">
    <Menu mode={horizontal?'horizontal':'inline'} selectedKeys={[view]} onClick={({key})=>{
      const next = views.find(item=>item.key===key)
      if (next) go(next.key)
    }} items={views.map(item=>({key:item.key,icon:horizontal?undefined:item.icon,label:item.name,'aria-current':view===item.key?'page':undefined}))}/>
  </nav>
  const brand = <button className="brand" onClick={()=>go('beranda')}><img src="/brand.png" width={44} height={44} alt=""/><span><strong>BerkasFlow</strong><small>Studio konversi berkas</small></span></button>
  const installCard = <aside className="install-card"><span className="install-icon"><LaptopOutlined aria-hidden="true"/></span><strong>{standalone?'BerkasFlow terpasang':'BerkasFlow di perangkatmu'}</strong><p>Gunakan studio tanpa internet.</p>
    {!standalone && <Button size="small" icon={<DownloadOutlined aria-hidden="true"/>} onClick={installApp}>Pasang aplikasi</Button>}
  </aside>
  const formatMap = <section className="panel format-map" ref={map} aria-labelledby={view==='format'?'format-page-title':'map-title'}>
    {view!=='format' && <div className="section-head"><div className="card-title"><span className="title-icon"><CompassOutlined aria-hidden="true"/></span><div><h2 id="map-title">Daftar Format</h2><p>Lihat format, tujuan, dan status setiap operasi.</p></div></div></div>}
    <Tabs activeKey={group} onChange={v=>setGroup(v as Group)} items={groups.map(g=>({key:g.id,label:<span className="tab-label">{groupIcons[g.id]} {g.id}</span>,
      children:<div className="map-rows">{g.ext.flatMap(source=>operations(source).map(item=>
        <button type="button" className="map-row" disabled={running || loadingSample} key={source+item.id} onClick={()=>openFormat(source,item)}><span className={'format-pill '+g.tone}>{source}</span><ArrowRightOutlined className="map-arrow"/>
          <span className="map-op">{item.label}</span>
          <OperationStatus op={item} online={online} serverReady={!!serverReady && !!health?.operations.includes(item.id)} installed={installed}/>
        </button>))}</div>}))}/>
  </section>
  const guidePanel = <section className="panel guide" ref={guide}><CardTitle icon={<InfoCircleOutlined aria-hidden="true"/>} title="Panduan" detail="Cara konversi, penggunaan offline, dan bantuan saat terjadi kendala."/><Collapse ghost defaultActiveKey="mulai" items={guidance}/><div className="guide-actions"><Button onClick={()=>go('modul')}>Buka Modul Offline</Button><Button onClick={()=>go('format')}>Lihat Daftar Format</Button></div></section>

  const converter = <section className="converter-workbench" ref={workbench} tabIndex={-1} aria-label="Area konversi">
    {home && <div className="workbench-heading"><h2>Olah Berkas</h2><Button type="link" icon={<CompassOutlined aria-hidden="true"/>} onClick={()=>go('format')}>Daftar Format</Button></div>}
        <section className="panel stage-panel" aria-label="Tahap konversi">
          <Steps current={stage} responsive={false} size="small" items={['Pilih berkas','Atur output','Konversi','Unduh'].map(title=>({title}))}/>
        </section>
        <div className="convert-grid">
          <section className="panel upload-panel"><CardTitle icon={<CloudUploadOutlined aria-hidden="true"/>} title="Berkas masukan" detail="Pilih berkas yang ingin kamu konversi."/>
            <Upload.Dragger multiple showUploadList={false} aria-label="Pilih berkas"
              disabled={running || loadingSample}
              beforeUpload={(file,batch)=>{if(file===batch[0]) accept(batch);return Upload.LIST_IGNORE}}>
              <span className="upload-icon"><CloudUploadOutlined aria-hidden="true"/></span>
              <strong>Seret dan lepas berkas di sini</strong>
              <span className="drop-hint">atau pilih dari perangkatmu</span>
              <span className="upload-cta"><FolderOpenOutlined aria-hidden="true"/> Pilih berkas</span>
              <span className="drop-limit">Maks. 10 MB total · Hingga 12 berkas untuk gabung atau ZIP</span>
            </Upload.Dragger>
            {files.length>0 && <div className="files">
              <div className="file-summary"><strong>{files.length} berkas</strong><span>{humanSize(total)} / 10 MB</span></div>
              {files.map((file,i)=><div className="file-row" key={i+file.name}>
                <span className="title-icon"><FileOutlined aria-hidden="true"/></span>
                <span className="file-label"><strong title={file.name}>{file.name}</strong><small>{normalize(file.name)} · {humanSize(file.size)}</small></span>
                {files.length>1 && <>
                  <Button type="text" size="small" disabled={running || i===0} aria-label={`Naikkan ${file.name}`} icon={<ArrowUpOutlined aria-hidden="true"/>} onClick={()=>move(i,-1)}/>
                  <Button type="text" size="small" disabled={running || i===files.length-1} aria-label={`Turunkan ${file.name}`} icon={<ArrowDownOutlined aria-hidden="true"/>} onClick={()=>move(i,1)}/>
                </>}
                <Button type="text" size="small" disabled={running} aria-label={`Hapus ${file.name}`} icon={<DeleteOutlined aria-hidden="true"/>} onClick={()=>changeFiles(files.filter((_,j)=>j!==i))}/>
              </div>)}
            </div>}
            <div className="upload-footer">
              <div className="extensions"><ul aria-label="Contoh format yang didukung">{['DOCX','PPTX','PDF','PNG','CSV'].map(format=><li key={format}>{format}</li>)}</ul><button onClick={()=>go(home?'beranda':'konverter','map')}>+ lainnya</button></div>
              <Tooltip title="Gunakan berkas contoh"><Button size="small" disabled={running} loading={loadingSample} icon={<ExperimentOutlined aria-hidden="true"/>} onClick={()=>demo(sample,undefined,home)}>Berkas contoh</Button></Tooltip>
            </div>
          </section>
          <section className="panel output-panel"><CardTitle icon={<SlidersOutlined aria-hidden="true"/>} title="Pengaturan output" detail="Tentukan format dan opsi hasil konversi."/>
            <label className="field">Format tujuan
              <Select aria-label="Format tujuan" virtual={false} disabled={!op || running} value={op?.id} placeholder="Pilih berkas terlebih dahulu"
                options={allowed.map(item=>({value:item.id,label:item.label}))}
                onChange={value=>{setOpId(value);setOpts(defaults);setResult(undefined);setError('')}}/>
            </label>
            {!files.length && <div className="no-options"><span><SlidersOutlined aria-hidden="true"/></span><strong>Belum ada berkas</strong><p>Opsi konversi muncul setelah berkas dipilih.</p></div>}
            {!!files.length && !op && <Alert type="info" showIcon message="Tidak ada pilihan konversi untuk berkas ini."/>}
            {op && <div className="option-fields">
              <OperationStatus op={op} online={online} installed={installed} serverReady={!!serverReady && !!health?.operations.includes(op.id)}/>
              {op.id==='pptx-docx' && <Alert type="info" showIcon message="Hasil DOCX berisi teks yang bisa diedit, dengan judul untuk setiap slide."/>}
              {op.range && <label className="field">{ext==='PPTX'?'Rentang slide':'Rentang halaman'}<Input disabled={running} maxLength={2000} value={opts.range} onChange={e=>update('range',e.target.value)} placeholder="Semua · contoh: 1-3,5"/></label>}
              {op.id==='upscale' && <>
                <label className="field">Skala resolusi<Select aria-label="Skala resolusi" disabled={running} value={opts.hdScale}
                  onChange={value=>update('hdScale',value)} options={[1.5,2,3].map(value=>({value,label:'Hingga '+value+'×'}))}/></label>
                <p className="option-hint">Rasio gambar tetap sama. Berkas diperbesar hingga batas 16 megapiksel dan tepinya dipertajam.</p>
              </>}
              {op.id==='pdf-compress' && <>
                <label className="field">Mode kompresi PDF<Select aria-label="Mode kompresi PDF" disabled={running} value={opts.pdfCompression}
                  onChange={value=>update('pdfCompression',value)} options={[{value:'preserve',label:'Pertahankan teks'},{value:'raster',label:'Lebih kecil untuk PDF pindai'}]}/></label>
                {opts.pdfCompression==='raster' && <Alert type="warning" showIcon message="Halaman hasil menjadi gambar. Teks, tautan, dan formulir interaktif tidak ikut jika PDF berhasil diperkecil."/>}
              </>}
              {op.id==='archive-zip' && <p className="option-hint">Semua berkas yang dipilih dimasukkan ke ZIP dengan format aslinya.</p>}
              {(op.quality || op.id==='compress' || (op.id==='pdf-compress' && opts.pdfCompression==='raster')) && <label className="field">Kualitas gambar <span className="quality-value">{opts.quality}%</span>
                <Slider aria-label="Kualitas gambar" disabled={running} min={1} max={100} value={opts.quality} onChange={n=>update('quality',n)}/>
              </label>}
              {(op.id==='resize' || op.id==='compress' || op.id.startsWith('image-')) && <div className="two-fields">
                <label className="field">Lebar (px)<InputNumber aria-label="Lebar (px)" disabled={running} min={1} max={16384} precision={0} placeholder="Otomatis" value={opts.width ?? null} onChange={n=>update('width',n ?? undefined)}/></label>
                <label className="field">Tinggi (px)<InputNumber aria-label="Tinggi (px)" disabled={running} min={1} max={16384} precision={0} placeholder="Otomatis" value={opts.height ?? null} onChange={n=>update('height',n ?? undefined)}/></label>
              </div>}
              {op.id==='pdf-rotate' && <label className="field">Sudut rotasi<Select disabled={running} value={opts.rotation} onChange={n=>update('rotation',n)} options={[90,180,270].map(n=>({value:n,label:n+'° searah jarum jam'}))}/></label>}
              {op.id==='pdf-split' && <label className="field">Cara pemisahan<Select disabled={running} value={opts.split} onChange={value=>update('split',value)} options={[{value:'each',label:'Satu PDF per halaman'},{value:'range',label:'Satu PDF dari rentang pilihan'}]}/></label>}
              {op.id.startsWith('ocr-') && <label className="field">Bahasa OCR<Select disabled={running} value={opts.language} onChange={value=>update('language',value)} options={[{value:'both',label:'Indonesia dan Inggris'},{value:'ind',label:'Indonesia'},{value:'eng',label:'Inggris'}]}/></label>}
              {op.min && files.length < op.min && <Alert type="info" showIcon message="Tambahkan minimal dua PDF. Susun urutannya di daftar berkas."/>}
              {missing.length>0 && <Alert type="info" showIcon message={`Operasi ini memerlukan ${modules.filter(m=>missing.includes(m.id)).map(m=>m.name).join(' dan ')}.`}
                action={<Button size="small" onClick={()=>go('modul')}>Modul Offline</Button>}/>}
              {op.server && (!serverReady || !health?.operations.includes(op.id) || !online) && <Alert type="warning" showIcon message="Server belum tersedia untuk operasi ini."
                action={<Button size="small" onClick={()=>go('pengaturan')}>Preferensi</Button>}/>}
              {op.server && serverReady && online && health?.operations.includes(op.id) && <Alert type="info" showIcon message="Berkas dikirim ke server setelah kamu menyetujui."/>}
            </div>}
            {running && <div className="running" role="status">{percent===null ? <><Spin size="small"/><span>{processLabel}…</span></> : <><span>{processLabel}</span><Progress percent={percent}/></>}</div>}
            <Button type="primary" block icon={<SwapOutlined aria-hidden="true"/>} className="convert-button" loading={running}
              disabled={!op || !!missing.length || (!!op.min && files.length < op.min) || (op.server && (!serverReady || !online || !health?.operations.includes(op.id)))}
              onClick={start}>Konversi berkas</Button>
          </section>
        </div>
        {error && <Alert className="feedback" type="error" showIcon message={error} action={op && !running && <Button size="small" icon={<RedoOutlined aria-hidden="true"/>} disabled={!!missing.length} onClick={start}>Coba lagi</Button>}/>}
        {result && <section className="panel feedback"><Result status="success" title="Hasil siap diunduh" subTitle={<>{result.name} · {humanSize(result.blob.size)}
          {(op?.id==='compress' || op?.id==='pdf-compress') && <div>{result.blob.size===total?'Ukuran tetap sama.':`Ukuran sebelum dan sesudah: ${humanSize(total)} → ${humanSize(result.blob.size)}`}</div>}</>} extra={<Button type="primary" icon={<DownloadOutlined aria-hidden="true"/>} onClick={download}>Unduh hasil</Button>}/></section>}
        <div className="privacy-bar"><div><SafetyCertificateOutlined aria-hidden="true"/><span><strong>{op?.server?'Konversi melalui server':'Berkas tetap di perangkatmu'}</strong><small>{op?.server?'Pengiriman memerlukan persetujuanmu.':'Konversi lokal berjalan langsung di browser.'}</small></span></div>
          <Button type="link" onClick={()=>go(home?'beranda':'konverter','guide')}>Panduan <ArrowRightOutlined aria-hidden="true"/></Button>
        </div>
  </section>

  return <div className={home?'app-shell home-shell':'app-shell'}>
    <div className="reef-environment" data-motion={reef.showScene?(reef.motionRunning?'running':'paused'):'static'} aria-hidden="true">
      <img className="reef-illustration" src={reefPanorama} alt="" fetchPriority="high" decoding="async"/>
      {reef.canPause && reef.requested && <canvas ref={reef.canvas} className={reef.showScene?'reef-canvas reef-canvas-ready':'reef-canvas'}/>}
    </div>
    <Drawer className="mobile-drawer" title={brand} placement="left" open={drawer} onClose={()=>setDrawer(false)} width={285}>{nav()}{installCard}</Drawer>
    <div className="workspace">
      <header className="topbar"><div className="topbar-inner"><div className="header-brand">
        <Button type="text" className="drawer-button" icon={<MenuOutlined aria-hidden="true"/>} onClick={()=>setDrawer(true)}
          aria-label="Buka navigasi" aria-expanded={drawer} aria-haspopup="dialog"/>
        {brand}
      </div>{nav(true)}<div className="header-side">
        {!standalone && <Tooltip title="Pasang aplikasi"><Button type="text" className="install-shortcut" aria-label="Pasang aplikasi" icon={<DownloadOutlined aria-hidden="true"/>} onClick={installApp}/></Tooltip>}
        {reef.canPause && <Tooltip title={animationLabel}><Button className="reef-toggle" type="text" aria-label={animationLabel}
          icon={reef.paused?<PlayCircleOutlined aria-hidden="true"/>:<PauseOutlined aria-hidden="true"/>} onClick={reef.togglePause}/></Tooltip>}
        <span className={'online '+(!online?'offline':'')} role="status"><i/>{online?'Online':'Offline'}</span>
      </div></div></header>
      <main className="main">
      {home && <><ReefHero onStart={()=>go('beranda','workbench')} onSample={()=>void demo(sample,undefined,true)}
        formatLinks={groups.map(g=>{
          const firstFormat = g.ext[0]
          return {label:g.id,format:firstFormat,icon:groupIcons[g.id],tone:g.tone,onClick:()=>{
            setGroup(g.id);setSample(sampleFor[g.id]);go('format')
          }}
        })}/>{converter}{formatMap}{guidePanel}</>}
      {view==='konverter' && <><PageTitle title="Olah Berkas" subtitle="Pilih berkas dan tentukan format yang kamu butuhkan."
        action={<Button icon={<CompassOutlined aria-hidden="true"/>} onClick={()=>go('konverter','map')}>Lihat Daftar Format</Button>}/>
        {converter}{formatMap}{guidePanel}
      </>}
      {view==='format' && <><div className="page-title"><div><h1 id="format-page-title">Daftar Format</h1><p>Cari format asal, pilihan hasil, dan status setiap konversi.</p></div></div>{formatMap}</>}
      {view==='modul' && <><PageTitle title="Modul Offline" subtitle="Unduh modul sesuai kebutuhan untuk konversi offline." action={<Button icon={<HddOutlined aria-hidden="true"/>} onClick={()=>go('penyimpanan')}>Buka Ruang Lokal</Button>}/>
        {moduleError && <Alert type="warning" showIcon message={moduleError} className="feedback"/>}
        <div className="module-grid">
          <article className="panel module-card"><div className="module-top"><span className="title-icon green"><FileImageOutlined aria-hidden="true"/></span><Tag color="green">Bawaan</Tag></div>
            <h2>Image Tools</h2><span className="module-formats">PNG · JPG · WEBP</span><p>Ubah format, kompres, dan tingkatkan resolusi gambar langsung di browser.</p>
            <div className="module-meta"><span>Versi 1.0.0</span><span>Bagian aplikasi inti</span></div><Button onClick={()=>go('konverter')}>Buka Olah Berkas</Button>
          </article>
          {modules.map(item=><article className="panel module-card" key={item.id}>
            <div className="module-top"><span className="title-icon">{item.id==='pdf'?<FilePdfOutlined aria-hidden="true"/>:item.id==='data'?<DatabaseOutlined aria-hidden="true"/>:item.id==='ocr'?<ExperimentOutlined aria-hidden="true"/>:<FileTextOutlined aria-hidden="true"/>}</span>
              <Tag color={installed.includes(item.id)?'green':downloads[item.id]!==undefined?'blue':undefined}>{installed.includes(item.id)?'Terpasang':downloads[item.id]!==undefined?'Mengunduh':'Belum terpasang'}</Tag></div>
            <h2>{item.name}</h2><span className="module-formats">{item.formats}</span><p>{item.description}</p>
            <div className="module-meta"><span>Versi {bundles?.[item.id].version ?? '—'}</span><span>{bundles ? humanSize(bundleSize(bundles[item.id])):'—'}</span></div>
            {downloads[item.id]!==undefined && <Progress percent={downloads[item.id]} size="small"/>}
            {installed.includes(item.id)
              ? <Button danger icon={<DeleteOutlined aria-hidden="true"/>} onClick={()=>deleteModule(item.id)}>Hapus modul</Button>
              : <Button type="primary" disabled={!online || !bundles} loading={downloads[item.id]!==undefined} icon={<CloudDownloadOutlined aria-hidden="true"/>} onClick={()=>saveModule(item.id)}>Unduh {item.name}</Button>}
          </article>)}
        </div>
      </>}
      {view==='penyimpanan' && <><PageTitle title="Ruang Lokal" subtitle="Kelola ruang yang digunakan BerkasFlow di browser ini."/>
        <div className="panel disk-panel"><CardTitle icon={<HddOutlined aria-hidden="true"/>} title="Penggunaan penyimpanan" detail="Ukuran aset yang tersimpan dan estimasi ruang dari browser."/>
          {disk ? <><div className="disk-rows">{([
            ['Cache aplikasi inti',disk.core],['Cache sementara',disk.temp],['Cache modul',disk.module],['Estimasi pemakaian browser',disk.usage],['Kuota browser',disk.quota],
          ] as const).map(([label,size])=><div key={label}><span>{label}</span><strong>{size===undefined?'Tidak tersedia':humanSize(size)}</strong></div>)}</div>
          {!!disk.quota && disk.usage!==undefined && <Progress aria-label="Penggunaan kuota browser" percent={Number((disk.usage/disk.quota*100).toFixed(2))}/>}
          <div className="setting-actions"><Button icon={<DeleteOutlined aria-hidden="true"/>} onClick={async()=>{try{await clearTemp();setDisk(await storage());message.success('Cache sementara dibersihkan.')}catch{message.error('Cache tidak dapat dibersihkan.')}}}>Bersihkan cache sementara</Button>
            <Button disabled={!navigator.storage?.persist || disk.persistent} onClick={async()=>{const ok=await navigator.storage.persist().catch(()=>false);setDisk(await storage());if(ok)message.success('Penyimpanan persisten aktif.');else message.info('Browser belum memberikan penyimpanan persisten.')}}>{disk.persistent?'Penyimpanan persisten aktif':'Minta penyimpanan persisten'}</Button>
          </div></> : <Spin/>}
        </div>
        <div className="panel disk-panel feedback"><CardTitle icon={<AppstoreOutlined aria-hidden="true"/>} title="Modul terpasang" detail="Kelola aset konversi yang tersedia offline."/>
          <div className="disk-rows"><div><span>Image Tools</span><Tag color="green">Bawaan</Tag></div>{modules.filter(m=>installed.includes(m.id)).map(m=><div key={m.id}><span>{m.name}</span><strong>{humanSize(bundleSize(bundles?.[m.id]))}</strong></div>)}</div>
          <div className="setting-actions"><Button onClick={()=>go('modul')}>Kelola modul</Button><Button onClick={resetPrefs}>Reset preferensi</Button></div>
        </div>
      </>}
      {view==='pengaturan' && <><PageTitle title="Preferensi" subtitle="Sesuaikan pemakaian sumber daya dan koneksi server."/>
        <section className="panel setting-card"><div className="setting-head"><CardTitle icon={<CompassOutlined aria-hidden="true"/>} title="Animasi laut 3D" detail="Tampilkan hewan laut bergerak di latar semua halaman."/>
          <Switch aria-label="Animasi laut 3D" checked={prefs.seaAnimation} onChange={value=>setPrefs(old=>({...old,seaAnimation:value}))}/></div></section>
        <section className="panel setting-card"><div className="setting-head"><CardTitle icon={<ThunderboltOutlined aria-hidden="true"/>} title="Mode hemat sumber daya" detail="Gunakan gambar terumbu statis dan render PDF yang lebih ringan."/>
          <Switch aria-label="Mode hemat sumber daya" checked={prefs.eco} onChange={value=>setPrefs(old=>({...old,eco:value}))}/></div></section>
        <section className="panel setting-card"><div className="setting-head"><CardTitle icon={<DatabaseOutlined aria-hidden="true"/>} title="Mode server" detail={publicApi ? "Gunakan server BerkasFlow untuk ekspor dokumen, presentasi, dan notebook tertentu." : "Gunakan FastAPI untuk ekspor dokumen, presentasi, dan notebook tertentu."}/>
          {!publicApi && <Switch aria-label="Mode server" disabled={!api} checked={prefs.serverEnabled && !!api} onChange={value=>setPrefs(old=>({...old,serverEnabled:value}))}/>}</div>
          {!publicApi && <label className="field server-field">Alamat API<Input value={prefs.endpoint} onChange={e=>{const endpoint=e.target.value;setHealth(undefined);setPrefs(old=>({...old,endpoint,serverEnabled:!!serverUrl(endpoint) && old.serverEnabled}))}} placeholder="http://localhost:8000"/></label>}
          {!publicApi && prefs.endpoint && !api && <Alert type="warning" showIcon message="Gunakan URL HTTPS atau HTTP localhost tanpa parameter."/ >}
          {api && serverEnabled && <Alert type={serverReady && online ? 'success':checking?'info':'warning'} showIcon message={checking?'Memeriksa koneksi server…':serverReady && online?'Server siap digunakan.':'Server tidak dapat dihubungi.'}/>}
          {!serverEnabled && <Alert type="info" showIcon message="Isi alamat API untuk mengaktifkan mode server. Konversi lokal tetap tersedia."/>}
        </section>
        <section className="panel setting-card"><CardTitle icon={<RedoOutlined aria-hidden="true"/>} title="Preferensi browser" detail="Preferensi tersimpan pada perangkat ini."/>
          <div className="setting-actions"><Button danger onClick={resetPrefs}>Reset preferensi</Button><Button onClick={()=>go('konverter','map')}>Daftar Format</Button><Button onClick={()=>go('konverter','guide')}>Panduan</Button></div>
        </section>
      </>}
      <footer className="footer"><span>BerkasFlow</span><button onClick={()=>go(home?'beranda':'konverter','guide')}>Panduan</button></footer>
      </main>
    </div>
  </div>
}
