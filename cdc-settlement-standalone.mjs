import {dateMs,mountSettlement} from './cdc-settlement.mjs?v=20261210-receipt-2';
export function monthlyDates(first,count){
  dateMs(first);
  if(!Number.isInteger(count)||count<1||count>600)throw Error('Informe de 1 a 600 parcelas.');
  const [y,m,d]=first.split('-').map(Number);
  return Array.from({length:count},(_,k)=>new Date(Date.UTC(y,m-1+k,Math.min(d,new Date(Date.UTC(y,m+k,0)).getUTCDate()))).toISOString().slice(0,10));
}
export function estimateRate(principal,installment,count){
  const periods=Array.from({length:Number.isInteger(count)&&count>0&&count<=600?count:0},(_,k)=>k+1);
  if(!Number.isFinite(principal)||principal<=0||!Number.isFinite(installment)||installment<=0||!periods.length)throw Error('Confira o valor recebido, o valor da parcela e a quantidade original de parcelas.');
  if(principal>installment*periods.length+.005)throw Error('O valor recebido supera a soma das parcelas. Confira os valores.');
  const pv=r=>periods.reduce((sum,month)=>sum+installment/(1+r)**month,0);
  if(Math.abs(pv(0)-principal)<.005)return 0;
  let low=0,high=1;
  while(pv(high)>principal&&high<1e6)high*=2;
  if(pv(high)>principal)throw Error('Não foi possível estimar a taxa. Confira o contrato.');
  for(let i=0;i<120;i++){const mid=(low+high)/2;if(pv(mid)>principal)low=mid;else high=mid;}
  return (low+high)*50;
}
const readNumber=value=>{const text=String(value).trim();if(!text)return NaN;return Number(text.includes(',')?text.replace(/\./g,'').replace(',','.'):text);};
export function mountStandalone(root){
  root.innerHTML=`<h2>Calculadora de contratos antigos</h2><p class="hint">Calcule antecipações sem cadastrar o contrato. Os dados ficam somente nesta tela.</p>
    <div class="row2"><div><label for="old-count">Quantidade original de parcelas</label><input id="old-count" type="number" min="1" max="600" placeholder="Ex.: 15"></div><div><label for="old-installment">Valor de cada parcela (R$)</label><input id="old-installment" inputmode="decimal" placeholder="Ex.: 289,02"></div></div>
    <label for="old-first">Vencimento da primeira parcela do contrato</label><input id="old-first" type="date">
    <label for="old-paid">Quantas parcelas iniciais já foram pagas?</label><input id="old-paid" type="number" min="0" value="0"><p class="hint">Ex.: se as primeiras 10 foram pagas, informe 10. Na próxima etapa você pode ajustar as parcelas pagas individualmente.</p>
    <label for="old-mode">Taxa de juros</label><select id="old-mode"><option value="known">Sei a taxa mensal do contrato</option><option value="estimate">Quero estimar a taxa pelos valores e quantidade de parcelas</option></select>
    <div data-known><label for="old-rate">Taxa mensal (%)</label><input id="old-rate" inputmode="decimal" placeholder="Ex.: 5,00"></div>
    <div data-estimate hidden><label for="old-principal">Valor recebido pelo cliente (R$)</label><input id="old-principal" inputmode="decimal" placeholder="Ex.: 3.000,00"><p class="hint">Estimativa com parcelas mensais iguais e primeira parcela após um mês, sem considerar carência. Não exige a data em que o dinheiro foi recebido. Tarifas, seguros ou outros descontos podem fazer essa taxa diferir dos juros do contrato. Confira a taxa contratual antes de cobrar.</p></div>
    <p class="hint">Calendário mensal, no mesmo dia, ajustado ao último dia nos meses mais curtos. Confira com o contrato. Para renegociação, parcelas de valores diferentes ou pagamentos parciais, este modelo não se aplica.</p>
    <button type="button" class="btn btn-primary" data-open>Preparar cálculo de antecipação</button><p data-message role="status"></p><div data-calculator></div>`;
  const get=id=>root.querySelector('#old-'+id),message=root.querySelector('[data-message]'),box=root.querySelector('[data-calculator]');
  const invalidate=()=>{box.innerHTML='';message.textContent='';};
  for(const el of root.querySelectorAll('input,select'))el.addEventListener('input',invalidate);
  get('mode').onchange=()=>{const estimate=get('mode').value==='estimate';root.querySelector('[data-known]').hidden=estimate;root.querySelector('[data-estimate]').hidden=!estimate;invalidate();};
  root.querySelector('[data-open]').onclick=()=>{
    invalidate();
    try{
      const count=Number(get('count').value),installment=readNumber(get('installment').value),paid=Number(get('paid').value),dates=monthlyDates(get('first').value,count);
      if(!Number.isFinite(installment)||installment<=0)throw Error('Informe o valor da parcela.');
      if(!Number.isInteger(paid)||paid<0||paid>=count)throw Error('Informe as parcelas iniciais já pagas. É preciso ter ao menos uma em aberto.');
      const estimate=get('mode').value==='estimate';
      const rate=estimate?estimateRate(readNumber(get('principal').value),installment,count):readNumber(get('rate').value);
      if(!Number.isFinite(rate)||rate<0)throw Error('Informe a taxa mensal, inclusive zero se o contrato não tiver juros.');
      mountSettlement(box,{prazo:count,parcela:installment,taxa:rate,dataPrimeira:dates[0],dataUltima:dates.at(-1),datasVencimento:dates});
      for(let k=1;k<=paid;k++){const p=box.querySelector(`[data-paid="${k}"]`);p.checked=true;p.onchange();}
      box.querySelector('[data-pick="all"]').click();
      message.textContent=(estimate?'Taxa estimada (parcelas mensais, sem carência): ':'Taxa informada: ')+rate.toLocaleString('pt-BR',{maximumFractionDigits:6})+'% ao mês. Confira abaixo as parcelas restantes e escolha a data do pagamento.';
      box.scrollIntoView({behavior:'smooth',block:'start'});
    }catch(e){message.textContent=e.message;}
  };
}
