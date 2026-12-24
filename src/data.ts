import Papa from 'papaparse'
import { read, utils, write } from 'xlsx'
import { checkOffice, fromBytes, pack, stem } from './bytes'
import type { Operation } from './catalog'
const csvType = 'text/csv;charset=utf-8'
export async function convert(file: File, op: Operation) {
  const base = stem(file.name)
  if (op.id === 'json-csv') {
    const data = JSON.parse(await file.text())
    if (!Array.isArray(data) || !data.length || !data.every(row=>row && typeof row === 'object' && !Array.isArray(row))) {
      throw Error('JSON harus berisi array objek dengan minimal satu baris.')
    }
    const columns = [...new Set<string>(data.flatMap(row=>Object.keys(row)))]
    if (!columns.length) throw Error('JSON tidak memiliki kolom.')
    const rows = data.map(row=>columns.map(key=>{
      const value = Object.hasOwn(row,key) ? row[key] : null
      return value === null ? '' : typeof value === 'object' ? JSON.stringify(value) : value
    }))
    return fromBytes(base+'.csv', Papa.unparse({fields:columns,data:rows},{escapeFormulae:true}),csvType)
  }
  if (op.id === 'xlsx-csv') {
    const book = read(await checkOffice(file),{type:'array',bookVBA:false,cellFormula:false})
    return pack(book.SheetNames.map((sheet,i) => {
      const values = utils.sheet_to_json<unknown[]>(book.Sheets[sheet],{header:1,raw:false,defval:''})
      return fromBytes(`${i+1}-${stem(sheet + '.sheet')}.csv`,Papa.unparse(values,{escapeFormulae:true}),csvType)
    }),base+'-lembar')
  }
  const rows = Papa.parse<string[]>((await file.text()).replace(/^\uFEFF/,''),{skipEmptyLines:'greedy'})
  if (!rows.data.length || rows.errors.some(error=>error.code !== 'UndetectableDelimiter')) throw Error('CSV kosong atau tidak valid.')
  const [columns,...values] = rows.data
  if (values.some(row=>row.length !== columns.length)) throw Error('Jumlah kolom CSV tidak konsisten.')
  if (op.id === 'csv-json') {
    if (new Set(columns).size !== columns.length || columns.some(c=>!c.trim())) throw Error('Nama kolom CSV harus terisi dan unik.')
    const data = values.map(row=>Object.fromEntries(columns.map((column,i)=>[column,row[i]])))
    return fromBytes(base+'.json',JSON.stringify(data,null,2),'application/json')
  }
  const book = utils.book_new()
  utils.book_append_sheet(book,utils.aoa_to_sheet(rows.data),'Data')
  return fromBytes(base+'.xlsx',write(book,{bookType:'xlsx',type:'array',compression:true}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
