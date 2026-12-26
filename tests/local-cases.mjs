export async function localConversions(check,splitRange) {
  await check('docx-txt','docx','TXT')
  await check('pptx-txt','pptx','TXT',{range:'3,1'})
  await check('pptx-docx','pptx','DOCX (teks slide)',{range:'3,1'})
  await check('ipynb-md','ipynb','Markdown')
  await check('csv-json','csv','JSON')
  await check('json-csv','json','CSV')
  await check('csv-xlsx','csv','XLSX')
  await check('xlsx-csv','xlsx','CSV per lembar kerja')
  await check('pdf-png','pdf','PNG',{range:'1,3'})
  await check('pdf-jpg','pdf','JPG',{range:'2'})
  await check('pdf-md','pdf','README (Markdown)',{range:'3'})
  await check('pdf-docx','pdf','DOCX (teks)',{range:'2'})
  await check('pdf-merge',['studio.pdf','pindai.pdf'],'Gabung PDF',{reorder:true})
  await check('pdf-split','pdf','Pisah PDF',{range:'1,3'})
  await splitRange()
  await check('pdf-rotate','pdf','Putar PDF',{range:'2'})
  await check('ocr-pdf','pindai.pdf','DOCX (OCR)')
  for (const ext of ['png','jpg','webp']) {
    for (const target of ['png','jpg','webp'].filter(x=>x!==ext)) await check(ext+'-to-'+target,ext,target.toUpperCase())
    await check(ext+'-resize',ext,'Ubah ukuran',{size:240})
    await check(ext+'-compress',ext,'Kompres gambar')
    await check(ext+'-pdf',ext,'Gabung gambar ke PDF')
    await check(ext+'-ocr',ext,'DOCX (OCR)')
  }
  await check('mixed-images-pdf',['studio.png','studio.webp'],'Gabung gambar ke PDF')
}

export async function offlineSamples(check) {
  await check('offline-image','png','JPG')
  await check('offline-pdf','pdf','PNG',{range:'1'})
  await check('offline-ocr','pindai.pdf','DOCX (OCR)')
  await check('offline-data','csv','JSON')
  await check('offline-office','docx','TXT')
  await check('offline-notebook','ipynb','Markdown')
}
