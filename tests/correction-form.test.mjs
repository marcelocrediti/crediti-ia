import assert from 'node:assert/strict';
import {mountCorrections} from '../cdc-corrections.mjs';
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.files=[];this.disabled=false;this.textContent='';}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 setAttribute(k,v){this[k]=v;}
 all(){return [this,...this.children.flatMap(x=>x.all())];}
}
globalThis.document={createElement:tag=>new Element(tag)};
globalThis.FileReader=class{async readAsDataURL(blob){this.result='data:application/pdf;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}};
let job={estado:'aberto',revisao:'one',slots:['rgFrente'],names:{rgFrente:'old.pdf'},originals:{rgFrente:'hash'}},commits=0,fail=false;
const writes=[];
const ref={get:async()=>({exists:true,data:()=>structuredClone(job)}),update:async d=>{if(fail)throw Error('Falha de envio');commits++;Object.assign(job,d);},collection:()=>({doc:slot=>({slot,set:async data=>{if(fail)throw Error('Falha de envio');writes.push({slot,data});}})})};
const db={collection:()=>({doc:()=>ref}),batch:()=>{const pending=[];return {set:(r,d)=>pending.push({slot:r.slot,data:d}),commit:async()=>{if(fail)throw Error('Falha de envio');writes.push(...pending);}};}};
const fb={firestore:{FieldValue:{serverTimestamp:()=>123}}};
const mount=async()=>{const root=new Element('root');await mountCorrections(root,'key',{db,fb});return root;};
const button=(root,label)=>root.all().find(x=>x.tag==='button'&&x.textContent===label);
let root=await mount();assert.equal(commits,0);root=await mount();assert.equal(commits,0);
const send=button(root,'Enviar para reanálise');await send.onclick();assert.equal(commits,0);
button(root,'Apagar arquivo').onclick();assert.equal(commits,0);button(root,'Desfazer alteração').onclick();
let input=root.all().find(x=>x.type==='file');const pdf=new Blob(['%PDF-1.4\nexample'],{type:'application/pdf'});pdf.name='correct.pdf';input.files=[pdf];input.onchange();assert.equal(commits,0);
// Closing/reopening before sending never creates a submission.
root=await mount();assert.equal(commits,0);assert.equal(job.estado,'aberto');
input=root.all().find(x=>x.type==='file');input.files=[pdf];input.onchange();
const final=button(root,'Enviar para reanálise');fail=true;await final.onclick();assert.equal(commits,0);assert.equal(job.estado,'aberto');assert.equal(final.disabled,false);
fail=false;await Promise.all([final.onclick(),final.onclick()]);assert.equal(commits,1);assert.equal(job.estado,'enviado');assert.equal(writes[0].data.acao,'substituir');assert.equal(writes[0].data.nome,'correct.pdf');
root=await mount();assert.equal(button(root,'Enviar para reanálise'),undefined);assert.match(root.children[0].textContent,/enviados para reanálise/);
job.estado='cancelado';root=await mount();assert.doesNotMatch(root.children[0].textContent,/enviados/);
job={estado:'aberto',revisao:'two',slots:['rgFrente'],originals:{rgFrente:'hash'}};root=await mount();button(root,'Apagar arquivo').onclick();assert.equal(job.estado,'aberto');await button(root,'Enviar para reanálise').onclick();assert.equal(job.estado,'enviado');assert.equal(writes.at(-1).data.acao,'excluir');
console.log('PASS opening/reopening, selection, removal, failed send, explicit send, double-click and status messages');

