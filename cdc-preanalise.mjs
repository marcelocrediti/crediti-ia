import {readDocument,readDocuments,setDocument,saveDocument,deleteDocument,MAX_DATA_URL} from './cdc-document-storage.mjs?v=20261218-1400';
import {customerFields,collectCustomerData,validateCustomerData} from './cdc-customer-data.mjs?v=20261216-cadastro';
import {DOCUMENT_ACCEPT,DOCUMENT_HINT,prepareDocument} from './cdc-upload.mjs?v=20261218-1400';
// Remote intake is separate from contracts. Public input never approves credit.
import {newCode,statusKey,statusRecord,showReceipt} from './cdc-status.mjs?v=20261218-1400';
export const TTL_MS=24*60*60*1000;
export const GROUPS=[['rgFrente','Identidade: RG, CIN ou CNH, frente e verso'],['cpfFrente','CPF, se não constar na identidade'],['comprovanteResidencia','Comprovante de residência recente'],['comprovanteRenda','Renda: 3 contracheques/holerites, extrato de pagamento do INSS ou extrato/comprovante bancário dos últimos 60 dias. Comprovante Pix não é aceito']];
export const WARNING='A nova parcela pode usar até 15% do que sobra da renda após os gastos e as parcelas atuais. Depois da nova parcela, devem restar pelo menos R$ 600,00 por mês. Empréstimo mínimo: R$ 300,00. Sujeito à análise.';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=(v,max=160)=>String(v??'').replace(/[<>"'`&]/g,'').trim().slice(0,max);
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const digits=v=>String(v||'').replace(/\D/g,'');

export function formatCpf(value){
  return digits(value).slice(0,11).replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3}\.\d{3})(\d)/,'$1.$2').replace(/(\.\d{3})(\d)/,'$1-$2');
}
export function formatPhone(value){
  let n=digits(value);
  if((n.length===12||n.length===13)&&n.startsWith('55'))n=n.slice(2);
  n=n.slice(0,11);
  if(!n)return '';
  if(n.length<=2)return '('+n;
  const local=n.slice(2),split=local.length>8?5:4;
  return '('+n.slice(0,2)+') '+local.slice(0,split)+(local.length>split?'-'+local.slice(split):'');
}
function bindNumberMask(input,format){
  const apply=()=>{
    const old=input.value,pos=input.selectionStart??old.length;
    const count=digits(old.slice(0,pos)).length;
    input.value=format(old);
    if(pos===old.length){input.setSelectionRange(input.value.length,input.value.length);return;}
    let caret=0,seen=0;
    while(caret<input.value.length&&seen<count){if(/\d/.test(input.value[caret]))seen++;caret++;}
    input.setSelectionRange(caret,caret);
  };
  input.addEventListener('input',apply);
  input.addEventListener('blur',()=>{input.value=format(input.value);});
  input.value=format(input.value);
}

export function validCpf(value){const c=digits(value);if(!/^\d{11}$/.test(c)||/^(\d)\1{10}$/.test(c))return false;for(let n=9;n<11;n++){let sum=0;for(let i=0;i<n;i++)sum+=Number(c[i])*(n+1-i);if(Number(c[n])!==((sum*10)%11)%10)return false;}return true;}
export function amount(v){const s=String(v).trim();return s?Number(s.includes(',')?s.replace(/\./g,'').replace(',','.'):/^\d{1,3}(\.\d{3})+$/.test(s)?s.replace(/\./g,''):s):NaN;}
export const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))).map(n=>n.toString(16).padStart(2,'0')).join('');
export function publicProposal(s){return Object.fromEntries(['cliente','valor','prazo','parcela','taxa','cet','cetAnual','dataPrimeira','dataUltima'].filter(k=>s[k]!==undefined).map(k=>[k,s[k]]));}
export function validateResidence(q){if(!['proprio','terceiro'].includes(q.residenciaTitular))throw Error('Informe em nome de quem está o comprovante de endereço.');if(q.residenciaTitular==='terceiro'&&!String(q.residenciaJustificativa||'').trim())throw Error('Justifique o comprovante de endereço em nome de terceiro.');}
export function validateQuestionnaire(q){for(const k of ['renda','despesas','outrasParcelas'])if(!Number.isFinite(q[k])||q[k]<0||q[k]>10000000)throw Error('Informe renda, despesas e parcelas com valores válidos.');if(q.renda<=0)throw Error('Informe a renda líquida mensal.');if(!['sim','nao','nao_sei'].includes(q.restricao))throw Error('Informe se há restrições.');}
export async function createLink(s,ctx){
  const {db,fb}=ctx,cpf=digits(s.dadosCliente?.cpf);
  if(!validCpf(cpf))throw Error('Informe um CPF válido antes de gerar o link.');
  if(s.aceite||s.analiseCdc?.decisao)throw Error('Esta ficha já tem uma decisão ou contrato. Crie uma nova simulação.');
  const existing=await db.collection('simulacoes').doc(s.id).collection('documentos').limit(1).get();
  if(!existing.empty)throw Error('Esta ficha já recebeu documentos. Continue a análise pelo painel.');
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(n=>n.toString(16).padStart(2,'0')).join('');
  const cpfHash=await digest(token+cpf),ref=db.collection('preanalisesCDC').doc(token);
  const codigoConsulta=newCode(),consultaStatusId=await statusKey(cpf,codigoConsulta);
  await db.runTransaction(async tx=>{
    const current=await tx.get(db.collection('simulacoes').doc(s.id));if(!current.exists)throw Error('Salve a simulação antes de gerar o link.');
    const d=current.data();if(d.aceite||d.analiseCdc?.decisao||d.preanaliseRecebida)throw Error('Esta ficha já foi concluída ou recebida.');
    if(JSON.stringify(publicProposal(d))!==JSON.stringify(publicProposal(s)))throw Error('A simulação mudou. Calcule novamente.');
    if(d.linkPreanalise){const old=await tx.get(db.collection('preanalisesCDC').doc(d.linkPreanalise));if(old.data()?.estado==='enviado')throw Error('O cliente já enviou a ficha. Abra o painel para receber os documentos.');}
    tx.set(ref,{simId:s.id,proposta:publicProposal(s),cpfHash,codigoConsulta,criadoEm:fb.firestore.FieldValue.serverTimestamp(),estado:'aberto'});
    if(d.consultaStatusId)tx.delete(db.collection('consultasCDC').doc(d.consultaStatusId));
    tx.set(db.collection('consultasCDC').doc(consultaStatusId),statusRecord(s,fb));
    if(d.linkPreanalise)tx.update(db.collection('preanalisesCDC').doc(d.linkPreanalise),{estado:'revogado'});
    tx.update(db.collection('simulacoes').doc(s.id),{linkPreanalise:token,status:'preanalise_aguardando',consultaStatusId});
  });
  const record=(await ref.get({source:'server'})).data();
  return {token,expires:record.criadoEm.toMillis()+TTL_MS};
}
export async function receiveSubmission(s,{db}){
  if(!s.linkPreanalise||s.preanaliseRecebida===s.linkPreanalise||s.aceite)return s;
  const ref=db.collection('preanalisesCDC').doc(s.linkPreanalise),link=(await ref.get({source:'server'})).data();
  if(!link||link.estado!=='enviado')return s;
  const r=link.resposta;
  if(!r||await digest(s.linkPreanalise+digits(r.cpf))!==link.cpfHash||digits(r.cpf)!==digits(s.dadosCliente?.cpf))throw Error('CPF do envio não corresponde à ficha.');
  validateQuestionnaire(r);
  const cadastro=r.cadastro?validateCustomerData(r.cadastro):null;
  if(cadastro&&digits(cadastro.cpf)!==digits(r.cpf))throw Error('CPF do cadastro não corresponde à ficha.');
  if(!Array.isArray(r.arquivos)||r.arquivos.length>20||r.arquivos.some(k=>!/^(rgFrente|cpfFrente|comprovanteResidencia|comprovanteRenda)(__[2-5])?$/.test(k)))throw Error('Lista de anexos inválida.');
  for(const key of r.arquivos){
    const file=await readDocument(ref.collection('documentos').doc(key));
    if(!file||typeof file.dataUrl!=='string'||file.dataUrl.length>MAX_DATA_URL)throw Error('Anexo ausente ou inválido.');
    const target=db.collection('simulacoes').doc(s.id).collection('documentos').doc(key);
    // Idempotent copies: never replace an existing administrative document.
    await db.runTransaction(async tx=>{const old=await tx.get(target);if(old.exists&&old.data().origemPreanalise!==s.linkPreanalise)throw Error('Há um documento interno no mesmo espaço. Confira a ficha.');if(!old.exists)setDocument(tx,target,{nome:clean(file.nome),tipo:file.tipo,dataUrl:file.dataUrl,categoria:key.split('__')[0],origemPreanalise:s.linkPreanalise});});
  }
  const simRef=db.collection('simulacoes').doc(s.id);
  await db.runTransaction(async tx=>{
    const snap=await tx.get(simRef),now=snap.data();if(now.preanaliseRecebida===s.linkPreanalise)return;
    if(now.linkPreanalise!==s.linkPreanalise||now.aceite||now.analiseCdc?.decisao)throw Error('A ficha mudou durante o recebimento. Confira antes de continuar.');
    const questionario={renda:r.renda,despesas:r.despesas,outrasParcelas:r.outrasParcelas,restricao:r.restricao,cpfNaIdentidade:!!r.cpfNaIdentidade,documentosConferidos:false,residenciaTitular:clean(r.residenciaTitular,20),residenciaJustificativa:clean(r.residenciaJustificativa,600)};
    tx.update(simRef,{preanaliseRecebida:s.linkPreanalise,status:'preanalise_recebida',cliente:cadastro?.nome||now.cliente,dadosCliente:{...(now.dadosCliente||{}),...(cadastro||{telefone:digits(r.telefone).slice(0,13),email:clean(r.email),endereco:clean(r.endereco,300),profissao:clean(r.profissao),renda:String(r.renda)})},documentosEnviados:[...new Set([...(now.documentosEnviados||[]),...r.arquivos])],analiseCdc:{questionario,observacoes:'Ficha e documentos enviados pelo cliente. Aguardando leitura dos anexos, consulta ao histórico interno e confirmação do administrador.',atualizadoEm:Date.now()}});
  });
  return (await simRef.get()).data();
}
export async function mountCustomer(root,token,{db,fb,logo}){
  const closed=()=>{root.innerHTML='<section class="card"><h2>Link encerrado</h2><p>Este link expirou, já foi utilizado ou foi cancelado. Peça um novo link à Crediti.</p></section>';};
  if(!/^[a-f0-9]{64}$/.test(token)){closed();return;}
  root.innerHTML='<section class="card"><p>Verificando seu link…</p></section>';
  const ref=db.collection('preanalisesCDC').doc(token);let record;
  try{record=(await ref.get({source:'server'})).data();}catch{closed();return;}
  if(!record||record.estado!=='aberto'){closed();return;}
  const expires=record.criadoEm.toMillis()+TTL_MS,s=record.proposta;
  if(Date.now()>=expires){closed();return;}
  root.innerHTML=`<header class="top"><img src="${esc(logo)}" alt="Crediti"><div><div class="brand-name">Olá, ${esc(s.cliente)}!</div><div class="brand-sub">Sua pré-análise de crédito pessoal</div></div></header><section class="card"><p data-clock role="status"></p><h2>Sua simulação</h2>${[['Valor do crédito',money(s.valor)],['Parcelas',s.prazo+'x de '+money(s.parcela)],['Taxa mensal',Number(s.taxa).toLocaleString('pt-BR')+'%'],['Primeiro vencimento',String(s.dataPrimeira).split('-').reverse().join('/')],['Último vencimento',String(s.dataUltima).split('-').reverse().join('/')],['Total a pagar',money(Math.round(s.parcela*s.prazo*100)/100)]].map(([k,v])=>`<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}<p class="hint">Simulação sujeita à conferência e aprovação. Este formulário não é um contrato.</p></section><section class="card"><h2>Checklist dos documentos</h2><ul>${GROUPS.map(([,label])=>`<li>${esc(label)}</li>`).join('')}</ul><p class="hint">${DOCUMENT_HINT} Use arquivos completos e legíveis.</p><p class="result-box"><strong>Limite da parcela</strong><br>${WARNING}</p></section><section class="card"><h2>Complete sua ficha</h2><form data-form>${customerFields({cliente:s.cliente},{customer:true})}<label for="residenciaTitular">O comprovante de endereço está no seu nome ou no nome de terceiro?</label><select id="residenciaTitular" name="residenciaTitular" required><option value="">Selecione</option><option value="proprio">No meu nome</option><option value="terceiro">No nome de terceiro</option></select><div data-residencia-box hidden><label for="residenciaJustificativa">Justifique aqui</label><textarea id="residenciaJustificativa" name="residenciaJustificativa" maxlength="600" placeholder="Explique quem é o titular do comprovante e sua relação com o endereço informado."></textarea></div>${[['despesas','Soma dos gastos com mercado, energia, água, internet, remédios, aluguéis (R$)'],['outrasParcelas','Soma dos empréstimos e financiamentos em andamento (R$)']].map(([k,l])=>`<label>${l}</label><input name="${k}" type="text" inputmode="decimal" placeholder="0,00" required maxlength="20">`).join('')}<p class="hint" data-income></p><label>Tem restrições no nome?</label><select name="restricao" required><option value="">Selecione</option><option value="nao">Não</option><option value="sim">Sim</option></select><p class="hint">Resposta declarada por você. Não é uma consulta ao Serasa ou SPC.</p><p class="hint">O CPF será conferido automaticamente nos documentos. O anexo separado é opcional se o CPF estiver na identidade.</p><h2>Anexe seus documentos</h2>${GROUPS.map(([k,l])=>`<label>${esc(l)}</label><input type="file" data-files="${k}" multiple accept="${DOCUMENT_ACCEPT}" style="width:100%;max-width:100%;font-size:14px"><p data-file-label="${k}" class="hint"></p>`).join('')}<label style="display:flex;gap:10px"><input name="consentimento" type="checkbox" required style="width:22px;flex:0 0 22px"><span>Confirmo que os dados são meus e autorizo seu envio à Crediti para esta solicitação de crédito. Não envie documentos de saúde ou informações sem relação com o pedido.</span></label><button class="btn btn-gold" type="submit">Enviar para pré-análise</button><p data-message role="status"></p></form></section>`;
  const form=root.querySelector('[data-form]'),msg=root.querySelector('[data-message]');let busy=false,done=false;
  const aliases={cpf:'cpf',telefone:'tel',email:'email',profissao:'prof',renda:'renda'};
  const fields=name=>aliases[name]?form.querySelector('#dc-'+aliases[name]):form.querySelector('[name="'+name+'"]');
  // Shared fields are the same ones the administrator can review and correct.
  for(const input of form.querySelectorAll('[data-customer-fields] input,[data-customer-fields] select'))input.required=input.id!=='dc-complemento';
  form.querySelector('#dc-cpf').maxLength=14;
  form.querySelector('#dc-cpf').placeholder='000.000.000-00';
  form.querySelector('#dc-cep').addEventListener('input',e=>{e.target.value=digits(e.target.value).slice(0,8).replace(/^(\d{5})(\d)/,'$1-$2');});
  form.querySelector('#dc-uf').maxLength=2;
  form.querySelector('#dc-uf').addEventListener('input',e=>{e.target.value=e.target.value.toUpperCase();});
  fields('residenciaTitular').onchange=()=>{const third=fields('residenciaTitular').value==='terceiro';root.querySelector('[data-residencia-box]').hidden=!third;fields('residenciaJustificativa').required=third;};
  bindNumberMask(fields('cpf'),formatCpf);
  bindNumberMask(fields('telefone'),formatPhone);
  const clock=root.querySelector('[data-clock]');
  const tick=()=>{if(!clock.isConnected||done)return;const left=Math.max(0,Math.ceil((expires-Date.now())/1000));clock.textContent='Tempo restante: '+String(Math.floor(left/3600)).padStart(2,'0')+':'+String(Math.floor(left%3600/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');if(!left){done=true;closed();return;}setTimeout(tick,1000);};tick();
  const income=()=>{const r=amount(fields('renda').value),d=amount(fields('outrasParcelas').value),g=amount(fields('despesas').value),sobra=r-g-d;root.querySelector('[data-income]').textContent=r>0&&Number.isFinite(d)&&Number.isFinite(g)?'Após gastos e parcelas atuais, sobram '+money(sobra)+'. Limite para a nova parcela: '+money(Math.max(0,Math.min(Math.floor(sobra*100*0.15)/100,sobra-600)))+'. Após a parcela solicitada, restariam '+money(sobra-s.parcela)+'. É necessário manter R$ 600,00 por mês. Empréstimo mínimo: R$ 300,00.':'';};
  for(const k of ['renda','despesas','outrasParcelas']){fields(k).oninput=income;fields(k).onblur=()=>{const n=amount(fields(k).value);if(Number.isFinite(n))fields(k).value=n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});income();};}
  const selected=new Map(GROUPS.map(([key])=>[key,[]]));
  for(const [key] of GROUPS){
    const input=root.querySelector('[data-files="'+key+'"]'),list=root.querySelector('[data-file-label="'+key+'"]');
    const render=()=>{
      list.replaceChildren();
      for(const [index,file] of selected.get(key).entries()){
        const row=document.createElement('div'),name=document.createElement('span'),remove=document.createElement('button');
        row.style.cssText='display:flex;align-items:center;gap:12px;margin:8px 0';
        name.textContent=file.name;name.style.cssText='flex:1;overflow-wrap:anywhere';
        remove.type='button';remove.className='btn btn-outline';remove.textContent='Apagar arquivo';remove.style.cssText='width:auto;padding:8px 12px';
        remove.onclick=()=>{if(busy||done)return;selected.get(key).splice(index,1);render();};
        row.append(name,remove);list.append(row);
      }
    };
    input.onchange=()=>{
      if(busy||done){input.value='';return;}
      const files=[...selected.get(key),...Array.from(input.files||[])];
      input.value='';
      if(files.length>5){msg.textContent='Máximo de 5 arquivos por categoria. Apague um arquivo antes de adicionar outro.';return;}
      selected.set(key,files);msg.textContent='';render();
    };
  }
  form.onsubmit=async e=>{e.preventDefault();if(busy||done)return;busy=true;const submit=form.querySelector('button[type="submit"]');submit.disabled=true;msg.textContent='Conferindo e enviando seus documentos…';
    try{
      if(Date.now()>=expires)throw Error('O link expirou. Peça um novo link à Crediti.');
      const cpf=digits(fields('cpf').value);if(!validCpf(cpf)||await digest(token+cpf)!==record.cpfHash)throw Error('O CPF não corresponde ao cliente desta simulação. Confira os números.');
      const cadastro=validateCustomerData(collectCustomerData({},id=>form.querySelector('#'+id)?.value));
      const q={cpf,telefone:digits(cadastro.telefone),email:cadastro.email,endereco:clean(cadastro.endereco,300),profissao:cadastro.profissao,cadastro,residenciaTitular:fields('residenciaTitular').value,residenciaJustificativa:fields('residenciaTitular').value==='terceiro'?clean(fields('residenciaJustificativa').value,600):'',renda:amount(cadastro.renda),despesas:amount(fields('despesas').value),outrasParcelas:amount(fields('outrasParcelas').value),restricao:fields('restricao').value,cpfNaIdentidade:false,consentimento:fields('consentimento').checked,arquivos:[]};
      validateResidence(q);validateQuestionnaire(q);if(q.telefone.length<10||q.telefone.length>13||!q.consentimento)throw Error('Complete os dados obrigatórios e confirme o envio.');
      const uploads=[];
      for(const [key,label] of GROUPS){const files=selected.get(key);if(!files.length&&key!=='cpfFrente')throw Error('Anexe: '+label);if(files.length>5)throw Error('O máximo é 5 arquivos por categoria.');for(let i=0;i<files.length;i++){const file=await prepareDocument(files[i]);const slot=key+(i?'__'+(i+1):'');q.arquivos.push(slot);uploads.push([slot,{...file,nome:clean(file.nome)}]);}}
      // Existing intake rules require a CPF evidence slot. Reuse the identity evidence,
      // never a client assertion; the reader must find and compare the actual CPF.
      // Identical hashes are read once by the administrator's document reader.
      if(!q.arquivos.includes('cpfFrente')){
        uploads.filter(([slot])=>slot==='rgFrente'||slot.startsWith('rgFrente__')).forEach(([slot,file],i)=>{
          const cpfSlot='cpfFrente'+(i?'__'+(i+1):'');q.arquivos.push(cpfSlot);uploads.push([cpfSlot,{...file}]);
        });
      }
      // Each upload is bounded. Final state transition is atomic and closes access.
      for(const [slot,file] of uploads){if(Date.now()>=expires)throw Error('O link expirou durante o envio. Peça um novo link.');await saveDocument(db,ref.collection('documentos').doc(slot),file);}
      const currentIntake=await ref.get({source:'server'});
      const currentCode=currentIntake.exists?currentIntake.data().codigoConsulta:record.codigoConsulta;
      await ref.update({estado:'enviado',resposta:q,enviadoEm:fb.firestore.FieldValue.serverTimestamp()});done=true;
      showReceipt(root,currentCode);
    }catch(error){msg.textContent=error.code==='permission-denied'?'Link expirado ou já utilizado. Peça um novo link à Crediti.':error.message;}finally{busy=false;submit.disabled=false;}
  };
}





