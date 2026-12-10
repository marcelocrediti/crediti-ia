import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {readDocument,mergeDocumentPages,reconcilePageIdentity} from './cdc-analysis.mjs';
const pdf=await PDFDocument.create();for(let i=0;i<3;i++)pdf.addPage().drawText('Synthetic page '+(i+1));
const input='data:application/pdf;base64,'+Buffer.from(await pdf.save()).toString('base64');
const base={legibilidade:'legivel',tipo:'identidade',tipoIdentidade:'rg',nome:'JOSE DA SILVA',cpf:null,cpfParcial:null,numeroUnicoCin:null,subtipo:'outro',competencias:[],observacoes:'Modelo antigo, emissão em 1989.',dataDocumento:'1989-01-01'};
let calls=0;const seen=[];
const openai={responses:{create:async request=>{
 const n=calls++;assert(request.instructions.includes('mais de 30 anos'));
 const file=request.input[0].content.find(x=>x.type==='input_file');
 const page=await PDFDocument.load(Buffer.from(file.file_data.split(',')[1],'base64'));assert.equal(page.getPageCount(),1);seen.push(n);
 return {status:'completed',output_text:JSON.stringify(n===0?base:n===1?{...base,tipo:'cpf',tipoIdentidade:'outro',cpf:'52998224725'}:{...base,tipo:'outro',tipoIdentidade:'outro',nome:null,observacoes:'Verso sem campos adicionais.'})};
}}};
const r=await readDocument(openai,input,'rgFrente');assert.equal(calls,3);assert.equal(r.cpf,'52998224725');assert.equal(r.paginasLidas,3);assert.equal(r.paginasTotal,3);assert.equal(r.legibilidade,'legivel');assert(r.leituraCompleta);assert.equal(r.dataDocumento,'1989-01-01');
const conflict=mergeDocumentPages([base,{...base,cpf:'52998224725'},{...base,cpf:'11111111111'}],'rgFrente');assert(conflict.conflitoCpf);assert.equal(conflict.legibilidade,'legivel');
await assert.rejects(readDocument({responses:{create:async()=>{throw Error('network');}}},input,'rgFrente'),/network/);
await assert.rejects(readDocument(openai,'data:application/pdf;base64,'+Buffer.from('%PDF-broken').toString('base64'),'rgFrente'));
console.log('PASS: all 3 PDF pages physically processed, old RG + CPF merged, conflicts retained, partial/invalid PDF fails technically');

const varied=mergeDocumentPages([base,{...base,nome:'MARIA DA SILVA'}],'rgFrente');
assert(varied.conflitoNome);assert.equal(varied.legibilidade,'legivel');
for(const concl of ['mesmo_titular','titulares_distintos','inconclusivo']){
 const reconciler={responses:{create:async req=>{assert(req.instructions.includes('nome de pai, mãe'));return {status:'completed',output_text:JSON.stringify({...base,cpf:'52998224725',conclusao:concl,evidencia:'Conferência das páginas 1 e 2.'})};}}};
 const result=await reconcilePageIdentity(reconciler,input,varied);
 assert.equal(result.titularesDistintosConfirmados,concl==='titulares_distintos');assert.equal(result.conferenciaTitularInconclusiva,concl==='inconclusivo');assert.equal(result.conflitoNome,false);assert.equal(result.legibilidade,'legivel');
}
console.log('PASS: name variation does not change legibility; joint reread distinguishes same holder, true conflict and uncertainty');
