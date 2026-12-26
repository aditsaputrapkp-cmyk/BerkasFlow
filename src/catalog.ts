export const LIMIT = 10 * 1024 * 1024
export const OUTPUT_LIMIT = 40 * 1024 * 1024
export const IMAGE_LIMIT = 16_000_000

export const groups = [
  { id: 'Dokumen', ext: ['DOCX', 'MD'], tone: 'blue', help: 'Teks dan dokumen siap cetak' },
  { id: 'Presentasi', ext: ['PPTX'], tone: 'orange', help: 'Ekspor slide dan paket presentasi' },
  { id: 'PDF', ext: ['PDF'], tone: 'red', help: 'Kompres, pisah, gabung, putar, dan ekspor' },
  { id: 'Gambar', ext: ['PNG', 'JPG', 'WEBP'], tone: 'green', help: 'Kompres, ubah format, dan tingkatkan resolusi' },
  { id: 'Notebook', ext: ['IPYNB'], tone: 'purple', help: 'Kode, catatan, dan output tersimpan' },
  { id: 'Data', ext: ['CSV', 'JSON', 'XLSX'], tone: 'cyan', help: 'Tabel, JSON, dan lembar kerja' },
] as const
export type Group = typeof groups[number]['id']
export type Module = 'pdf' | 'data' | 'notebook' | 'office' | 'ocr'
export type Operation = {
  id: string
  label: string
  out: string
  modules?: Module[]
  server?: boolean
  range?: boolean
  quality?: boolean
  max?: number
  min?: number
}
export const modules: {id: Module; name: string; formats: string; description: string}[] = [
  {id:'pdf',name:'PDF Tools',formats:'PDF · PNG · JPG · MD · DOCX',description:'Kompres, ekspor, buat, gabung, pisah, dan putar PDF.'},
  {id:'data',name:'Data Tools',formats:'CSV · JSON · XLSX',description:'Tukar format data dan ekspor lembar kerja.'},
  {id:'notebook',name:'Notebook Tools',formats:'IPYNB · MD',description:'Ekspor sel dan output teks yang tersimpan.'},
  {id:'office',name:'Office Tools',formats:'DOCX · PPTX · TXT',description:'Ekspor teks dokumen dan slide ke TXT atau teks slide ke DOCX.'},
  {id:'ocr',name:'OCR Tools',formats:'PNG · JPG · WEBP · PDF · DOCX',description:'Kenali teks bahasa Indonesia dan Inggris.'},
]
const image = ['PNG','JPG','WEBP']
export const formats: string[] = groups.flatMap(g => [...g.ext])
export const normalize = (name: string) => (name.split('.').length > 1 ? name.split('.').at(-1)!.toUpperCase() : '').replace(/^JPEG$/, 'JPG').replace(/^MARKDOWN$/, 'MD')
const archive:Operation = {id:'archive-zip',label:'Buat arsip ZIP',out:'ZIP',max:12}
export function operations(ext: string): Operation[] {
  const options = conversionOperations(ext)
  return formats.includes(ext) ? [...options,archive] : options
}
function conversionOperations(ext: string): Operation[] {
  if (image.includes(ext)) return [
    ...image.filter(item => item !== ext).map(out => ({id:'image-' + out.toLowerCase(),label:out,out,quality:out !== 'PNG'})),
    {id:'resize',label:'Ubah ukuran',out:ext,quality:ext !== 'PNG'},
    {id:'compress',label:'Kompres gambar',out:ext,quality:ext !== 'PNG'},
    {id:'upscale',label:'Tingkatkan HD',out:ext},
    {id:'images-pdf',label:'Gabung gambar ke PDF',out:'PDF',modules:['pdf'],max:12},
    {id:'ocr-image',label:'DOCX (OCR)',out:'DOCX',modules:['ocr']},
  ]
  switch (ext) {
    case 'DOCX': return [
      {id:'docx-txt',label:'TXT',out:'TXT',modules:['office']},
      {id:'docx-pdf',label:'PDF',out:'PDF',server:true},
      {id:'docx-md',label:'README (Markdown)',out:'MD',server:true},
    ]
    case 'MD': return [{id:'md-docx',label:'DOCX',out:'DOCX',server:true},{id:'md-pdf',label:'PDF',out:'PDF',server:true}]
    case 'PPTX': return [
      {id:'pptx-txt',label:'TXT',out:'TXT',modules:['office'],range:true},
      {id:'pptx-png',label:'PNG',out:'PNG',server:true,range:true},
      {id:'pptx-jpg',label:'JPG',out:'JPG',server:true,range:true,quality:true},
      {id:'pptx-pdf',label:'PDF',out:'PDF',server:true,range:true},
      {id:'pptx-zip',label:'Paket presentasi (PDF + PNG)',out:'ZIP',server:true,range:true},
      {id:'pptx-docx',label:'DOCX (teks slide)',out:'DOCX',modules:['office'],range:true},
    ]
    case 'PDF': return [
      {id:'pdf-png',label:'PNG',out:'PNG',modules:['pdf'],range:true},
      {id:'pdf-jpg',label:'JPG',out:'JPG',modules:['pdf'],range:true,quality:true},
      {id:'pdf-md',label:'README (Markdown)',out:'MD',modules:['pdf'],range:true},
      {id:'pdf-docx',label:'DOCX (teks)',out:'DOCX',modules:['pdf'],range:true},
      {id:'pdf-merge',label:'Gabung PDF',out:'PDF',modules:['pdf'],min:2,max:12},
      {id:'pdf-split',label:'Pisah PDF',out:'PDF',modules:['pdf'],range:true},
      {id:'pdf-rotate',label:'Putar PDF',out:'PDF',modules:['pdf'],range:true},
      {id:'pdf-compress',label:'Kompres PDF',out:'PDF',modules:['pdf']},
      {id:'ocr-pdf',label:'DOCX (OCR)',out:'DOCX',modules:['pdf','ocr'],range:true},
    ]
    case 'IPYNB': return [{id:'ipynb-md',label:'Markdown',out:'MD',modules:['notebook']},{id:'ipynb-pdf',label:'PDF',out:'PDF',server:true}]
    case 'CSV': return [{id:'csv-json',label:'JSON',out:'JSON',modules:['data']},{id:'csv-xlsx',label:'XLSX',out:'XLSX',modules:['data']}]
    case 'JSON': return [{id:'json-csv',label:'CSV',out:'CSV',modules:['data']}]
    case 'XLSX': return [{id:'xlsx-csv',label:'CSV per lembar kerja',out:'CSV',modules:['data']}]
    default: return []
  }
}
export function mixedImage(exts: string[]) { return exts.every(ext => image.includes(ext)) }
export function mergeOperation(exts:string[]) {
  if (exts.length<2) return undefined
  if (mixedImage(exts)) return 'images-pdf'
  if (exts.every(ext=>ext==='PDF')) return 'pdf-merge'
}
export function humanSize(bytes: number) {
  if (bytes === 0) return '0 B'
  if (bytes < 1024) return bytes + ' B'
  return new Intl.NumberFormat('id-ID',{maximumFractionDigits:2}).format(bytes >= 1048576 ? bytes / 1048576 : bytes / 1024) + (bytes >= 1048576 ? ' MB' : ' KB')
}
export type Options = {range:string; quality:number; width?:number; height?:number; rotation:number; hdScale:number; pdfCompression:'preserve'|'raster'; split:'each'|'range'; language:'ind'|'eng'|'both'; eco:boolean}
export const defaults: Options = {range:'',quality:85,rotation:90,hdScale:2,pdfCompression:'preserve',split:'each',language:'both',eco:false}
export type Output = {name:string; blob:Blob}
export type ProgressFn = (percent: number | null, label?: string) => void
export function pageIndices(spec: string, count: number) {
  if (!spec.trim()) return Array.from({length:count}, (_,i)=>i)
  const selected = new Set<number>()
  for (const segment of spec.split(',')) {
    const match = segment.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!match) throw Error('Rentang tidak valid. Gunakan format seperti 1–3 (ketik 1-3) atau 1,3,5.')
    const first = Number(match[1]), last = Number(match[2] ?? match[1])
    if (first < 1 || last > count || last < first) throw Error(`Rentang harus berada antara 1 dan ${count}.`)
    for (let i=first;i<=last;i++) selected.add(i-1)
  }
  return [...selected]
}
