import assert from 'node:assert/strict';
import {setDocument,readDocument,readDocuments,deleteDocument} from '../cdc-document-storage.mjs';
const rows=new Map();
const ref=id=>({id,parent:{doc:ref},get:async()=>snap(id)});
const snap=id=>({id,ref:ref(id),exists:rows.has(id),data:()=>rows.get(id)});
const writer={set:(r,d)=>{assert(Buffer.byteLength(JSON.stringify(d))<1000000);rows.set(r.id,d)},delete:r=>rows.delete(r.id)};
for(const mime of ['application/pdf','image/jpeg']){
 const bytes=Buffer.alloc(1400000,71);const dataUrl='data:'+mime+';base64,'+bytes.toString('base64');
 setDocument(writer,ref('rgFrente'),{nome:'teste',tipo:mime,dataUrl});
 assert.equal(rows.size,3);
 assert.equal((await readDocument(ref('rgFrente'))).dataUrl,dataUrl);
 assert.equal(Object.keys(await readDocuments({docs:[...rows.keys()].map(snap)})).length,1);
 const last=rows.get('rgFrente~2');rows.delete('rgFrente~2');await assert.rejects(readDocument(ref('rgFrente')),/incompleto/);rows.set('rgFrente~2',{...last,uploadId:'different'});await assert.rejects(readDocument(ref('rgFrente')),/incompleto/);rows.set('rgFrente~2',last);
 setDocument(writer,ref('rgFrente'),{dataUrl:'legacy'});assert.equal((await readDocument(ref('rgFrente'))).dataUrl,'legacy');
 deleteDocument(writer,ref('rgFrente'));assert.equal(rows.size,0);
}
assert.throws(()=>setDocument(writer,ref('rgFrente'),{dataUrl:'x'.repeat(1866701)}),/1.400/);
console.log('PASS exact 1400KB roundtrip, private chunks, incomplete/mixed versions, legacy overwrite and delete');
