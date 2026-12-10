import {mountDischarge} from './cdc-discharge.mjs?v=20261210-art-2';
// Read-only quotes: this module never changes a contract or records a payment.
const DAY=86400000;
const money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=d=>d.split('-').reverse().join('/');
export function dateMs(iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||''))throw Error('Informe uma data válida.');
  const ms=Date.parse(iso+'T00:00:00Z');
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==iso)throw Error('Informe uma data válida.');
  return ms;
}
export function settlementSchedule(s){
  if(!Number.isInteger(s.prazo)||s.prazo<1||s.prazo>600||!Number.isFinite(s.parcela)||s.parcela<=0||!Number.isFinite(s.taxa)||s.taxa<0)throw Error('Confira prazo, parcela e taxa mensal do contrato.');
  dateMs(s.dataPrimeira);
  let dates;
  if(s.datasVencimento!==undefined){
    if(!Array.isArray(s.datasVencimento)||s.datasVencimento.length!==s.prazo)throw Error('O calendário salvo está incompleto. Confira os vencimentos do contrato.');
    dates=[...s.datasVencimento];
  }else{
    // Match the original app calendar for older records; do not rewrite signed dates.
    const [y,m,d]=s.dataPrimeira.split('-').map(Number);
    dates=Array.from({length:s.prazo},(_,k)=>new Date(Date.UTC(y,m-1+k,d)).toISOString().slice(0,10));
  }
  dates.forEach((date,k)=>{dateMs(date);if(k&&date<=dates[k-1])throw Error('Confira a ordem dos vencimentos.');});
  if(dates[0]!==s.dataPrimeira||(s.dataUltima&&dates.at(-1)!==s.dataUltima))throw Error('Os vencimentos não correspondem às datas do contrato. Confira o calendário antes de calcular.');
  return dates.map((due,k)=>({number:k+1,due,cents:Math.round(s.parcela*100)}));
}
export function quoteSettlement(s,{date,selected,paid=[]}){
  const at=dateMs(date),schedule=settlementSchedule(s);
  const valid=new Set(schedule.map(p=>p.number));
  if(!Array.isArray(selected)||!Array.isArray(paid)||[...selected,...paid].some(n=>!valid.has(n)))throw Error('Seleção de parcelas inválida.');
  const paidSet=new Set(paid),chosen=new Set(selected);
  if([...chosen].some(n=>paidSet.has(n)))throw Error('Retire as parcelas já pagas da seleção.');
  if(!chosen.size)throw Error('Selecione pelo menos uma parcela em aberto.');
  const rows=schedule.filter(p=>chosen.has(p.number)).map(p=>{
    const difference=(dateMs(p.due)-at)/DAY,days=Math.max(0,difference);
    const present=Math.round(p.cents/Math.pow(1+s.taxa/100,days/30));
    return {...p,days,overdue:difference<0,present,discount:p.cents-present};
  });
  const sum=key=>rows.reduce((v,p)=>v+p[key],0);
  return {date,rate:s.taxa,rows,original:sum('cents'),discount:sum('discount'),total:sum('present'),overdue:rows.some(p=>p.overdue),allRemaining:chosen.size===schedule.length-paidSet.size,remainingCount:schedule.length-paidSet.size-chosen.size};
}
export function mountSettlement(root,s){
  let schedule;
  try{schedule=settlementSchedule(s);}catch(e){root.textContent=e.message;return;}
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  root.innerHTML=`<h3>Amortização de parcelas e quitação</h3>
    <p class="hint">Simule o pagamento antecipado das parcelas escolhidas ou de todo o saldo restante.</p>
    <label for="settlement-date">Data prevista do pagamento</label><input id="settlement-date" type="date" value="${today}">
    <p>Taxa do contrato: <strong>${esc(s.taxa.toLocaleString('pt-BR'))}% ao mês</strong></p>
    <p class="hint">Marque as parcelas já pagas para excluí-las deste cálculo. Essa marcação vale somente nesta tela; não registra recebimento.</p>
    ${!s.datasVencimento?'<p class="hint">Contrato antigo: confira o calendário abaixo com os boletos antes de calcular.</p>':''}
    <label for="settlement-count">Quantidade para selecionar</label><input id="settlement-count" type="number" min="1" max="${schedule.length}" value="1">
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button type="button" class="btn btn-outline" data-pick="first">Primeiras em aberto</button><button type="button" class="btn btn-outline" data-pick="last">Últimas em aberto</button><button type="button" class="btn btn-gold" data-pick="all">Quitar todas em aberto</button></div>
    <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr><th>Antecipar</th><th>Já paga</th><th>Parcela</th><th>Vencimento</th><th>Valor original</th></tr></thead><tbody>${schedule.map(p=>`<tr style="border-bottom:1px solid var(--line)"><td><input style="width:auto" type="checkbox" data-select="${p.number}" aria-label="Antecipar parcela ${p.number}"></td><td><input style="width:auto" type="checkbox" data-paid="${p.number}" aria-label="Excluir parcela ${p.number} já paga"></td><td>${p.number}</td><td>${fmt(p.due)}</td><td>${money(p.cents)}</td></tr>`).join('')}</tbody></table></div>
    <label style="display:flex;align-items:center;gap:10px;margin:18px 0"><input style="width:auto" type="checkbox" data-confirm>Conferi os vencimentos e excluí as parcelas já pagas. As selecionadas estão integralmente em aberto.</label>
    <button type="button" class="btn btn-primary" data-calculate>Calcular desconto</button><div data-result role="status" aria-live="polite"></div>
    <p class="hint">Desconto pela taxa do contrato e dias de antecipação, com mês de 30 dias. O cálculo não altera a CCB, não emite boleto e não confirma quitação.</p>`;
  const result=root.querySelector('[data-result]'),confirm=root.querySelector('[data-confirm]');
  const invalidate=()=>{result.textContent='';};
  root.querySelector('#settlement-date').oninput=invalidate;
  for(const field of root.querySelectorAll('[data-select],[data-paid]'))field.onchange=()=>{
    if(field.hasAttribute('data-paid')){const select=root.querySelector(`[data-select="${field.dataset.paid}"]`);select.disabled=field.checked;if(field.checked)select.checked=false;}
    confirm.checked=false;invalidate();
  };
  confirm.onchange=invalidate;
  for(const button of root.querySelectorAll('[data-pick]'))button.onclick=()=>{
    const available=[...root.querySelectorAll('[data-select]')].filter(e=>!e.disabled);
    const n=Number(root.querySelector('#settlement-count').value);
    if(button.dataset.pick!=='all'&&(!Number.isInteger(n)||n<1||n>available.length)){result.textContent='Informe uma quantidade entre 1 e '+available.length+' parcelas em aberto.';return;}
    const choice=button.dataset.pick==='all'?available:button.dataset.pick==='last'?available.slice(-n):available.slice(0,n);
    for(const field of root.querySelectorAll('[data-select]'))field.checked=choice.includes(field);
    confirm.checked=false;invalidate();
  };
  root.querySelector('[data-calculate]').onclick=()=>{
    try{
      if(!confirm.checked)throw Error('Confirme os vencimentos e as parcelas já pagas antes de calcular.');
      const checked=attr=>[...root.querySelectorAll(`[data-${attr}]:checked`)].map(e=>Number(e.dataset[attr]));
      const q=quoteSettlement(s,{date:root.querySelector('#settlement-date').value,selected:checked('select'),paid:checked('paid')});
      result.innerHTML=`<div class="result-box" style="margin-top:18px"><h3>${q.allRemaining?'Simulação de quitação total':'Simulação de antecipação'}</h3><p>Pagamento em ${fmt(q.date)}</p>
        <div class="kv"><span>Soma original selecionada</span><b>${money(q.original)}</b></div><div class="kv"><span>Desconto dos juros futuros</span><b>${money(q.discount)}</b></div><div class="kv"><span>${q.overdue?'Subtotal sem encargos de atraso':'Valor calculado para pagamento'}</span><b>${money(q.total)}</b></div>
        ${q.overdue?'<p style="font-weight:700;color:var(--warn)">Há parcelas vencidas. Elas entram pelo valor nominal, sem desconto e sem multa ou juros de atraso. Este subtotal não é o valor final de quitação: confira os encargos previstos no contrato antes de cobrar.</p>':''}
        <p>${q.remainingCount} parcela(s) ficam fora desta antecipação, além das informadas como já pagas.</p>
        <div style="overflow-x:auto"><table style="width:100%;text-align:left"><thead><tr><th>Parcela</th><th>Dias antecipados</th><th>Desconto</th><th>Valor calculado</th></tr></thead><tbody>${q.rows.map(p=>`<tr><td>${p.number}${p.overdue?' (vencida)':''}</td><td>${p.days}</td><td>${money(p.discount)}</td><td>${money(p.present)}</td></tr>`).join('')}</tbody></table></div>
        <p class="hint">Válido para a data indicada e para as parcelas selecionadas. Pagamentos parciais anteriores ou renegociações precisam de conferência do saldo.</p><div data-discharge></div></div>`;
      mountDischarge(result.querySelector('[data-discharge]'),s,q);
    }catch(e){result.textContent=e.message;}
  };
}
