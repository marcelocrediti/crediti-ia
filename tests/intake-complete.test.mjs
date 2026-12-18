import assert from 'node:assert/strict';
import {mountCustomer,receiveSubmission,digest} from '../cdc-preanalise.mjs';
const {parseHTML}=await import(process.env.CDC_TEST_DOM_MODULE||'linkedom');
const {document}=parseHTML('<html><body><main></main></body></html>');globalThis.document=document;globalThis.setTimeout=()=>0;
globalThis.FileReader=class{async readAsDataURL(blob){this.result='data:application/pdf;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}};
const token='a'.repeat(64),cpf='12345678909';
const rows=new Map();const sim={id:'test',cliente:'Pessoa Fictícia',dadosCliente:{cpf},linkPreanalise:token,valor:1000};
rows.set('simulacoes/test',sim);rows.set('preanalisesCDC/'+token,{estado:'aberto',criadoEm:{toMillis:()=>Date.now()},proposta:{cliente:'Pessoa Fictícia',valor:1000,parcela:100,prazo:12,taxa:2,dataPrimeira:'2027-01-16',dataUltima:'2027-12-16'},cpfHash:await digest(token+cpf),codigoConsulta:'b'.repeat(32)});
const ref=path=>({path,collection:k=>ref(path+'/'+k),doc:k=>ref(path+'/'+k),get:async()=>({exists:rows.has(path),data:()=>rows.get(path)}),set:async d=>rows.set(path,d),update:async d=>rows.set(path,{...rows.get(path),...d})});
const db={collection:ref,batch:()=>({set:(r,d)=>r.set(d),commit:async()=>{}}),runTransaction:async fn=>fn({get:r=>r.get(),set:(r,d)=>r.set(d),update:(r,d)=>r.update(d)})};const fb={firestore:{FieldValue:{serverTimestamp:()=>123}}};
const root=document.querySelector('main');await mountCustomer(root,token,{db,fb,logo:''});
const values={nome:'Pessoa Fictícia',cpf,rg:'12345',nasc:'1990-01-01',pai:'Não consta',mae:'Mãe Fictícia',prof:'Autônomo',renda:'2.000,00',escola:'Ensino médio',tel:'85999990000',email:'pessoa@example.com',cep:'62600-000',rua:'Rua Teste',numero:'S/N',bairro:'Centro',complemento:'',cidade:'Itapajé',uf:'CE',pix:'pessoa@example.com','pix-tipo':'email'};
const set=(el,v)=>{assert(el);if(el.tagName==='SELECT'){for(const o of el.querySelectorAll('option'))o.removeAttribute('selected');el.querySelector('option[value="'+v+'"]').selected=true;}else el.value=v;};
for(const [k,v]of Object.entries(values))set(root.querySelector('#dc-'+k),v);
for(const [k,v]of Object.entries({despesas:'500',outrasParcelas:'0',restricao:'nao',residenciaTitular:'proprio'}))set(root.querySelector('[name="'+k+'"]'),v);
root.querySelector('[name=consentimento]').checked=true;
const pdf=new Blob(['%PDF-1.4\ntest'],{type:'application/pdf'});pdf.name='ficticio.pdf';for(const f of root.querySelectorAll('[data-files]')){f.files=f.getAttribute('data-files')==='cpfFrente'?[]:[pdf];f.onchange();}
const rgList=root.querySelector('[data-file-label="rgFrente"]');assert.match(rgList.textContent,/Apagar arquivo/);rgList.querySelector('button').onclick();assert.equal(rgList.children.length,0);
const rgInput=root.querySelector('[data-files="rgFrente"]');rgInput.files=[pdf];rgInput.onchange();assert.match(rgList.textContent,/ficticio/);
assert.equal(rows.get('preanalisesCDC/'+token).estado,'aberto');
const form=root.querySelector('form');await form.onsubmit({preventDefault(){}});
assert.equal(rows.get('preanalisesCDC/'+token).estado,'enviado',root.textContent);
const answer=rows.get('preanalisesCDC/'+token).resposta;assert.equal(answer.cadastro.pix,values.pix);assert.equal(answer.cadastro.nomeMae,values.mae);assert.equal(answer.cadastro.enderecoEstruturado.cep,values.cep);
const received=await receiveSubmission(sim,{db});assert.deepEqual(received.dadosCliente,answer.cadastro);assert.equal(received.cliente,values.nome);assert.equal(received.analiseCdc.questionario.renda,2000);assert.equal(received.analiseCdc.decisao,undefined);
// Reopening a received intake must not overwrite later administrator corrections.
received.dadosCliente.nomeMae='Correção administrativa';await receiveSubmission(received,{db});assert.equal(rows.get('simulacoes/test').dadosCliente.nomeMae,'Correção administrativa');
console.log('PASS complete first-link form, document upload, Pix/address/filiation transfer, consent and idempotent admin edits');

