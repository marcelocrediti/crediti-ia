// Approved artwork is embedded unchanged; PDF clipping removes only outer margins.
let logoPromise;
export function loadPdfLogo(){
  if(!logoPromise) logoPromise=fetch(new URL('./assets/crediti-logo-oficial-20261220.png',import.meta.url))
    .then(response=>{if(!response.ok) throw new Error('Não foi possível carregar a logo. Tente novamente.');return response.blob();})
    .then(blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Não foi possível carregar a logo.'));reader.readAsDataURL(blob);}))
    .catch(error=>{logoPromise=null;throw error;});
  return logoPromise;
}
export function drawPdfLogo(doc,logo,x,y,width=112){
  const scale=width/920,height=310*scale;
  doc.saveGraphicsState();
  doc.rect(x,y,width,height,null);doc.clip();doc.discardPath();
  doc.addImage(logo,'PNG',x-170*scale,y-460*scale,1254*scale,1254*scale,'crediti-oficial-20261220','FAST');
  doc.restoreGraphicsState();
}
