import {readDocument,readDocuments,setDocument,saveDocument,deleteDocument,MAX_DATA_URL} from './cdc-document-storage.mjs?v=20261218-1400';
import {prepareDocument,DOCUMENT_ACCEPT} from './cdc-upload.mjs?v=20261218-1400';
const groups={rgFrente:'Identidade: RG, CIN ou CNH',cpfFrente:'CPF',comprovanteResidencia:'Comprovante de residência',comprovanteRenda:'Comprovante de renda'};
const slotOk=k=>/^(rgFrente|cpfFrente|comprovanteResidencia|comprovanteRenda)(__[2-5])?$/.test(k)||k==='rgVerso';
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const pending=s=>!s.aceite&&!s.analiseCdc?.decisao&&s.analiseCdc?.resultado?.status==='Pendente';
const refFor=(db,key)=>db.collection('correcoesCDC').doc(key);
export async function syncCorrection(sim,{db,fb}){
 if(!sim.consultaStatusId||!pending(sim))return;
 const simRef=db.collection('simulacoes').doc(sim.id),ref=refFor(db,sim.consultaStatusId);
 const docs=await simRef.collection('documentos').get();
 const hydrated=await readDocuments(docs);
 const originals=Object.fromEntries(await Promise.all(Object.entries(hydrated).filter(([k])=>slotOk(k)).map(async ([k,d])=>[k,await digest(d.dataUrl||'')])));
 const names=Object.fromEntries(docs.docs.filter(d=>slotOk(d.id)).map(d=>[d.id,String(d.data().nome||'').slice(0,160)]));
 const slots=[...new Set([...Object.keys(originals),...Object.keys(groups)])].sort();
 const fingerprint=await digest(JSON.stringify({originals,cpf:sim.dadosCliente?.cpf,analysis:sim.analiseCdc?.avaliadoEm||0}));
 await db.runTransaction(async tx=>{
  const live=await tx.get(simRef),old=await tx.get(ref);
  if(!live.exists||!pending(live.data())||live.data().consultaStatusId!==sim.consultaStatusId)return;
  if(old.exists&&old.data().estado==='enviado')return;
  if(old.exists&&old.data().fingerprint===fingerprint&&old.data().estado==='aberto')return;
  tx.set(ref,{simId:sim.id,estado:'aberto',revisao:crypto.randomUUID(),slots,originals,names,fingerprint,criadoEm:fb.firestore.FieldValue.serverTimestamp()});
 });
}
export async function receiveCorrections(sim,{db,fb}){
 if(!sim.consultaStatusId||!pending(sim))return sim;
 const ref=refFor(db,sim.consultaStatusId),snap=await ref.get();
 if(!snap.exists||snap.data().estado!=='enviado')return sim;
 const task=snap.data(),simRef=db.collection('simulacoes').doc(sim.id);
 const staged=await ref.collection('documentos').get();
 const items=staged.docs.filter(d=>task.itens?.includes(d.id)&&d.data().revisao===task.revisao);
 if(items.length!==task.itens?.length)throw Error('O reenvio está incompleto. Os anexos anteriores foram preservados.');
 if(!items.length)return sim;
 await db.runTransaction(async tx=>{
  const live=await tx.get(simRef),job=await tx.get(ref),current=live.data();
  if(!pending(current)||current.consultaStatusId!==sim.consultaStatusId||job.data()?.revisao!==task.revisao||job.data()?.estado!=='enviado')return;
  const links=current.linkAssinatura?db.collection('assinaturasCDC').doc(current.linkAssinatura):null;
  const signed=links?await tx.get(links):null;
  if(signed?.data()?.aceite)throw Error('A assinatura já foi recebida. Os documentos foram preservados.');
  const changes=[];
  for(const item of items){
   const source=await tx.get(item.ref),target=simRef.collection('documentos').doc(item.id),old=await tx.get(target),data=await readDocument(item.ref,tx,source);
   if(!task.slots.includes(item.id)||data.revisao!==task.revisao||!['excluir','substituir'].includes(data.acao))throw Error('Correção inválida.');
   const fingerprint=old.exists?await digest((await readDocument(target,tx,old)).dataUrl||''):null;
   if(fingerprint!==(task.originals[item.id]||null))throw Error('Um anexo foi alterado no painel durante a correção. Confira antes de receber o reenvio.');
   if(data.acao==='substituir'&&(!['application/pdf','image/jpeg'].includes(data.tipo)||typeof data.dataUrl!=='string'||data.dataUrl.length>MAX_DATA_URL))throw Error('Arquivo de correção inválido.');
   changes.push({target,slot:item.id,data});
  }
  // Legacy removal-only drafts were previously marked sent without a submit.
  if(!changes.some(change=>change.data.acao==='substituir')&&job.data().envioConfirmado!==true){
    const {itens,enviadoEm,recebidoEm,...open}=job.data();
    tx.set(ref,{...open,estado:'aberto',revisao:crypto.randomUUID()});return;
  }
  const readings={...current.analiseDocumentos},sent=new Set(current.documentosEnviados||[]);
  for(const {target,slot,data}of changes){
   delete readings[slot];
   if(data.acao==='excluir'){deleteDocument(tx,target);sent.delete(slot);}else{setDocument(tx,target,{nome:data.nome,tipo:data.tipo,dataUrl:data.dataUrl,categoria:slot.split('__')[0],origemCorrecao:task.revisao});sent.add(slot);}
  }
  const analysis={...current.analiseCdc,questionario:{...current.analiseCdc?.questionario,documentosConferidos:false},conferencias:{},observacoes:'O cliente corrigiu os documentos. Confira os novos anexos e analise novamente.'};
  delete analysis.resultado;delete analysis.decisao;delete analysis.snapshot;
  tx.update(simRef,{analiseCdc:analysis,analiseDocumentos:readings,documentosEnviados:[...sent],status:'preanalise_recebida',linkAssinatura:null,correcaoRecebida:task.revisao});
  if(signed?.exists)tx.delete(links);
  tx.update(ref,{estado:'recebido',recebidoEm:fb.firestore.FieldValue.serverTimestamp()});
  tx.update(db.collection('consultasCDC').doc(sim.consultaStatusId),{status:'Em análise',motivos:[],atualizadoEm:fb.firestore.FieldValue.serverTimestamp()});
 });
 return {...(await simRef.get()).data(),id:sim.id};
}
export async function mountCorrections(root,key,{db,fb}){
 const ref=refFor(db,key);let snap;
 const unavailable=()=>{const p=document.createElement('p');p.textContent='Envio ainda não liberado. Peça à Crediti para atualizar a consulta no painel.';root.append(p);};
 try{snap=await ref.get({source:'server'});}catch{unavailable();return;}
 if(!snap.exists){unavailable();return;}
 const task=snap.data();
 if(task.estado!=='aberto'){
  const p=document.createElement('p');
  p.textContent=['enviado','recebido'].includes(task.estado)&&task.enviadoEm&&task.itens?.length
   ?'Documentos enviados para reanálise. Aguarde a conferência da Crediti.'
   :'Envio indisponível. Peça à Crediti para reabrir a correção.';
  root.append(p);return;
 }
 const section=document.createElement('section'),title=document.createElement('h3'),hint=document.createElement('p'),message=document.createElement('p'),submit=document.createElement('button');
 title.textContent='Corrigir documentos';hint.textContent='Anexe os documentos corretos e clique em Enviar para reanálise.';
 submit.type='button';submit.className='btn btn-primary';submit.textContent='Enviar para reanálise';message.setAttribute('role','status');section.append(title,hint);
 const changes=new Map(),controls=[];let sending=false;
 for(const slot of task.slots){
  const row=document.createElement('div'),label=document.createElement('p'),file=document.createElement('input'),remove=document.createElement('button'),undo=document.createElement('button'),state=document.createElement('p');
  label.textContent=(task.names?.[slot]?task.names[slot]+' • ':'')+(slot==='rgVerso'?'Identidade: verso':groups[slot.split('__')[0]])+(slot.includes('__')?' • anexo '+slot.split('__')[1]:'');
  file.type='file';file.accept=DOCUMENT_ACCEPT;file.setAttribute('aria-label','Substituir '+label.textContent);
  remove.type=undo.type='button';remove.className=undo.className='btn btn-outline';remove.textContent='Apagar arquivo';undo.textContent='Desfazer alteração';remove.hidden=!task.originals[slot];undo.hidden=true;
  file.onchange=()=>{if(file.files[0]){changes.set(slot,{file:file.files[0]});state.textContent='Novo arquivo: '+file.files[0].name;undo.hidden=false;remove.hidden=false;}else{changes.delete(slot);state.textContent='';undo.hidden=true;remove.hidden=!task.originals[slot];}};
  remove.onclick=()=>{file.value='';if(task.originals[slot]){changes.set(slot,{acao:'excluir'});state.textContent='Arquivo marcado para exclusão. Envie para reanálise para confirmar.';undo.hidden=false;}else{changes.delete(slot);state.textContent='';remove.hidden=true;undo.hidden=true;}};
  undo.onclick=()=>{changes.delete(slot);file.value='';state.textContent='';undo.hidden=true;remove.hidden=!task.originals[slot];};
  row.append(label,file,remove,undo,state);section.append(row);controls.push(file,remove,undo);
 }
 section.append(submit,message);root.append(section);
 submit.onclick=async()=>{
  if(sending)return;
  if(!changes.size){message.textContent='Adicione ou apague um arquivo antes de enviar para reanálise.';return;}
  sending=true;
  controls.forEach(e=>e.disabled=true);submit.disabled=true;message.textContent='Enviando correções…';
  try{
   const prepared=[];
   for(const [slot,change]of changes){let data={revisao:task.revisao,acao:'excluir'};if(change.file){const file=await prepareDocument(change.file);data={...data,...file,nome:String(file.nome).replace(/[<>"'`&]/g,'').slice(0,160),acao:'substituir'};}prepared.push([slot,data]);}
   // Stage each file separately to stay below the batch size limit. Only the
   // explicit final transition makes this revision available for reanalysis.
   for(const [slot,data]of prepared){
     const target=ref.collection('documentos').doc(slot);
     if(data.acao==='excluir')await target.set(data);else await saveDocument(db,target,data);
   }
   await ref.update({estado:'enviado',envioConfirmado:true,itens:prepared.map(([slot])=>slot),enviadoEm:fb.firestore.FieldValue.serverTimestamp()});
   section.replaceChildren();const ok=document.createElement('h3'),text=document.createElement('p');ok.textContent='Documentos enviados para reanálise';text.textContent='Aguarde a conferência da Crediti.';section.append(ok,text);
  }catch(error){sending=false;message.textContent=error.code==='permission-denied'?'Esta correção não está mais disponível. Consulte a proposta novamente.':error.message;controls.forEach(e=>e.disabled=false);submit.disabled=false;}
 };
}

