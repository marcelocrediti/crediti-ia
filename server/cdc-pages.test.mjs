import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {readDocument,mergeDocumentPages} from './cdc-analysis.mjs';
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
const conflict=mergeDocumentPages([base,{...base,cpf:'52998224725'},{...base,cpf:'11111111111'}],'rgFrente');assert(conflict.conflitoCpf);assert.equal(conflict.legibilidade,'incerto');
await assert.rejects(readDocument({responses:{create:async()=>{throw Error('network');}}},input,'rgFrente'),/network/);
await assert.rejects(readDocument(openai,'data:application/pdf;base64,'+Buffer.from('%PDF-broken').toString('base64'),'rgFrente'));
console.log('PASS: all 3 PDF pages physically processed, old RG + CPF merged, conflicts retained, partial/invalid PDF fails technically');
