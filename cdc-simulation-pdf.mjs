import {drawPdfLogo} from './cdc-pdf-brand.mjs?v=20261224-compacta';
// Presentation only: all amounts and dates come from the existing simulation.
export function drawSimulationPdf(doc,s,{empresa,logo,brl,fmtDate}){
  const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight();
  const M=36,C=W-2*M;
  const green=[7,63,54],mid=[8,117,73],gold=[253,202,1],ink=[21,57,76],muted=[89,113,118],pale=[236,245,241],white=[255,255,255];
  const text=(value,x,y,size=10,color=ink,bold=false)=>{
    doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);doc.text(String(value??''),x,y);
  };
  const box=(x,y,w,h,color,r=12)=>{doc.setFillColor(...color);doc.roundedRect(x,y,w,h,r,r,'F');};
  const fit=(value,width,size)=>{doc.setFont('helvetica','bold');doc.setFontSize(size);while(doc.getTextWidth(String(value))>width&&size>12){size-=0.5;doc.setFontSize(size);}return size;};
  // Financial illustration: a wallet, bank card and coins drawn as crisp vectors.
  const wallet=(x,y)=>{
    doc.setDrawColor(59,132,104);doc.setLineWidth(1);
    doc.circle(x+66,y+59,69,'S');doc.circle(x+66,y+59,58,'S');
    doc.setFillColor(122,177,148);doc.roundedRect(x+20,y+6,76,48,6,6,'F');
    doc.setFillColor(...gold);doc.roundedRect(x+39,y+19,73,44,6,6,'F');
    doc.setDrawColor(...green);doc.line(x+49,y+32,x+75,y+32);doc.line(x+49,y+39,x+65,y+39);
    box(x+7,y+48,115,67,[232,244,232],10);
    doc.setDrawColor(172,204,182);doc.line(x+18,y+61,x+106,y+61);
    box(x+90,y+68,39,28,[109,164,128],5);
    doc.setFillColor(...white);doc.circle(x+103,y+82,3,'F');
    doc.setFillColor(...gold);doc.circle(x+22,y+111,21,'F');
    doc.setDrawColor(192,145,0);doc.circle(x+22,y+111,16,'S');
    text('$',x+15,y+119,23,green,true);
    doc.setFillColor(255,225,110);doc.circle(x+60,y+124,15,'F');
    text('$',x+55,y+130,16,green,true);
    doc.setDrawColor(...gold);doc.setLineWidth(2);doc.line(x+128,y+21,x+140,y+21);doc.line(x+134,y+15,x+134,y+27);
  };
  const calendar=(x,y)=>{
    doc.setDrawColor(...mid);doc.setLineWidth(1.3);doc.roundedRect(x,y,21,19,3,3,'S');doc.line(x,y+6,x+21,y+6);doc.line(x+5,y-3,x+5,y+3);doc.line(x+16,y-3,x+16,y+3);
    doc.setFillColor(...mid);doc.rect(x+5,y+10,3,3,'F');doc.rect(x+12,y+10,3,3,'F');
  };
  const payment=(x,y)=>{
    doc.setDrawColor(...mid);doc.setLineWidth(1.3);doc.roundedRect(x,y,24,17,3,3,'S');doc.line(x,y+5,x+24,y+5);doc.line(x+5,y+12,x+11,y+12);
  };
  doc.setFillColor(250,252,250);doc.rect(0,0,W,H,'F');
  box(M,24,C,70,green,12);
  drawPdfLogo(doc,logo,M+12,48,76);
  text(empresa.nome,M+104,47,14,white,true);
  doc.setFont('helvetica','normal');doc.setFontSize(8);
  const address=doc.splitTextToSize(empresa.endereco+' - CEP '+empresa.cep,C-116);
  doc.setTextColor(215,234,229);doc.text(address,M+104,62);
  text('Telefone: '+empresa.telefone,M+104,62+address.length*10,8,[215,234,229]);
  box(M,106,C,186,green,16);
  box(M+22,125,99,20,gold,6);text('CDC PESSOAL',M+32,139,9,green,true);
  text('Sua simulação',M+22,174,25,white,true);
  text('de crédito',M+22,203,25,white,true);
  text('VALOR DO CRÉDITO SIMULADO',M+22,232,8.5,[182,215,198],true);
  const amount=brl(s.valor);text(amount,M+22,270,fit(amount,C-200,32),white,true);
  wallet(W-M-171,135);
  let y=312;
  text('PREPARADA PARA',M,y,8,muted,true);
  doc.setFont('helvetica','bold');doc.setFontSize(16);
  const client=doc.splitTextToSize(String(s.cliente||'Cliente'),C);
  doc.setTextColor(...ink);doc.text(client,M,y+22);y+=25+client.length*19;
  const footer=()=>{
    const count=doc.internal.getNumberOfPages();
    for(let i=1;i<=count;i++){doc.setPage(i);doc.setDrawColor(206,224,215);doc.setLineWidth(0.6);doc.line(M,H-48,W-M,H-48);text('Crediti | Crédito com responsabilidade.',M,H-31,8,green,true);text('SIMULAÇÃO INFORMATIVA',M,H-18,7,muted);text(i+' / '+count,W-M-25,H-25,8,muted);}
  };
  const room=h=>{if(y+h>H-64){doc.addPage();doc.setFillColor(250,252,250);doc.rect(0,0,W,H,'F');text('Sua simulação de crédito',M,38,15,green,true);y=62;}};
  room(86);
  const cardW=(C-14)/2;
  box(M,y,cardW,76,pale);box(M+cardW+14,y,cardW,76,pale);
  payment(M+16,y+16);calendar(M+cardW+30,y+16);
  text('VALOR DA PARCELA',M+50,y+26,8,muted,true);
  text(brl(s.parcela),M+16,y+60,fit(brl(s.parcela),cardW-32,23),green,true);
  text('PRAZO DE PAGAMENTO',M+cardW+65,y+26,8,muted,true);
  text(String(s.prazo)+' '+(Number(s.prazo)===1?'parcela mensal':'parcelas mensais'),M+cardW+30,y+60,17,green,true);
  y+=99;room(42);text('Condições da simulação',M,y,13,green,true);y+=18;
  const percentage=n=>Number(n||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% a.m.';
  const rows=[['Primeiro vencimento',fmtDate(s.dataPrimeira)],['Último vencimento',fmtDate(s.dataUltima)],...(s.emissaoSimulacao?[['Data de emissão da simulação',fmtDate(s.emissaoSimulacao.data)],['Dias até a primeira parcela',String(s.emissaoSimulacao.dias)]]:s.dataBaseCalculo?[['Data-base da liberação',fmtDate(s.dataBaseCalculo)],['Dias até a primeira parcela',String(s.diasAtePrimeira)]]:[]),['Taxa de juros',percentage(s.taxa)],['Custo Efetivo Total (CET)',percentage(s.cet)]];
  rows.forEach(([label,value],i)=>{room(25);if(i%2===0)box(M,y-11,C,25,white,3);text(label,M+10,y+5,9.5,muted);text(value,M+C*0.61,y+5,10,ink,true);y+=25;});
  y+=8;room(52);box(M,y,C,48,green,9);text('TOTAL A PAGAR (ESTIMADO)',M+15,y+28,9,white,true);
  const total=brl(s.parcela*s.prazo),size=fit(total,C*0.45-20,20);doc.setFontSize(size);const totalW=doc.getTextWidth(total);text(total,W-M-15-totalW,y+31,size,gold,true);y+=64;
  const notice='Esta é apenas uma simulação informativa e ainda não representa uma contratação. As condições estão sujeitas à análise de crédito do banco/instituição financeira parceira e podem ser alteradas após a avaliação cadastral.';
  doc.setFont('helvetica','normal');doc.setFontSize(8.5);const lines=doc.splitTextToSize(notice,C-30),nh=30+lines.length*10;
  room(nh);box(M,y,C,nh,pale,8);doc.setFillColor(...gold);doc.rect(M,y+10,3,nh-20,'F');text('IMPORTANTE',M+15,y+18,8,green,true);doc.setFont('helvetica','normal');doc.setFontSize(8.5);doc.setTextColor(...muted);doc.text(lines,M+15,y+33);
  footer();return doc;
}


