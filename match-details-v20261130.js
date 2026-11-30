(function(root){'use strict';
 function isPlaceholder(value){const name=String(value||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return !name||['adversario','equipa b','adversario b','opponent','oponente'].includes(name);}
 function update(archive,id,base,changes,today,now){
  const opponent=String(changes.teamB||'').trim(),date=String(changes.date||'');
  if(!opponent||opponent.length>120)throw Error('Indica um adversário com até 120 caracteres.');
  const parsed=new Date(date+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date||date>today)throw Error('Escolhe uma data válida, até hoje.');
  const index=archive.findIndex(g=>g.id===id);if(index<0||archive[index].deleted)throw Error('Este jogo foi apagado ou já não está no arquivo.');
  if(JSON.stringify(archive[index])!==base)throw Error('Este jogo mudou entretanto. Fecha e volta a abrir a edição para veres a versão mais recente.');
  const games=archive.slice(),previous=archive[index];games[index]={...previous,teamB:opponent,date,savedAt:now};return {games,game:games[index],previous};
 }
 function open(api){
  if(!api.canEdit())return alert('Abre a conta e escolhe esta equipa antes de editar.');
  if(api.busy())return alert('Pausa o cronómetro e conclui a ação antes de editar os dados do jogo.');
  let archive,game;try{archive=api.read();game=archive.find(g=>g.id===api.id&&!g.deleted);}catch{return alert('Não foi possível ler o arquivo. Os dados foram mantidos.');}if(!game)return alert('Este jogo já não está disponível.');
  const base=JSON.stringify(game),d=document.createElement('dialog');d.dataset.gcRead='true';d.className='gc-zone-dialog gc-setup-dialog gc-match-details';d.style.cssText='width:min(470px,92vw);max-height:85vh;overflow:auto;padding:24px;text-align:left';
  const title=document.createElement('h2');title.textContent='Editar dados do jogo';const note=document.createElement('p');note.className='gc-note';note.textContent='Corrige o adversário e a data. O resultado, os minutos dos atletas, os golos e as restantes ações mantêm-se.';d.append(title,note);
  const form=document.createElement('form');form.style.cssText='display:grid;gap:16px;margin-top:18px';const fields={};for(const [key,label,type,value]of [['teamB','Adversário','text',game.teamB],['date','Data do jogo','date',game.date]]){const row=document.createElement('label');row.style.cssText='display:grid;gap:7px';row.textContent=label;const input=document.createElement('input');input.name=key;input.type=type;input.value=value||'';input.required=true;if(key==='teamB')input.maxLength=120;else input.max=api.today();input.style.cssText='padding:12px;border:1px solid var(--gc-line,#526779);border-radius:8px;background:var(--gc-raised,#233644);color:var(--gc-ink,#e6edf4);font:inherit';row.append(input);form.append(row);fields[key]=input;}
  const status=document.createElement('p');status.setAttribute('role','status');status.style.color='#e9b0a9';const actions=document.createElement('div');actions.style.cssText='display:flex;gap:10px;flex-wrap:wrap';const save=document.createElement('button');save.type='submit';save.textContent='Guardar alterações';const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancelar';cancel.onclick=()=>d.close();actions.append(save,cancel);form.append(status,actions);d.append(form);
  form.onsubmit=e=>{e.preventDefault();save.disabled=true;try{if(!api.canEdit()||api.busy())throw Error('A equipa ou o estado do jogo mudou. Pausa e volta a abrir a edição.');if(isPlaceholder(fields.teamB.value)&&!confirm('O nome continua genérico. Queres guardar mesmo assim?'))return;const result=update(api.read(),api.id,base,{teamB:fields.teamB.value,date:fields.date.value},api.today(),new Date().toISOString());api.write(result.games);try{api.preserve?.(result.previous);}catch{}api.changed(result.game);d.close();}catch(error){status.textContent=error.message||'Não foi possível guardar. O jogo foi mantido.';}finally{save.disabled=false;}};
  d.onclose=()=>d.remove();document.body.append(d);d.showModal();fields.teamB.focus();fields.teamB.select();
 }
 root.GCMatchDetails={isPlaceholder,update,open};
})(typeof window==='undefined'?globalThis:window);
