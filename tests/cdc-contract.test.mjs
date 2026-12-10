import assert from 'node:assert/strict';
import {collectContractData,missingContractData,approvalPdfLines} from '../cdc-contract.mjs';
import {sameQuestionnaire,canonical,creditSnapshot} from '../cdc-review.mjs';
const q={renda:2000,despesas:100,outrasParcelas:0,restricao:'nao',residenciaTitular:'proprio',documentosConferidos:true};
assert(sameQuestionnaire(q,JSON.parse(canonical({...q,cpfNaIdentidade:true}))));
assert(!sameQuestionnaire(q,{...q,renda:1000}));
const original={cpf:'123.456.789-00',endereco:'Endereço da pré-análise',campoAdicional:'preservar'};
const fields={'dc-cpf':'123.456.789-00','dc-nasc':'1990-01-01','dc-tel':'(85) 99999-0000','dc-prof':'Autônomo','dc-pix':'cliente@example.test','dc-pix-tipo':'email'};
const d=collectContractData(original,key=>fields[key]);
assert.equal(d.endereco,original.endereco);assert.equal(d.campoAdicional,'preservar');assert.equal(d.cpf,'12345678900');assert.equal(d.pix,fields['dc-pix']);assert.deepEqual(missingContractData(d),[]);
assert(missingContractData({...d,pix:''}).includes('chave Pix'));
const sim={id:'fixture',cliente:'Pessoa Fictícia',valor:500,parcela:50,prazo:12,taxa:1.5,dadosCliente:original,analiseCdc:{questionario:q,decisao:{status:'Aprovada',motivo:'Documentos conferidos',data:1795190400000,por:'admin-ficticio',modo:'manual'}},retornoBruto:99};
const ctx={listSims:async()=>[sim],loadDocumentos:async()=>({rgFrente:{dataUrl:'original'}})};
const snapshot=await creditSnapshot(sim,ctx);
assert.equal(snapshot,await creditSnapshot(JSON.parse(canonical({...sim,dadosCliente:d})),ctx),'Cadastro, Pix e ordem das chaves não invalidam avaliação');
assert.notEqual(snapshot,await creditSnapshot({...sim,dadosCliente:{...d,cpf:'99999999999'}},ctx));
assert.notEqual(snapshot,await creditSnapshot({...sim,parcela:500},ctx));
assert.notEqual(snapshot,await creditSnapshot(sim,{...ctx,loadDocumentos:async()=>({rgFrente:{dataUrl:'modificado'}})}));
const lines=approvalPdfLines(sim).join('\n');assert(lines.includes('Documentos conferidos'));assert(lines.includes('admin-ficticio'));assert(!lines.includes('99'));assert.deepEqual(approvalPdfLines({...sim,analiseCdc:{}}),[]);
console.log('PASS: order-independent questionnaire and evidence, completion preserves approval, real changes require review, contact/Pix persistence and approval PDF content');

for(const tipo of ['aleatoria','cpf','email','telefone']){const saved=collectContractData(d,k=>({'dc-pix':'chave fictícia','dc-pix-tipo':tipo})[k]);assert.equal(saved.pixTipo,tipo);assert.equal(collectContractData(saved,()=>undefined).pixTipo,tipo);}
assert(missingContractData({...d,pixTipo:''}).includes('tipo da chave Pix'));
