import {collectContractData,missingContractData} from './cdc-contract.mjs?v=20261216-cadastro';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digits=v=>String(v||'').replace(/\D/g,'');
export function customerFields(s,{customer=false}={}){
 const d=s.dadosCliente||{},a=d.enderecoEstruturado||{};
 const input=(id,label,value='',type='text',extra='')=>`<label for="dc-${id}">${label}</label><input id="dc-${id}" type="${type}" value="${esc(value)}" maxlength="160" ${extra}>`;
 return `<div data-customer-fields>
 <h3>Dados pessoais</h3>${input('nome','Nome completo',d.nome||s.cliente)}
 ${input('cpf','CPF',d.cpf,'text',customer&&d.cpf?'readonly':'inputmode="numeric"')}
 ${input('rg','RG, CIN ou CNH: número do documento',d.rg)}
 ${input('nasc','Data de nascimento',d.nascimento,'date')}
 ${input('pai','Nome do pai',d.nomePai)}${input('mae','Nome da mãe',d.nomeMae)}
 <p class="hint">Se a filiação não constar no documento, escreva “Não consta”.</p>
 ${input('prof','Profissão ou ocupação',d.profissao)}${input('renda','Renda mensal (R$)',d.renda,'text','inputmode="decimal"')}
 ${input('escola','Escolaridade',d.escolaridade)}
 <h3>Contatos</h3>${input('tel','Telefone com DDD',d.telefone,'tel')}${input('email','E-mail',d.email,'email')}
 <h3>Endereço</h3>${input('cep','CEP',a.cep,'text','inputmode="numeric"')}<span id="cep-status" class="hint"></span>
 ${input('rua','Rua',a.rua)}${input('numero','Número (ou S/N)',a.numero)}${input('bairro','Bairro',a.bairro)}${input('complemento','Complemento (opcional)',a.complemento)}${input('cidade','Cidade',a.cidade)}${input('uf','UF',a.uf)}
 <h3>Pix para recebimento</h3><label for="dc-pix-tipo">Tipo da chave Pix</label><select id="dc-pix-tipo"><option value="">Selecione</option>${Object.entries({aleatoria:'Chave aleatória',cpf:'CPF',email:'E-mail',telefone:'Telefone'}).map(([k,v])=>`<option value="${k}" ${d.pixTipo===k?'selected':''}>${v}</option>`).join('')}</select>
 ${input('pix','Chave Pix',d.pix)}<p class="hint">Informe uma chave Pix de sua titularidade.</p></div>`;
}
export function collectCustomerData(previous,read){
 const d=collectContractData(previous,read);
 d.nome=String(read('dc-nome')??previous?.nome??'').replace(/[<>"'`&]/g,'').trim();
 // Only declared form fields enter the public payload, never internal records.
 return Object.fromEntries(['nome','cpf','rg','nascimento','nomePai','nomeMae','profissao','renda','escolaridade','telefone','email','endereco','enderecoEstruturado','pix','pixTipo'].map(k=>[k,d[k]??'']));
}
export function validateCustomerData(d){
 d={...d,enderecoEstruturado:{...d?.enderecoEstruturado}};
 for(const k of Object.keys(d))if(typeof d[k]==='string')d[k]=d[k].replace(/[<>"'`&]/g,'').trim();
 for(const k of Object.keys(d.enderecoEstruturado))d.enderecoEstruturado[k]=String(d.enderecoEstruturado[k]??'').replace(/[<>"'`&]/g,'').trim();
 const missing=missingContractData(d);
 for(const [k,label] of [['nome','nome completo'],['rg','documento de identidade'],['nomePai','filiação: pai'],['nomeMae','filiação: mãe'],['escolaridade','escolaridade'],['renda','renda'],['email','e-mail']])if(!String(d[k]||'').trim())missing.push(label);
 for(const [k,label] of [['cep','CEP'],['rua','rua'],['numero','número ou S/N'],['bairro','bairro'],['cidade','cidade'],['uf','UF']])if(!String(d.enderecoEstruturado?.[k]||'').trim())missing.push(label);
 if(missing.length)throw Error('Complete: '+missing.join(', ')+'.');
 for(const [k,v] of Object.entries(d))if(k!=='enderecoEstruturado'&&(typeof v!=='string'||v.length>(k==='endereco'?1000:160)))throw Error('Confira o tamanho dos dados informados.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d.nascimento)||!Number.isFinite(Date.parse(d.nascimento)))throw Error('Confira a data de nascimento.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))throw Error('Confira o e-mail.');
 if(digits(d.enderecoEstruturado.cep).length!==8||!/^[A-Z]{2}$/.test(d.enderecoEstruturado.uf))throw Error('Confira CEP e UF.');
 if(d.pixTipo==='cpf'&&digits(d.pix).length!==11)throw Error('A chave Pix CPF deve ter 11 números.');
 if(d.pixTipo==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.pix))throw Error('Confira o e-mail da chave Pix.');
 if(d.pixTipo==='telefone'&&!/^\d{10,13}$/.test(digits(d.pix)))throw Error('Confira o telefone da chave Pix com DDD.');
 if(d.pixTipo==='aleatoria'&&!/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(d.pix))throw Error('Confira a chave Pix aleatória completa.');
 return d;
}
export async function saveCustomerRegistration({db,fb,token,data}){
 data=validateCustomerData(data);
 await db.collection('assinaturasCDC').doc(token).update({cadastro:data,cadastroEm:fb.firestore.FieldValue.serverTimestamp()});
}
