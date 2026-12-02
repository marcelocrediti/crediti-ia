// Presentation correction only. Never changes financial terms or calculation history.
export function corrigirEmissao(sim,data){
  if(sim.aceite) throw new Error('Contrato já assinado. A emissão não pode ser alterada por esta opção.');
  const parse=value=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')) throw new Error('Informe uma data válida.');
    const ms=Date.parse(value+'T00:00:00Z');
    if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value) throw new Error('Informe uma data válida.');
    return ms;
  };
  const dias=(parse(sim.dataPrimeira)-parse(data))/86400000;
  if(dias<0) throw new Error('A emissão não pode ser posterior à primeira parcela.');
  return {data,dias};
}
