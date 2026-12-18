import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,writeBatch,setDoc,getDoc,Timestamp,serverTimestamp} from 'firebase/firestore';
import {readFileSync} from 'node:fs';
const env=await initializeTestEnvironment({projectId:'demo-cdc-upload',firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.rules','utf8')}});
const db=env.unauthenticatedContext().firestore(),token='a'.repeat(64),key='b'.repeat(64);
await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();await setDoc(doc(d,'preanalisesCDC',token),{estado:'aberto',criadoEm:Timestamp.now()});await setDoc(doc(d,'consultasCDC',key),{status:'Pendente',expiraEm:Timestamp.fromMillis(Date.now()+3600000)});await setDoc(doc(d,'correcoesCDC',key),{estado:'aberto',revisao:'rev',slots:['rgFrente']});});
const url='data:application/pdf;base64,'+Buffer.concat([Buffer.from('%PDF-'),Buffer.alloc(1399995)]).toString('base64');
async function upload(path,extra={}){const b=writeBatch(db),uploadId='12345678-1234-1234-1234-123456789012';b.set(doc(db,path),{nome:'test.pdf',tipo:'application/pdf',dataUrl:url.slice(0,900000),partCount:3,dataLength:url.length,uploadId,...extra});for(let index=1;index<3;index++)b.set(doc(db,path+'~'+index),{baseSlot:'rgFrente',index,uploadId,data:url.slice(index*900000,(index+1)*900000)});return b.commit();}
try{
 await assertSucceeds(upload('preanalisesCDC/'+token+'/documentos/rgFrente'));
 await assertFails(getDoc(doc(db,'preanalisesCDC/'+token+'/documentos/rgFrente')));
 await assertFails(setDoc(doc(db,'preanalisesCDC/'+token+'/documentos/rgFrente~1'),{baseSlot:'rgFrente',index:1,uploadId:'wrong',data:'AAAA'}));
 await assertSucceeds(upload('correcoesCDC/'+key+'/documentos/rgFrente',{acao:'substituir',revisao:'rev'}));
 await assertSucceeds(setDoc(doc(db,'correcoesCDC',key),{estado:'enviado',envioConfirmado:true,itens:['rgFrente'],enviadoEm:serverTimestamp()},{merge:true}));
 await assertFails(upload('correcoesCDC/'+key+'/documentos/rgFrente',{acao:'substituir',revisao:'rev'}));
 console.log('PASS rules: large intake/correction, private reads, wrong version rejected, explicit send and closed upload');
}finally{await env.cleanup();}
