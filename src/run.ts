import { formats, LIMIT, mergeOperation, normalize, OUTPUT_LIMIT, type Operation, type Options, type Output, type ProgressFn } from './catalog'
import {pack,stem} from './bytes'
export function validate(files: File[], op?: Operation) {
  if (!files.length) throw Error('Pilih berkas terlebih dahulu.')
  if (files.some(f => !f.size)) throw Error('Berkas kosong tidak dapat diproses.')
  const exts = files.map(f=>normalize(f.name))
  if (exts.some(ext=>!formats.includes(ext))) throw Error('Format berkas tidak didukung.')
  if (files.reduce((sum,f)=>sum+f.size,0)>LIMIT) throw Error('Ukuran berkas melebihi batas 10 MB total.')
  if (files.length > 12) throw Error('Maksimal 12 berkas.')
  if (op && files.length>1 && op.id!=='archive-zip' && mergeOperation(exts)!==op.id) throw Error('Tambahkan hanya PDF atau hanya gambar untuk penggabungan.')
  if (op && (files.length < (op.min ?? 1) || files.length > (op.max ?? 1))) {
    throw Error(op.min ? `Operasi ini membutuhkan ${op.min}–${op.max} berkas.` : 'Operasi ini hanya menerima satu berkas.')
  }
}
export async function convert(files: File[], op: Operation, options: Options, progress: ProgressFn, server?: string): Promise<Output> {
  validate(files,op)
  if (op.soon) throw Error('Operasi ini segera hadir.')
  let output: Output
  if (op.server) {
    if (!server || !navigator.onLine) throw Error('Server tidak tersedia. Periksa koneksi dan pengaturan server.')
    const form = new FormData()
    form.set('file',files[0])
    form.set('operation',op.id)
    form.set('range',options.range)
    form.set('quality',String(options.quality))
    const response = await fetch(server+'/convert',{method:'POST',body:form,signal:AbortSignal.timeout(150000)})
      .catch(()=>{throw Error('Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.')})
    if (!response.ok) {
      const message = await response.json().catch(()=>null)
      throw Error(typeof message?.detail === 'string' ? message.detail : 'Konversi server gagal.')
    }
    const name = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]
    output = {name:name ?? 'hasil.'+op.out.toLowerCase(),blob:await response.blob()}
  } else if (op.id==='archive-zip') {
    const entries = files.map(file=>({name:stem(file.name)+'.'+file.name.split('.').at(-1),blob:file}))
    output = await pack(entries,files.length===1?stem(files[0].name)+'-arsip':'berkas-arsip',true)
  } else if (op.id.startsWith('ocr-')) output = await (await import('./ocr')).convert(files[0],op,options,progress)
  else if (op.modules?.includes('pdf')) output = await (await import('./pdf')).convert(files,op,options,progress)
  else if (op.modules?.includes('office')) output = await (await import('./office')).convert(files[0],op,options)
  else if (op.modules?.includes('notebook')) output = await (await import('./notebook')).convert(files[0])
  else if (op.modules?.includes('data')) output = await (await import('./data')).convert(files[0],op)
  else output = await (await import('./images')).convert(files[0],op,options)
  if (!output.blob.size || output.blob.size > OUTPUT_LIMIT) throw Error('Hasil kosong atau melebihi 40 MB. Periksa berkas atau kurangi rentang.')
  return output
}
