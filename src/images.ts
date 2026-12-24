import { encode, imageCanvas, stem } from './bytes'
import { normalize, type Operation, type Options } from './catalog'

function sharpen(canvas:HTMLCanvasElement) {
  if (canvas.width<3 || canvas.height<3) return
  const ctx = canvas.getContext('2d')!
  const {width,height} = canvas
  const pixels = ctx.getImageData(0,0,width,height)
  const stride = width*4
  let above = pixels.data.slice(0,stride)
  let row = pixels.data.slice(stride,stride*2)
  let below = new Uint8ClampedArray(stride)
  for (let y=1; y<height-1; y++) {
    const offset = y*stride
    below.set(pixels.data.subarray(offset+stride,offset+stride*2))
    for (let i=4; i<stride-4; i+=4) {
      if (Math.min(row[i+3],row[i-1],row[i+7],above[i+3],below[i+3])<240) continue
      for (let c=i; c<i+3; c++) {
        const edge = 4*row[c]-above[c]-below[c]-row[c-4]-row[c+4]
        pixels.data[offset+c] = row[c]+Math.max(-18,Math.min(18,edge*0.18))
      }
    }
    const reusable = above
    above = row
    row = below
    below = reusable
  }
  ctx.putImageData(pixels,0,0)
}

export async function convert(file: File, op: Operation, opts: Options) {
  if (op.id === 'resize' && !opts.width && !opts.height) throw Error('Isi lebar, tinggi, atau keduanya.')
  const hd = op.id === 'upscale'
  const canvas = await imageCanvas(file,hd?undefined:opts.width,hd?undefined:opts.height,op.out==='JPG',hd?opts.hdScale:1)
  try {
    if (op.id === 'compress' && op.out === 'PNG') {
      const ctx = canvas.getContext('2d')!
      const pixels = ctx.getImageData(0,0,canvas.width,canvas.height)
      const step = opts.quality >= 90 ? 8 : opts.quality >= 65 ? 16 : 32
      for (let i = 0; i < pixels.data.length; i += 4) {
        for (let c = 0; c < 3; c++) pixels.data[i + c] = Math.round(pixels.data[i + c] / step) * step
      }
      ctx.putImageData(pixels,0,0)
    }
    if (hd) sharpen(canvas)
    const compressed = await encode(canvas,op.out,hd?92:opts.quality)
    const blob = op.id === 'compress' && !opts.width && !opts.height && normalize(file.name) === op.out && compressed.size >= file.size
      ? file.slice(0,file.size,compressed.type) : compressed
    const suffix = {resize:'-ukuran',compress:'-kompres',upscale:'-hd'}[op.id] ?? ''
    return {name:stem(file.name)+suffix+'.'+op.out.toLowerCase(),blob}
  } finally { canvas.width = 0 }
}
