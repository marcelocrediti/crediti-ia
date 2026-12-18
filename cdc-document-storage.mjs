// Split large data URLs across bounded Firestore records, preserving exact bytes.
export const MAX_DOCUMENT_BYTES=1400000;
export const MAX_DATA_URL=1866700;
const PART_SIZE=900000;
const partRef=(ref,i)=>ref.parent.doc(ref.id+'~'+i);
export function setDocument(writer,ref,data){
 const {partCount,dataLength,uploadId,...plain}=data;
 if(typeof plain.dataUrl!=='string'||plain.dataUrl.length>MAX_DATA_URL)throw Error('Arquivo acima de 1.400 KB.');
 if(plain.dataUrl.length<=PART_SIZE){writer.set(ref,plain);return;}
 const count=Math.ceil(plain.dataUrl.length/PART_SIZE),version=crypto.randomUUID();
 writer.set(ref,{...plain,dataUrl:plain.dataUrl.slice(0,PART_SIZE),partCount:count,dataLength:plain.dataUrl.length,uploadId:version});
 for(let i=1;i<count;i++)writer.set(partRef(ref,i),{baseSlot:ref.id,index:i,uploadId:version,data:plain.dataUrl.slice(i*PART_SIZE,(i+1)*PART_SIZE)});
}
export async function readDocument(ref,reader=null,snapshot=null){
 const get=r=>reader?reader.get(r):r.get();
 const snap=snapshot||await get(ref);if(!snap.exists)return null;
 const data=snap.data();if(!data.partCount)return data;
 if(![2,3].includes(data.partCount)||!Number.isInteger(data.dataLength)||data.dataLength>(data.partCount*PART_SIZE)||data.dataLength<=(data.partCount-1)*PART_SIZE||data.dataLength>MAX_DATA_URL||typeof data.dataUrl!=='string'||data.dataUrl.length!==PART_SIZE)throw Error('Anexo inválido.');
 let url=data.dataUrl;
 for(let i=1;i<data.partCount;i++){
  const part=(await get(partRef(ref,i))).data();
  if(!part||part.uploadId!==data.uploadId||part.baseSlot!==ref.id||part.index!==i||typeof part.data!=='string'||part.data.length>PART_SIZE)throw Error('Anexo incompleto. Envie o arquivo novamente.');
  url+=part.data;
 }
 if(url.length!==data.dataLength)throw Error('Anexo incompleto. Envie o arquivo novamente.');
 const {partCount,dataLength,uploadId,...plain}=data;return {...plain,dataUrl:url};
}
export async function readDocuments(snapshot){
 const all=new Map(snapshot.docs.map(d=>[d.id,d]));
 const reader={get:async ref=>all.get(ref.id)||{exists:false,data:()=>null}};
 return Object.fromEntries(await Promise.all(snapshot.docs.filter(d=>!/~[12]$/.test(d.id)).map(async d=>[d.id,await readDocument(d.ref,reader,d)])));
}
export async function saveDocument(db,ref,data){const batch=db.batch();setDocument(batch,ref,data);await batch.commit();}
export function deleteDocument(writer,ref){writer.delete(ref);for(let i=1;i<3;i++)writer.delete(partRef(ref,i));}
