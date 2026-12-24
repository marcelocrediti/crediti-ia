// Approved transparent artwork with a compact yellow background.
let logoPromise;
export function loadPdfLogo(){
  if(!logoPromise) logoPromise=fetch(new URL('./assets/crediti-logo-branca-20261224.png',import.meta.url))
    .then(response=>{if(!response.ok) throw new Error('Não foi possível carregar a logo. Tente novamente.');return response.blob();})
    .then(blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Não foi possível carregar a logo.'));reader.readAsDataURL(blob);}))
    .catch(error=>{logoPromise=null;throw error;});
  return logoPromise;
}
export function drawPdfLogo(doc,logo,x,y,width=78){
  doc.saveGraphicsState();
  doc.setFillColor(253,202,1);
  doc.roundedRect(x-5,y-5,width+10,width*332/1343+10,3,3,'F');
  doc.restoreGraphicsState();
  doc.addImage(logo,'PNG',x,y,width,width*332/1343,'crediti-branca-20261224','FAST');
}
