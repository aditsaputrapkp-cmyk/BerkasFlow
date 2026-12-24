import type { Module } from './catalog'
type Bundle = {version:string;assets:Record<string,number>}
export type Bundles = Record<Module,Bundle>
const cacheName = (id: Module,bundle:Bundle) => 'berkasflow-module-'+id+'-'+bundle.version
const hasCache = () => typeof caches !== 'undefined'
export async function manifest(): Promise<Bundles> {
  if (import.meta.env.DEV) return Object.fromEntries(['pdf','data','notebook','office','ocr'].map(id=>[id,{version:'dev',assets:{}}])) as Bundles
  const response = await fetch('/modules.json')
  if (!response.ok) throw Error('Daftar modul belum tersedia.')
  return response.json()
}
export async function installedBundles(bundles: Bundles): Promise<Module[]> {
  if (import.meta.env.DEV) return JSON.parse(sessionStorage.getItem('berkasflow-dev') ?? '[]')
  if (!hasCache()) return []
  const installed = await Promise.all(Object.entries(bundles).map(async ([key,bundle]) => {
    const id = key as Module
    return await caches.has(cacheName(id,bundle)) && await caches.match('/__ready__',{cacheName:cacheName(id,bundle)}) ? id : null
  }))
  return installed.filter(id=>id !== null)
}
export async function installBundle(id:Module, bundle:Bundle, progress:(n:number)=>void) {
  if (import.meta.env.DEV) {
    const old:Module[] = JSON.parse(sessionStorage.getItem('berkasflow-dev') ?? '[]')
    sessionStorage.setItem('berkasflow-dev',JSON.stringify([...new Set([...old,id])]))
    progress(100)
    return
  }
  if (!hasCache() || !('serviceWorker' in navigator)) throw Error('Penyimpanan offline memerlukan HTTPS atau localhost.')
  const ready = await navigator.serviceWorker.getRegistration()
  if (!ready) throw Error('Aplikasi offline belum siap. Coba muat ulang.')
  const key = cacheName(id,bundle)
  if (await caches.match('/__ready__',{cacheName:key})) return
  const cache = await caches.open(key)
  const total = bundleSize(bundle)
  let loaded = 0
  const entries = Object.entries(bundle.assets)
  try {
    for (let i = 0; i < entries.length; i+=12) {
      const batch = await Promise.allSettled(entries.slice(i,i+12).map(async ([url,size])=>{
        const res = await fetch(url,{cache:'reload'})
        if (!res.ok || res.headers.get('Content-Type')?.includes('text/html')) throw Error('Aset modul gagal diunduh.')
        if ((await res.clone().blob()).size !== size) throw Error('Unduhan aset modul tidak lengkap. Coba unduh ulang.')
        await cache.put(url,res)
        loaded += size
        progress(Math.round(loaded/total*100))
      }))
      const failed = batch.find(result=>result.status==='rejected')
      if (failed?.status==='rejected') throw failed.reason
    }
    await cache.put('/__ready__',new Response(bundle.version))
  } catch (error) {
    await caches.delete(key)
    throw error
  }
}
export const bundleSize = (bundle?: Bundle) => Object.values(bundle?.assets ?? {}).reduce((sum,n)=>sum+n,0)
export async function removeBundle(id:Module,bundle:Bundle) {
  if (import.meta.env.DEV) {
    const ids: Module[] = JSON.parse(sessionStorage.getItem('berkasflow-dev') ?? '[]')
    sessionStorage.setItem('berkasflow-dev',JSON.stringify(ids.filter(item=>item!==id)))
  } else if (hasCache()) await caches.delete(cacheName(id,bundle))
}
export async function storage() {
  const estimate = await navigator.storage?.estimate?.().catch(()=>null)
  const persistent = await navigator.storage?.persisted?.().catch(()=>false) ?? false
  const groups = {core:0,temp:0,module:0,usage:estimate?.usage,quota:estimate?.quota,persistent}
  if (hasCache()) {
    for (const name of await caches.keys()) {
      const kind = name.startsWith('berkasflow-core-') ? 'core' : name.startsWith('berkasflow-temp-') ? 'temp' : name.startsWith('berkasflow-module-') ? 'module' : null
      if (!kind) continue
      const cache = await caches.open(name)
      const requests = await cache.keys()
      for (const request of requests) {
        if (request.url.endsWith('/__ready__')) continue
        const response = await cache.match(request)
        if (response) groups[kind] += (await response.blob()).size
      }
    }
  }
  return groups
}
export async function clearTemp() {
  if (hasCache()) for (const name of await caches.keys()) if (name.startsWith('berkasflow-temp-')) await caches.delete(name)
}
