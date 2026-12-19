import {startPermanent} from './permanent.js';
import {installVersions} from './sync-versoes.js';
import {canonical,teamData,syncChoice,describe,fingerprint} from './sync-simples-core.js';
import {collection,doc,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

export async function startAccountSync(user,db,options={}){
 if(window.gcSyncSession?.uid===user.uid)return;
 window.gcSyncSession?.stop();
 const api=window.gcSyncAPI,store=window.gcAccountStorage,token=crypto.randomUUID();
 let active=true,busy=false,permanent=null,remote=new Map(),proposals=new Map(),lastFetch=0;
 const stillCurrent=()=>active&&options.isCurrent?.()!==false;
 let meta;try{meta=JSON.parse(store.getItem('gc_manual_sync_v1')||'{"docs":{}}');}catch{meta={docs:{}};}meta.docs||={};
 const ref=p=>doc(db,'users',user.uid,'teams',...p.split('/'));
 const leaseRef=id=>doc(ref(id),'control','session');
 const label=()=>store.getItem('gc_device_name_v1')||(/iPad|Tablet/i.test(navigator.userAgent)?'Tablet':/iPhone|Android/i.test(navigator.userAgent)?'Telemóvel':'Computador');
 const bar=document.createElement('div');bar.id='gcSyncBar';bar.dataset.gcRead='true';bar.style.cssText='padding:12px 16px;background:var(--gc-panel);display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px';
 document.getElementById('gcSyncBar')?.remove();document.getElementById('gcControlStatus')?.remove();
 const text=document.createElement('span');text.style.flex='1 1 260px';text.setAttribute('role','status');bar.append(text);
 const buttons=[];
 function button(title,fn){const b=document.createElement('button');b.textContent=title;b.dataset.gcRead='true';b.onclick=async()=>{try{await fn();}catch(e){report(errorText(e));}};bar.append(b);buttons.push(b);return b;}
 const report=s=>{if(stillCurrent())text.textContent=s;};
 function errorText(e){return window.GCCloud?.note(e)||'Os dados deste dispositivo foram mantidos. '+(e.message||e.code||'Tenta novamente com internet.');}
 function editable(){if(!stillCurrent())return;api.setViewer(false);window.gcCanEditTeam=()=>stillCurrent()&&!window.gcReadOnly;window.gcRequestControl=async()=>stillCurrent()&&!window.gcReadOnly;window.gcSyncReady=true;const wrapper=document.getElementById('appWrapper');if(wrapper)wrapper.inert=false;}
 function busyState(value){busy=value;for(const b of buttons)b.disabled=value;}
 function readLocal(){return api.collect();}
 function value(path,payload){return path.includes('/')?payload:teamData(payload);}
 function remember(path,payload,reason){if(payload!==undefined)GCSafe.remember(store,path,payload,reason);}
 async function ack(path,item){const digest=await fingerprint(value(path,item.payload));if(!stillCurrent())throw Error('A conta mudou.');if(meta.docs[path]?.revision===item.revision&&meta.docs[path]?.digest===digest)return;meta.docs[path]={revision:item.revision,digest};store.setItem('gc_manual_sync_v1',JSON.stringify(meta));}
 function base(path){if(meta.docs[path])return meta.docs[path];try{const old=JSON.parse(store.getItem('gc_sync_meta_v1')||'{}').docs?.[path];return old?.digest?value(path,JSON.parse(old.digest)):undefined;}catch{return undefined;}}
 function safeApply(path,payload){
  if(!stillCurrent())throw Error('A conta mudou.');
  remember(path,readLocal()[path],'Antes de receber versão da conta');
  // Applying team metadata must not replace the local match ID, timer or players.
  api.apply(path,path.includes('/')?payload:teamData(payload));
 }
 async function withTeam(id,task){
  if(!navigator.onLine)throw Error('Liga a internet para enviar. Podes continuar a registar neste dispositivo.');
  if(window.GCCloud?.blocked())throw Error(window.GCCloud.message);
  await runTransaction(db,async tx=>{
   const snapshot=await tx.get(leaseRef(id)),old=snapshot.exists()?snapshot.data():null;
   const updated=old?.updatedAt?.toMillis?.()||Date.now();
   if(old?.holder&&old.holder!==token&&Date.now()-updated<90000)throw Error('Outro dispositivo está a enviar, ou tem uma versão antiga da aplicação aberta. Fecha essa versão e tenta sincronizar daqui a 90 segundos. O teu registo local continua disponível.');
   tx.set(leaseRef(id),{holder:token,label:label(),previousHolder:old?.holder||token,protocol:3,emergency:!!old?.holder&&old.holder!==token,updatedAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+90000)});
  });
  try{if(!stillCurrent())throw Error('A conta mudou.');return await task();}
  finally{await runTransaction(db,async tx=>{const s=await tx.get(leaseRef(id));if(s.data()?.holder===token)tx.set(leaseRef(id),{holder:'',label:'',previousHolder:token,protocol:3,updatedAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(0)});}).catch(e=>report('Envio terminado. A ligação não confirmou o fecho; tenta novamente dentro de 90 segundos.'));}
 }
 async function initPermanent(){if(permanent)return;permanent=await startPermanent(user,db,{
  kinds:['team','match','version','session'],storage:store,writer:()=>token,
  guard(){if(!api.deletionReady?.())throw Error('Pausa o jogo e conclui a ação antes de eliminar.');if(busy)throw Error('Aguarda pelo fim da sincronização.');},
  withTeam,changed(p){if(!stillCurrent())return;api.prunePermanent?.(p);for(const key of [...remote.keys()])if(p.blocks(key)){remote.delete(key);proposals.delete(key);delete meta.docs[key];}},
  error:e=>report(errorText(e))
 });if(!stillCurrent()){permanent.stop();throw Error('A conta mudou.');}window.gcOpenPermanent=()=>permanent.openPending();}
 async function fetchAccount(){
  if(!navigator.onLine)throw Error('Sem ligação. O jogo e os jogos guardados continuam neste dispositivo.');
  if(window.GCCloud?.blocked())throw Error(window.GCCloud.message);
  await initPermanent();const next=new Map();
  const teams=await getDocsFromServer(collection(db,'users',user.uid,'teams'));
  // Fetch sequentially to avoid issuing one request for every team at once.
  for(const t of teams.docs){if(!stillCurrent())throw Error('A conta mudou.');const item=t.data();if(!item.payload||permanent.blocks(t.id))continue;next.set(t.id,item);const games=await getDocsFromServer(collection(ref(t.id),'matches'));for(const g of games.docs){const path=t.id+'/matches/'+g.id,v=g.data();if(v.payload&&!permanent.blocks(path))next.set(path,v);}}
  if(!stillCurrent())throw Error('A conta mudou.');remote=next;lastFetch=Date.now();
 }
 async function upload(path,payload,expected){
  if(new TextEncoder().encode(JSON.stringify(payload)).length>750000)throw Error('Este registo é demasiado grande. Exporta uma cópia completa antes de continuar.');
  const id=path.split('/')[0];return withTeam(id,async()=>{
   const item=await runTransaction(db,async tx=>{
    const reference=ref(path),s=await tx.get(reference),old=s.exists()?s.data():null,c=await tx.get(leaseRef(id));
    if(!stillCurrent()||c.data()?.holder!==token)throw Error('O envio foi interrompido; o registo local foi mantido.');
    if((old?.revision||0)!==expected){const e=Error('Chegou outra versão. Carrega em Atualizar para comparar antes de enviar.');e.code='gc/conflict';throw e;}
    if(old&&canonical(value(path,old.payload))===canonical(value(path,payload)))return old;
    // A team document keeps legacy state for old readers but never publishes this device's live game.
    const shared=path.includes('/')?payload:{...teamData(payload),state:old?.payload?.state||null};
    if(old?.payload)tx.set(doc(reference,'versions','r'+old.revision),{payload:old.payload,revision:old.revision,at:serverTimestamp(),device:old.device||'Versão anterior'});
    const summary=path.includes('/')?{id:shared.id,date:shared.date,teamA:shared.teamA,teamB:shared.teamB,scoreA:shared.scoreA,scoreB:shared.scoreB}:{name:shared.name,roster:shared.roster};
    const item={...summary,payload:shared,revision:expected+1,writer:token,device:label(),protocol:3,updatedAt:serverTimestamp(),updatedBy:user.uid};tx.set(reference,item);return item;
   });if(!stillCurrent())throw Error('A conta mudou.');
   const check=await getDocFromServer(ref(path)),confirmed=check.exists()?check.data():null;
   if(!stillCurrent())throw Error('A conta mudou.');
   if(!confirmed||confirmed.revision!==item.revision||canonical(value(path,confirmed.payload))!==canonical(value(path,item.payload)))throw Error('Não foi possível confirmar esta versão no servidor. O jogo local foi mantido. Carrega em Atualizar antes de tentar novamente.');
   remote.set(path,confirmed);await ack(path,item);proposals.delete(path);return item;
  });
 }
 async function scan(send){
  if(busy)return;if(api.running()){report('Pausa o cronómetro e conclui a ação antes de sincronizar ou atualizar.');return;}
  busyState(true);report(send?'A enviar jogos guardados…':'A procurar jogos na conta…');
  try{await fetchAccount();if(api.running()){report('O jogo começou entretanto. Pausa antes de atualizar; os dados locais foram mantidos.');return;}const local=readLocal();let sent=0;proposals.clear();
   for(const path of new Set([...Object.keys(local),...remote.keys()])){
    if(!stillCurrent())return;if(permanent.blocks(path))continue;
    const item=remote.get(path),own=value(path,local[path]),cloud=value(path,item?.payload),decision=await syncChoice(own,cloud,base(path));
    if(decision==='equal'){await ack(path,item);continue;}
    if(!path.includes('/')&&own===undefined&&item){safeApply(path,item.payload);await ack(path,item);continue;}
    if(decision==='upload'&&send){await upload(path,local[path],item?.revision||0);if(path.includes('/matches/'))sent++;continue;}
    if(decision==='incoming'||decision==='conflict')proposals.set(path,{local:local[path],remote:item});
   }
   if(!api.running())api.refresh();report((send?(sent?sent+' jogo(s) enviados e confirmados no servidor. ':'Nenhum jogo novo para enviar. '):'Conta consultada. ')+pendingText());updateButtons();
  }catch(e){report(errorText(e));}finally{busyState(false);updateButtons();editable();}
 }
 button('Sincronizar',()=>scan(true));button('Atualizar',()=>scan(false));
 const received=button('Jogos recebidos',()=>openReceived());received.hidden=true;
 const review=button('Comparar versões',()=>openNext());review.hidden=true;
 function incoming(){return [...proposals].filter(([p,v])=>p.includes('/matches/')&&v.local===undefined&&!v.remote.payload.deleted);}
 function updateButtons(){const n=incoming().length;received.hidden=!n;received.textContent='Jogos recebidos ('+n+')';review.hidden=proposals.size===n;}
 function pendingText(){const n=incoming().length,c=proposals.size-n;return (n?n+' jogo(s) recebidos · abre Jogos recebidos para os adicionar. ':'')+(c?c+' versão(ões) para comparar. ':!n?'Não há jogos novos na conta. ':'')+'O jogo em curso fica neste dispositivo.';}
 function openReceived(){
  if(busy||api.running()){report('Pausa o cronómetro e fecha a ação para receber jogos.');return;}
  const entries=incoming();if(!entries.length){updateButtons();return;}
  const d=document.createElement('dialog');d.className='gc-zone-dialog gc-setup-dialog';d.dataset.gcRead='true';d.style.cssText='width:min(760px,92vw);max-height:85vh;overflow:auto;padding:24px';
  const h=document.createElement('h2');h.textContent='Jogos recebidos';d.append(h);
  const note=document.createElement('p');note.textContent='Estes jogos estão guardados na mesma conta. Adiciona-os a este dispositivo sem alterar o jogo em curso.';d.append(note);
  const status=document.createElement('p');status.setAttribute('role','status');const controls=[];
  async function accept(rows){for(const b of controls)b.disabled=true;busy=true;try{
   if(!stillCurrent()||api.clockRunning?.())throw Error('Pausa o jogo antes de receber.');
   for(const [path,item]of rows){if(permanent.blocks(path))continue;const current=readLocal()[path];
    if(current!==undefined&&canonical(current)!==canonical(item.remote.payload))throw Error('Este jogo já tem uma versão local. Fecha e carrega em Atualizar para comparar.');
    if(current===undefined)safeApply(path,item.remote.payload);await ack(path,item.remote);proposals.delete(path);
   }
   d.close();api.refresh();updateButtons();report('Jogos adicionados neste dispositivo. '+pendingText());
  }catch(e){status.textContent=errorText(e);}finally{busy=false;for(const b of controls)b.disabled=false;}}
  for(const entry of entries){const [path,item]=entry,card=document.createElement('section');card.style.cssText='border:1px solid var(--gc-line);border-radius:12px;padding:16px;margin:12px 0';
   const detail=document.createElement('p');detail.textContent=describe(item.remote.payload);const source=document.createElement('small');source.textContent='Enviado por '+(item.remote.device||'outro dispositivo');const b=document.createElement('button');b.textContent='Adicionar aos jogos guardados';b.onclick=()=>accept([entry]);controls.push(b);card.append(detail,source,b);d.append(card);
  }
  const all=document.createElement('button');all.textContent='Adicionar todos os jogos';all.onclick=()=>accept(entries);controls.push(all);d.append(all,status);
  const close=document.createElement('button');close.textContent='Decidir depois';close.onclick=()=>{if(!busy)d.close();};d.append(close);document.body.append(d);d.onclose=()=>d.remove();d.showModal();h.tabIndex=-1;h.focus({preventScroll:true});d.scrollTop=0;
 }
 button('Exportar cópia',()=>api.backup());
 button('Nome do dispositivo',()=>{const n=prompt('Nome deste dispositivo (ex.: Tablet do João ou Telemóvel do João)',label());if(n?.trim())store.setItem('gc_device_name_v1',n.trim().slice(0,80));});
 function openNext(){
  if(busy)return;if(api.running()){report('Pausa o cronómetro e fecha a ação para comparar.');return;}
  const fresh=new Set(incoming().map(([path])=>path));const entry=[...proposals].find(([path])=>!fresh.has(path));if(!entry){if(fresh.size)openReceived();else updateButtons();return;}
  const [path,item]=entry;const d=document.createElement('dialog');d.className='gc-zone-dialog gc-setup-dialog';d.dataset.gcRead='true';d.style.cssText='width:min(760px,92vw);max-height:85vh;overflow:auto;padding:24px';
  const h=document.createElement('h2');h.textContent=item.local?'Escolhe a versão a guardar':'Jogo recebido na conta';d.append(h);
  const note=document.createElement('p');note.textContent='O jogo em curso não será alterado. As versões não são somadas automaticamente.';d.append(note);
  const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px';d.append(grid);
  for(const [title,payload,device]of [['Neste dispositivo',item.local,label()],['Na conta',item.remote.payload,item.remote.device||'Dispositivo não identificado']]){const card=document.createElement('section');card.style.cssText='border:1px solid var(--gc-line);border-radius:12px;padding:16px';const name=document.createElement('h3');name.textContent=title;const detail=document.createElement('p');detail.textContent=describe(payload);const source=document.createElement('small');source.textContent=device+(payload?.savedAt?' · '+new Date(payload.savedAt).toLocaleString('pt-PT'):'');card.append(name,detail,source);grid.append(card);}
  const status=document.createElement('p');status.setAttribute('role','status');d.append(status);const actions=[];
  function action(title,fn){const b=document.createElement('button');b.textContent=title;b.style.margin='8px';b.onclick=async()=>{for(const a of actions)a.disabled=true;try{await fn();d.close();updateButtons();report(proposals.size?proposals.size+' registo(s) ainda para comparar.':'Versão guardada. O jogo em curso foi mantido.');}catch(e){status.textContent=errorText(e);}finally{for(const a of actions)a.disabled=false;}};actions.push(b);d.append(b);}
  const unchanged=()=>{if(canonical(value(path,readLocal()[path]))!==canonical(value(path,item.local)))throw Error('A versão local mudou. Fecha e volta a Atualizar.');};
  action(item.local?'Usar versão da conta':'Adicionar aos jogos guardados',async()=>{unchanged();safeApply(path,item.remote.payload);await ack(path,item.remote);proposals.delete(path);api.refresh();});
  if(item.local){action('Usar versão deste dispositivo',async()=>{unchanged();remember(path,item.remote.payload,'Versão da conta antes da escolha local');await upload(path,item.local,item.remote.revision);});
   if(path.includes('/matches/'))action('Guardar ambas · local arquivada',async()=>{
    unchanged();const id=crypto.randomUUID(),copy={...item.local,id,deleted:true,versionOf:item.local.id,savedAt:new Date().toISOString()};const copyPath=path.split('/matches/')[0]+'/matches/'+id;
    // Keep the local version under a new ID before replacing the old archive entry.
    safeApply(copyPath,copy);await upload(copyPath,copy,0);safeApply(path,item.remote.payload);await ack(path,item.remote);proposals.delete(path);api.refresh();
   });
  }
  const close=document.createElement('button');close.textContent='Decidir depois';close.style.margin='8px';close.onclick=()=>{proposals.delete(path);proposals.set(path,item);d.close();};d.append(close);document.body.append(d);d.onclose=()=>d.remove();d.showModal();h.tabIndex=-1;h.focus({preventScroll:true});d.scrollTop=0;
 }
 document.querySelector('header').after(bar);
 if(!api.initialised())api.seed();editable();
 const session={uid:user.uid,flush:async()=>report('Guardado neste dispositivo · usa Sincronizar para enviar os jogos guardados.'),stop(){active=false;window.gcSyncReady=false;window.gcCanEditTeam=()=>false;window.gcRequestControl=async()=>false;api.setViewer(true);permanent?.stop();bar.remove();buttons.forEach(b=>b.remove());document.querySelectorAll('dialog.gc-setup-dialog').forEach(d=>d.close());if(window.gcSyncSession===session)delete window.gcSyncSession;}};
 window.gcSyncSession=session;
 installVersions(user,db,api,store,{paths:()=>[...remote.keys()],restore(path,payload){remember(path,readLocal()[path],'Antes de recuperar versão');api.restoreArchive(path,payload);report('Versão recuperada neste dispositivo. Usa Sincronizar para enviar.');}});
 window.gcResolveConflicts=openNext;
 report('Registo independente · guarda o jogo e usa Sincronizar para enviar. Atualizar procura jogos na conta.');
 // Initial read never uploads or replaces an existing local game.
 if(navigator.onLine)await scan(false);
}

