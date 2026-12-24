import { fromBytes, stem } from './bytes'
const text = (value: unknown) => Array.isArray(value) ? value.join('') : typeof value === 'string' ? value : ''
function fence(source: string, language = '') {
  const length = Math.max(2,...(source.match(/`+/g) ?? []).map(line=>line.length)) + 1
  const marks = '`'.repeat(length)
  return marks + language + '\n' + source + '\n' + marks
}
export async function convert(file: File) {
  const notebook = JSON.parse(await file.text())
  if (!Array.isArray(notebook?.cells) || !notebook.cells.every((cell: unknown)=>cell && typeof cell === 'object')) throw Error('Struktur notebook IPYNB tidak valid.')
  const lang = String(notebook.metadata?.language_info?.name ?? '').replace(/[^\w+-]/g,'')
  const body = notebook.cells.flatMap((cell: {cell_type:string; source:unknown; outputs?:{text?:unknown;data?:Record<string,unknown>;traceback?:unknown}[]}) => {
    const source = text(cell.source)
    if (cell.cell_type === 'markdown') return [source]
    if (cell.cell_type !== 'code') return [fence(source)]
    return [fence(source,lang), ...(Array.isArray(cell.outputs) ? cell.outputs : []).flatMap(out=>{
      const plain = text(out?.text ?? out?.data?.['text/plain'] ?? out?.traceback)
      return plain ? [fence(plain)] : []
    })]
  }).join('\n\n')
  return fromBytes(stem(file.name)+'.md',body,'text/markdown;charset=utf-8')
}
