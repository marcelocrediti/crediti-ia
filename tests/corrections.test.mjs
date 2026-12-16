import assert from 'node:assert/strict';
import {syncCorrection,receiveCorrections} from '../cdc-corrections.mjs';
const pending={id:'sim',consultaStatusId:'key',dadosCliente:{cpf:'00000000000'},analiseCdc:{resultado:{status:'Pendente'},questionario:{documentosConferidos:true},conferencias:{x:1}},documentosEnviados:['rgFrente'],analiseDocumentos:{rgFrente:{old:true}}};
const makeDb=()=>{
 const rows=new Map([['simulacoes/sim',structuredClone(pending)],['simulacoes/sim/documentos/rgFrente',{nome:'wrong.pdf',dataUrl:'old'}],['consultasCDC/key',{status:'Pendente'}]]);
 const snap=p=>({id:p.split('/').at(-1),ref:ref(p),exists:rows.has(p),data:()=>structuredClone(rows.get(p))});
 const ref=p=>({path:p,collection:k=>ref(p+'/'+k),doc:k=>ref(p+'/'+k),get:async()=>p.split('/').length%2===0?snap(p):{docs:[...rows.keys()].filter(k=>k.startsWith(p+'/')&&k.split('/').length===p.split('/').length+1).map(snap)}});
 return {rows,collection:ref,runTransaction:async fn=>{const writes=[];await fn({get:r=>r.get(),set:(r,d)=>writes.push(()=>rows.set(r.path,d)),update:(r,d)=>writes.push(()=>rows.set(r.path,{...rows.get(r.path),...d})),delete:r=>writes.push(()=>rows.delete(r.path))});writes.forEach(f=>f());}};
};
const fb={firestore:{FieldValue:{serverTimestamp:()=>1}}};
const db=makeDb();await syncCorrection(pending,{db,fb});let job=db.rows.get('correcoesCDC/key');assert.equal(job.estado,'aberto');assert(job.slots.includes('rgFrente'));assert.equal(job.names.rgFrente,'wrong.pdf');
job.estado='enviado';job.itens=['rgFrente'];db.rows.set('correcoesCDC/key/documentos/rgFrente',{revisao:job.revisao,acao:'substituir',nome:'right.pdf',tipo:'application/pdf',dataUrl:'data:application/pdf;base64,JVBERg=='});
let sim=await receiveCorrections(pending,{db,fb});assert.equal(db.rows.get('simulacoes/sim/documentos/rgFrente').nome,'right.pdf');assert.equal(sim.analiseCdc.resultado,undefined);assert.equal(sim.analiseCdc.questionario.documentosConferidos,false);assert.deepEqual(sim.analiseCdc.conferencias,{});assert.equal(db.rows.get('consultasCDC/key').status,'Em análise');assert.equal(db.rows.get('correcoesCDC/key').estado,'recebido');
await receiveCorrections(sim,{db,fb});assert.equal(db.rows.get('simulacoes/sim/documentos/rgFrente').nome,'right.pdf');
const conflict=makeDb();await syncCorrection(pending,{db:conflict,fb});job=conflict.rows.get('correcoesCDC/key');job.estado='enviado';job.itens=['rgFrente'];conflict.rows.set('correcoesCDC/key/documentos/rgFrente',{revisao:job.revisao,acao:'excluir'});conflict.rows.set('simulacoes/sim/documentos/rgFrente',{dataUrl:'admin replacement'});await assert.rejects(receiveCorrections(pending,{db:conflict,fb}));assert.equal(conflict.rows.get('simulacoes/sim/documentos/rgFrente').dataUrl,'admin replacement');
const signed=makeDb();signed.rows.get('simulacoes/sim').aceite={timestamp:1};await syncCorrection(pending,{db:signed,fb});assert.equal(signed.rows.has('correcoesCDC/key'),false);
console.log('PASS correction creation, replacement, invalidation, idempotency, admin concurrency and signed protection');
