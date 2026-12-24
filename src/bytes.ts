import { zipSync } from 'fflate'
import { IMAGE_LIMIT, OUTPUT_LIMIT, type Output } from './catalog'

export function fromBytes(name: string, bytes: Uint8Array | ArrayBuffer | string, type: string): Output {
  return { name, blob: new Blob([typeof bytes === 'string' || bytes instanceof ArrayBuffer ? bytes : Uint8Array.from(bytes)], {type}) }
}
export async function pack(entries: Output[], base: string, force = false) {
  if (!entries.length) throw Error('Tidak ada hasil untuk diunduh.')
  if (entries.reduce((sum, entry) => sum + entry.blob.size, 0) > OUTPUT_LIMIT) throw Error('Hasil melebihi 40 MB. Kurangi rentang atau dimensi.')
  if (entries.length === 1 && !force) return entries[0]
  const data: Record<string, Uint8Array> = Object.create(null)
  for (const entry of entries) {
    let name = entry.name
    for (let n = 2; data[name]; n++) name = entry.name.replace(/(\.[^.]+)$/, `-${n}$1`)
    data[name] = new Uint8Array(await entry.blob.arrayBuffer())
  }
  return fromBytes(base + '.zip', zipSync(data, {level:3}), 'application/zip')
}
export const stem = (name: string) => name.replace(/\.[^.]*$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'hasil'

export async function checkOffice(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const view = new DataView(bytes.buffer)
  let end = bytes.length - 22
  while (end >= Math.max(0, bytes.length - 65557) && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0 || end < bytes.length - 65557) throw Error('Paket Office tidak valid.')
  let offset = view.getUint32(end + 16, true)
  let expanded = 0
  const entries = view.getUint16(end + 10, true)
  for (let i = 0; i < entries; i++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) throw Error('Daftar isi paket Office tidak valid.')
    expanded += view.getUint32(offset + 24, true)
    if (expanded > 100 * 1024 * 1024) throw Error('Isi paket Office melebihi 100 MB saat diekstrak.')
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true)
  }
  return bytes
}
export function canvasAt(width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > IMAGE_LIMIT || Math.max(width,height) > 16384) {
    throw Error('Dimensi gambar harus valid dan maksimal 16 megapiksel.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}
export function encode(canvas: HTMLCanvasElement, format: string, quality: number) {
  const type = 'image/' + (format === 'JPG' ? 'jpeg' : format.toLowerCase())
  return new Promise<Blob>((resolve,reject) => canvas.toBlob(blob => {
    if (blob?.type === type) resolve(blob)
    else reject(Error('Browser ini tidak dapat menyimpan format ' + format + '.'))
  },type,quality / 100))
}
export async function imageCanvas(file: Blob, width?: number, height?: number, white = false, upscale = 1) {
  const image = await createImageBitmap(file).catch(() => { throw Error('Berkas gambar tidak bisa dibaca.') })
  try {
    if (image.width * image.height > IMAGE_LIMIT) throw Error('Gambar sumber melebihi 16 megapiksel.')
    const scale = upscale>1 ? Math.min(upscale,Math.sqrt(IMAGE_LIMIT/(image.width*image.height)),16384/Math.max(image.width,image.height)) : 1
    const canvas = canvasAt(width ?? (height ? Math.max(1,Math.round(height * image.width / image.height)) : Math.max(1,Math.floor(image.width*scale))),
      height ?? (width ? Math.max(1,Math.round(width * image.height / image.width)) : Math.max(1,Math.floor(image.height*scale))))
    const ctx = canvas.getContext('2d')!
    if (white) { ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height) }
    if (upscale>1) ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    return canvas
  } finally { image.close() }
}
