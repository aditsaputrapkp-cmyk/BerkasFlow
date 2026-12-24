import { readdir,readFile,writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import {join,relative,sep} from 'node:path'
const manifest = JSON.parse(await readFile('dist/.vite/manifest.json','utf8'))
function dependencies(key, recursive = new Set()) {
  if (recursive.has(key)) return []
  recursive.add(key)
  const entry = manifest[key]
  if (!entry) throw Error('Aset Vite tidak ditemukan: ' + key)
  return [entry.file,...(entry.assets ?? []),...(entry.css ?? []),...(entry.imports ?? []).flatMap(name=>dependencies(name,recursive))]
}
const files = (await readdir('dist',{recursive:true,withFileTypes:true}))
  .filter(entry=>entry.isFile())
  .map(entry=>relative('dist',join(entry.parentPath,entry.name)).split(sep).join('/'))
const key = createHash('sha256')
const core = new Set([
  ...dependencies('index.html'),...dependencies('src/images.ts'),
  ...files.filter(file=>/^(contoh\/|brand\.png$|favicon\.png$|icon-|manifest\.webmanifest|index\.html)/.test(file)),
])
const reefAssets = [...new Set(dependencies('src/reef-scene.ts'))].filter(file=>!core.has(file)).map(file=>'/'+file)
const bundles = {}
for (const id of ['pdf','data','notebook','office','ocr']) {
  const urls = new Set(dependencies('src/'+id+'.ts'))
  if (id === 'pdf') for (const f of files.filter(file=>/^engine\/pdf\/.+\./.test(file) || /pdf\.worker.*\.mjs$/.test(file))) urls.add(f)
  if (id === 'ocr') for (const f of files.filter(file=>/^engine\/ocr\/.+\./.test(file))) urls.add(f)
  for (const file of core) urls.delete(file)
  const assets = {}
  const hash = createHash('sha256')
  for (const file of [...urls].sort()) {
    const buffer = await readFile('dist/'+file)
    hash.update(file).update(buffer)
    assets['/'+file] = buffer.byteLength
  }
  const version = '1.0.' + hash.digest('hex').slice(0,8)
  bundles[id] = {version,assets}
  key.update(version)
}
for (const file of [...core].sort()) key.update(await readFile('dist/'+file))
const version = key.digest('hex').slice(0,12)
await writeFile('dist/modules.json',JSON.stringify(bundles))
const precache = ['/',...Array.from(core,file=>'/'+file),'/modules.json']
await writeFile('dist/sw.js',String.raw`
const VERSION = '${version}';
const CORE = 'berkasflow-core-' + VERSION;
const TEMP = 'berkasflow-temp-' + VERSION;
const MODULES = ${JSON.stringify(Object.values(bundles).map(bundle=>bundle.version))};
const PRECACHE = ${JSON.stringify(precache)};
const REEF_ASSETS = ${JSON.stringify(reefAssets)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CORE).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (((key.startsWith('berkasflow-core-') && key !== CORE) ||
           (key.startsWith('berkasflow-temp-') && key !== TEMP) ||
           (key.startsWith('berkasflow-module-') && !MODULES.some(version => key.endsWith('-' + version))))) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      !/^(\/$|\/index\.html|\/assets\/|\/engine\/|\/contoh\/|\/modules\.json|\/manifest\.webmanifest|\/icon-|\/brand\.png$|\/favicon\.png$)/.test(url.pathname)) return;
  event.respondWith((async () => {
    const core = await caches.open(CORE);
    if (request.mode === 'navigate' && url.pathname === '/') return await core.match('/') || fetch(request);
    // These same-origin static files are identical across Origin headers.
    // Vite's crossorigin entry points send Origin, unlike the precache request.
    const fromCache = await caches.match(request,{ignoreVary:true});
    if (fromCache) return fromCache;
    const response = await fetch(request);
    const optional = REEF_ASSETS.includes(url.pathname) || (url.pathname.startsWith('/contoh/') && !PRECACHE.includes(url.pathname));
    if (response.ok && optional && !response.headers.get('content-type')?.includes('text/html')) {
      try { await (await caches.open(TEMP)).put(request,response.clone()); } catch {}
    }
    return response;
  })());
});
`)
