const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(c/100);
const fmt=d=>d.split('-').reverse().join('/');
export function buildDischarge(q,fields,{today,id,issuedAt}){
  const text=k=>String(fields[k]||'').trim();
  for(const [key,label] of [['creditor','credor'],['debtor','nome do cliente'],['reference','identificação do contrato'],['representative','responsável pela quitação'],['place','local do pagamento'],['method','forma de pagamento']])if(!text(key))throw Error('Informe '+label+'.');
  const cpf=text('cpf').replace(/\D/g,'');if(cpf.length!==11)throw Error('Informe o CPF completo do cliente.');
  if(!q.rows.length||!Number.isSafeInteger(q.total)||q.total<0)throw Error('Refaça o cálculo antes de emitir.');
  if(q.date>today)throw Error('A data do pagamento está no futuro. Corrija a data e refaça o cálculo.');
  const total=fields.kind==='total';
  if(total&&(!q.allRemaining||fields.noBalance!==true))throw Error('Para quitação total, selecione todas as parcelas restantes e confirme que não há saldo nem encargos pendentes.');
  if(fields.received!==true)throw Error('Confirme o recebimento e a liquidação integral das parcelas indicadas.');
  if(!Number.isSafeInteger(fields.amount)||fields.amount<=0)throw Error('Informe o valor efetivamente recebido.');
  if((q.overdue||fields.amount!==q.total)&&!text('adjustment'))throw Error('Explique os encargos ou o acordo que compõem o valor recebido.');
  return {id,issuedAt,kind:total?'total':'parcelas',creditor:text('creditor'),creditorDoc:text('creditorDoc'),debtor:text('debtor'),cpf,reference:text('reference'),representative:text('representative'),place:text('place'),method:text('method'),paymentReference:text('paymentReference'),date:q.date,amount:fields.amount,adjustment:text('adjustment'),original:q.original,discount:q.discount,calculated:q.total,rows:q.rows.map(p=>({number:p.number,due:p.due,original:p.cents,discount:p.discount,calculated:p.present})),remainingCount:q.remainingCount};
}
export function dischargeDeclaration(r){
  return r.kind==='total'
    ? 'O credor declara ter recebido o valor abaixo e, após conferir os pagamentos anteriores e os encargos aplicáveis, dá quitação integral e exclusiva do contrato identificado neste termo, sem saldo remanescente relativo a esse contrato.'
    : 'O credor declara ter recebido o valor abaixo para liquidação integral exclusivamente das parcelas discriminadas neste termo. Esta quitação não abrange quaisquer outras parcelas, anteriores ou posteriores, nem outros débitos do contrato. A quitação de uma parcela posterior não declara pagas as anteriores que não estejam expressamente relacionadas.';
}
export function dischargeCongratulations(r){
  if(r.kind==='total')return 'Parabéns pela quitação do seu contrato! A Crediti agradece sua confiança.';
  return r.rows.length===1?'Parabéns pela quitação da sua parcela! Cada pagamento é mais um passo para concluir seu contrato.':'Parabéns pela quitação das suas parcelas! Cada pagamento é mais um passo para concluir seu contrato.';
}
export function dischargePdf(r,jsPDF,artwork=null){
  const doc=new jsPDF({unit:'pt',format:'a4'}),width=doc.internal.pageSize.getWidth();let y=42;
  function heading(){doc.setFillColor(8,62,52);doc.rect(0,0,width,90,'F');doc.setTextColor(255,255,255);doc.setFont('helvetica','bold');doc.setFontSize(20);doc.text('TERMO DE QUITAÇÃO',40,37);doc.setFontSize(11);doc.text(r.kind==='total'?'QUITAÇÃO TOTAL DO CONTRATO':'QUITAÇÃO DE PARCELAS',40,59);doc.setFillColor(253,202,1);doc.rect(0,87,width,3,'F');y=116;doc.setTextColor(25,40,45);}
  function line(value,bold=false){doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(10);const lines=doc.splitTextToSize(String(value),width-80);for(const l of lines){if(y>755){doc.addPage();heading();}doc.text(l,40,y);y+=15;}y+=5;}
  heading();line('Termo: '+r.id);line('Contrato: '+r.reference,true);line('Credor: '+r.creditor+(r.creditorDoc?' | CPF/CNPJ: '+r.creditorDoc:''));line('Cliente: '+r.debtor);line('CPF: '+r.cpf);line('Data do pagamento: '+fmt(r.date)+' | Local: '+r.place);line('Forma de pagamento: '+r.method);if(r.paymentReference)line('Referência do pagamento: '+r.paymentReference);
  line(dischargeDeclaration(r));line('VALOR EFETIVAMENTE RECEBIDO: '+brl(r.amount),true);
  line('PARCELAS LIQUIDADAS',true);
  for(const p of r.rows)line('Parcela '+p.number+' | Vencimento '+fmt(p.due)+' | Original '+brl(p.original)+' | Desconto calculado '+brl(p.discount)+' | Valor calculado '+brl(p.calculated));
  line('Soma original: '+brl(r.original)+' | Desconto calculado: '+brl(r.discount)+' | Subtotal calculado: '+brl(r.calculated));
  if(r.adjustment)line('Encargos, ajuste ou acordo confirmado pelo credor: '+r.adjustment);
  if(r.amount!==r.calculated)line('Diferença entre o recebido e o subtotal calculado: '+brl(r.amount-r.calculated));
  if(artwork){
    if(y>590){doc.addPage();heading();}
    doc.setFillColor(237,246,241);doc.roundedRect(40,y,width-80,108,10,10,'F');
    doc.addImage(artwork,'PNG',48,y+10,126,84,undefined,'FAST');
    doc.setTextColor(8,62,52);doc.setFont('helvetica','bold');doc.setFontSize(13);
    const congratulations=doc.splitTextToSize(dischargeCongratulations(r),width-240);
    doc.text(congratulations,190,y+29);y+=127;doc.setTextColor(25,40,45);
  }else line(dischargeCongratulations(r),true);
  line('A declaração de recebimento é de responsabilidade do credor ou de seu representante.');
  line('Emitido em: '+new Date(r.issuedAt).toLocaleString('pt-BR',{timeZone:'America/Fortaleza'}));
  if(y>690){doc.addPage();heading();}y+=25;doc.setDrawColor(8,62,52);doc.line(40,y,width-40,y);y+=20;line(r.representative,true);line('Assinatura do credor ou representante autorizado');line('Documento preparado para assinatura. A geração do PDF não equivale a assinatura digital.');
  for(let page=1;page<=doc.getNumberOfPages();page++){doc.setPage(page);doc.setFontSize(8);doc.setTextColor(90,100,100);doc.text('Termo '+r.id+' | Página '+page+' de '+doc.getNumberOfPages(),40,815);}
  return doc;
}
export function mountDischarge(root,s,q){
  root.innerHTML=`<details style="margin-top:20px"><summary style="font-weight:800;cursor:pointer">Emitir termo de quitação em PDF</summary><p class="hint">Use depois do recebimento. Para uma parcela, selecione somente ela no cálculo. Para quitação total, selecione todas as restantes.</p>
    <label>Tipo do termo</label><select data-r="kind"><option value="parcelas">Quitação das parcelas selecionadas</option>${q.allRemaining?'<option value="total">Quitação total do contrato</option>':''}</select>
    <label>Credor</label><input data-r="creditor" value="Crediti Soluções Financeiras"><label>CPF/CNPJ do credor (opcional)</label><input data-r="creditorDoc">
    <label>Nome completo do cliente</label><input data-r="debtor" value="${esc(s.cliente||'')}"><label>CPF do cliente</label><input data-r="cpf" value="${esc(s.dadosCliente?.cpf||'')}" inputmode="numeric">
    <label>Número ou identificação do contrato</label><input data-r="reference" value="${esc(s.numeroCCB||s.id||'')}">
    <p>Data do recebimento: <strong>${fmt(q.date)}</strong>. Para corrigir, altere a data do cálculo acima.</p>
    <label>Valor efetivamente recebido (R$)</label><input data-r="amount" inputmode="decimal" value="${(q.total/100).toFixed(2).replace('.',',')}">
    <label>Forma de pagamento</label><select data-r="method"><option value="">Selecione</option><option>Pix</option><option>Transferência bancária</option><option>Boleto</option><option>Dinheiro</option><option>Outro</option></select>
    <label>Referência do pagamento (opcional)</label><input data-r="paymentReference" placeholder="Identificação do comprovante">
    <label>Encargos ou acordo sobre o valor recebido</label><textarea data-r="adjustment" maxlength="1000" placeholder="Obrigatório se houver atraso ou diferença do valor calculado. Informe encargos recebidos ou dispensados e o acordo realizado."></textarea>
    <label>Local do pagamento</label><input data-r="place" value="Itapajé/CE"><label>Nome do responsável pela quitação</label><input data-r="representative">
    <label style="display:flex;gap:10px"><input type="checkbox" style="width:auto" data-r="received">Confirmo que o pagamento foi recebido e liquida integralmente as parcelas indicadas, incluindo os encargos devidos ou expressamente dispensados.</label>
    <label style="display:flex;gap:10px" data-total-confirm hidden><input type="checkbox" style="width:auto" data-r="noBalance">Conferi os pagamentos anteriores e confirmo que não resta saldo nem encargos desse contrato.</label>
    <p class="hint">O PDF terá espaço para assinatura do credor. Baixe e guarde o termo; ele não é arquivado automaticamente no sistema.</p><button type="button" class="btn btn-primary" data-emit>Gerar termo de quitação</button><p data-receipt-message role="status"></p></details>`;
  const get=k=>root.querySelector(`[data-r="${k}"]`),msg=root.querySelector('[data-receipt-message]'),button=root.querySelector('[data-emit]');
  get('kind').onchange=()=>{root.querySelector('[data-total-confirm]').hidden=get('kind').value!=='total';get('noBalance').checked=false;};
  let cached=null;
  for(const el of root.querySelectorAll('input,select,textarea'))el.addEventListener('input',()=>{cached=null;if(el.type!=='checkbox'){get('received').checked=false;get('noBalance').checked=false;}button.textContent='Gerar termo de quitação';msg.textContent='';});
  button.onclick=async()=>{button.disabled=true;try{
    const fields=Object.fromEntries([...root.querySelectorAll('[data-r]')].map(e=>[e.dataset.r,e.type==='checkbox'?e.checked:e.value]));
    const raw=String(fields.amount).trim();fields.amount=Math.round(Number(raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw)*100);
    if(!window.jspdf?.jsPDF)throw Error('O gerador de PDF não carregou. Atualize a página e tente novamente.');
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const receipt=cached||buildDischarge(q,fields,{today,id:'QT-'+crypto.randomUUID(),issuedAt:new Date().toISOString()});
    const response=await fetch(new URL('./quitacao-celebracao.png',import.meta.url));if(!response.ok)throw Error('Não foi possível carregar a ilustração. Tente novamente.');
    const artwork=new Uint8Array(await response.arrayBuffer());
    const doc=dischargePdf(receipt,window.jspdf.jsPDF,artwork);doc.save(receipt.id+'.pdf');cached=receipt;button.textContent='Baixar este termo novamente';msg.textContent='PDF gerado. Confira e providencie a assinatura do credor. Guarde o arquivo com o comprovante.';
  }catch(e){msg.textContent=e.message;}finally{button.disabled=false;}};
}
