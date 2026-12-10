import assert from 'node:assert/strict';
import {documentFindings,statementCoverage,completeCpf,documentIncomeSummary,documentCpf} from '../cdc-policy.mjs';
import {createReviewContext} from '../cdc-review.mjs';
const cpf='52998224725'; // synthetic fixture
const doc=(key,tipo,extra={})=>({key,label:key+'.pdf',d:{tipo,nome:'José da Silva',cpf,legibilidade:'legivel',...extra}});
const id=doc('rgFrente','identidade');
const home=doc('comprovanteResidencia','residencia');
const bank=doc('comprovanteRenda','conta',{extratoBancario:true,rendaLiquida:2000,competencias:['2026-09','2026-10']});
const check=(docs,opts={})=>documentFindings({q:{renda:2000,residenciaTitular:'proprio',documentosConferidos:true},cliente:'José da Silva',cpf,readDocs:docs,today:'2026-11-20',...opts});
assert.deepEqual(check([id,home,bank]).pending,[]);
assert(!check([doc('rgFrente','identidade',{nome:'JOSE SILVA'}),home,bank]).pending.length);
assert(!check([doc('rgFrente','identidade',{nome:'José da Silvva'}),home,bank]).pending.length);
assert(check([doc('rgFrente','identidade',{nome:'Maria da Silva'}),home,bank]).pending.some(x=>x.startsWith('Nome divergente')));
assert(check([doc('rgFrente','identidade',{cpf:'11111111111'}),home,bank]).pending.some(x=>x.startsWith('CPF divergente')));
assert(check([doc('rgFrente','identidade',{cpf:null}),home,bank]).pending.some(x=>x.startsWith('Leitura do CPF inconclusiva')));
assert(!completeCpf('***.982.247-25'));
assert(completeCpf('529.982.247-25'));
assert(!check([id,doc('cpfFrente','identidade'),home,bank]).pending.length);
assert(check([id,home,doc('comprovanteRenda','conta',{extratoBancario:false})]).pending.some(x=>x.startsWith('Documento inadequado')));
assert(!check([id,doc('comprovanteResidencia','conta',{contemEndereco:true}),bank]).pending.length);
assert(check([id,doc('comprovanteResidencia','conta',{contemEndereco:false}),bank]).pending.some(x=>x.startsWith('Documento inadequado')));
assert.deepEqual(check([id,home,{...bank,d:{...bank.d,rendaLiquida:null}}]).pending,[]);
assert(!check([id,home,{...bank,d:{...bank.d,rendaLiquida:null}}]).pending.some(x=>x.startsWith('Documento inadequado')));
assert(!statementCoverage([{...bank,d:{...bank.d,competencias:['2026-10']}}],'2026-11-20').ok);
assert(!statementCoverage([{...bank,d:{...bank.d,competencias:['2026-07','2026-08']}}],'2026-11-20').ok);
assert(statementCoverage([{...bank,d:{...bank.d,competencias:[],periodoInicio:'2026-09-22',periodoFim:'2026-11-20'}}],'2026-11-20').ok);
assert(statementCoverage([{...bank,d:{...bank.d,competencias:['2025-11','2025-12']}}],'2026-01-10').ok);
let reads=0,release;
const db={collection:()=>({doc:()=>({collection:()=>({get:()=>{reads++;return new Promise(r=>{release=r;});}})})})};
const ctx=createReviewContext({db});const first=ctx.loadDocumentos('test'),second=ctx.loadDocumentos('test');
await Promise.resolve();release({docs:[]});await Promise.all([first,second]);assert.equal(reads,1);
const next=ctx.loadDocumentos('test');await Promise.resolve();release({docs:[]});await next;assert.equal(reads,2);
console.log('PASS: bank content, two months, CPF automatic, names, income uncertainty, residence and shared reads');
let historyReads=0,finishHistory;
const historyContext=createReviewContext({db:{collection:()=>({get:()=>{historyReads++;return new Promise(resolve=>{finishHistory=resolve;});}})}});
const h1=historyContext.listSims(),h2=historyContext.listSims();
await Promise.resolve();finishHistory({docs:[{id:'one',data:()=>({historicoCrediti:[]})}]});
assert.deepEqual(await h1,await h2);assert.equal(historyReads,1);
const h3=historyContext.listSims();await Promise.resolve();finishHistory({docs:[]});await h3;assert.equal(historyReads,2);
let transientReads=0;
const retryContext=createReviewContext({db:{collection:()=>({get:async()=>{if(++transientReads===1)throw Object.assign(Error('offline'),{code:'unavailable'});return {docs:[]};}})}});
assert.deepEqual(await retryContext.listSims(),[]);assert.equal(transientReads,2);
let deniedReads=0;
const deniedContext=createReviewContext({db:{collection:()=>({get:async()=>{deniedReads++;throw Object.assign(Error('denied'),{code:'permission-denied'});}})}});
await assert.rejects(deniedContext.listSims(),/denied/);assert.equal(deniedReads,1);
assert(!check([doc('rgFrente','identidade',{nome:'JOSE DA SILVA'}),home,bank]).pending.length);
assert(!check([doc('rgFrente','identidade',{nome:'Conceição Gonçalves'}),home,bank],{cliente:'Conceicao Goncalves',readDocs:[doc('rgFrente','identidade',{nome:'Conceição Gonçalves'})]}).pending.some(x=>x.startsWith('Nome divergente')));
console.log('PASS: shared history, fresh subsequent read, transient retry, permission failure preserved, accents and cedilla');

// Document-specific income rules and misleading receipt flags.
const payroll=doc('comprovanteRenda','renda',{subtipo:'contracheque',rendaLiquida:2000});
const inss=doc('comprovanteRenda','renda',{subtipo:'pagamento_inss',rendaLiquida:null,valorBeneficio:2000});
assert.deepEqual(check([id,home,inss]).pending,[]);
assert.deepEqual(check([id,home,payroll]).pending,[]);
assert(check([id,home,{...payroll,d:{...payroll.d,rendaLiquida:null}}]).pending.some(x=>x.startsWith('Renda não confirmada')));
assert(check([id,home,{...payroll,d:{...payroll.d,rendaLiquida:1000}}]).pending.some(x=>x.startsWith('Renda divergente')));
assert(!check([id,home,{...bank,d:{...bank.d,rendaLiquida:1000}}]).pending.some(x=>x.startsWith('Renda divergente')));
for(const subtipo of ['pix','recibo_transferencia']){
 const receipt=doc('comprovanteRenda','renda',{subtipo,extratoBancario:true,rendaLiquida:2000,competencias:['2026-09','2026-10']});
 assert(check([id,home,receipt]).pending.some(x=>x.startsWith('Documento inadequado')));
 assert(!statementCoverage([receipt],'2026-11-20').ok);
 assert(check([id,home,bank,receipt]).pending.some(x=>x.startsWith('Documento inadequado')));
}
assert(!check([id,home,{...bank,d:{...bank.d,subtipo:'extrato_bancario',observacoes:'Movimentações com vários Pix recebidos'}}]).pending.length);
assert(check([id,home,doc('comprovanteRenda','renda',{subtipo:'outro',rendaLiquida:2000})]).pending.some(x=>x.startsWith('Documento inadequado')));
for(const [a,b]of [['Conceição Gonçalves','CONCEICAO GONCALVES'],['Ana-Cláudia D’Ávila','ANA CLAUDIA DAVILA'],['João Gonçalves','JOAO GONCALVES']]){
 const r=check([doc('rgFrente','identidade',{nome:a})],{cliente:b});
 assert(!r.pending.some(x=>x.startsWith('Nome divergente')),a);
}
assert(!documentIncomeSummary(bank.d).includes('Não identificada'));
assert(!documentIncomeSummary(inss.d).includes('Não identificada'));
assert.equal(documentIncomeSummary(id.d),'');
assert(documentIncomeSummary({...payroll.d,rendaLiquida:null}).includes('Não identificada'));
console.log('PASS: payroll-only net income, INSS accepted, Pix rejected, transfers rejected, statement Pix allowed, punctuation names');

// Abbreviated names in income/statement evidence do not imply a different person.
for(const nome of ['Francisco','FRANCISCO JOSE']){
 const statement={...bank,d:{...bank.d,nome,cpf:null}};
 const person=doc('rgFrente','identidade',{nome:'Francisco José de Teste'});
 const address=doc('comprovanteResidencia','residencia',{nome:'Francisco José de Teste'});
 assert.deepEqual(check([person,address,statement],{cliente:'Francisco José de Teste'}).pending,[]);
 for(const subtipo of ['contracheque','pagamento_inss'])assert(!check([person,address,doc('comprovanteRenda','renda',{nome,cpf:null,subtipo,rendaLiquida:2000})],{cliente:'Francisco José de Teste'}).pending.some(x=>x.startsWith('Nome divergente')));
}
assert(check([id,home,{...bank,d:{...bank.d,nome:'Maria'}}]).pending.some(x=>x.startsWith('Nome divergente')));
assert(check([id,home,{...bank,d:{...bank.d,nome:'José',cpf:'11111111111'}}]).pending.some(x=>x.startsWith('CPF divergente')));
assert(check([doc('rgFrente','identidade',{nome:'José'}),home,bank]).pending.some(x=>x.startsWith('Nome divergente')));
const cin=doc('rgFrente','identidade',{tipoIdentidade:'cin',cpf:null,numeroUnicoCin:cpf});
assert.equal(documentCpf(cin.d),cpf);assert.deepEqual(check([cin,home,bank]).pending,[]);
assert.equal(documentCpf({...cin.d,tipoIdentidade:'rg'}),'');
assert.equal(documentCpf({...cin.d,tipoIdentidade:'cnh'}),'');
assert.equal(documentCpf({...cin.d,numeroUnicoCin:'***.982.247-25'}),'');
console.log('PASS: one/two-name income prefixes, different names/CPFs preserved, CIN unique number, no old-RG/CNH-registration substitution');

const partialIdentity=doc('rgFrente','identidade',{legibilidade:'incerto',cpf:'52998224725'});
const partialFindings=check([partialIdentity,home,bank]);
assert(!partialFindings.pending.some(x=>x.startsWith('Leitura do CPF inconclusiva')));
const conflictingPartial=check([doc('rgFrente','identidade',{legibilidade:'incerto',cpf:'12345678901'}),home,bank]);
assert(conflictingPartial.pending.some(x=>x.startsWith('CPF divergente')));
console.log('PASS: extracted CPF retained for partially readable identity; differing CPF still flagged');
const oldId=doc('rgFrente','identidade',{tipoIdentidade:'rg',dataDocumento:'1989-03-01'});
assert.deepEqual(check([oldId,home,bank]).pending,[]);
const pages=[{...bank.d,subtipo:'extrato_bancario',competencias:['2026-09']},{...bank.d,subtipo:'extrato_bancario',competencias:['2026-10']}];
assert.deepEqual(check([oldId,home,{...bank,d:{...pages[0],documentosPaginas:pages}}]).pending,[]);
assert(check([{...oldId,d:{...oldId.d,titularesDistintosConfirmados:true}},home,bank]).pending.some(x=>x.includes('titulares diferentes')));
console.log('PASS: 37-year-old RG allowed, all statement page months included, conflicts remain visible');

assert(!check([{...oldId,d:{...oldId.d,conflitoNome:true}},home,bank]).pending.some(x=>x.startsWith('Titulares diferentes')));
