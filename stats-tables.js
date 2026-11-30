(function(root){'use strict';const remembered=new Map();const collator=new Intl.Collator('pt',{numeric:true,sensitivity:'base'});
 function value(text,type){text=String(text??'').trim();if(!text||/^(—|–|-|não registado)$/i.test(text))return null;if(type==='number'){
   if(/^\d+:\d{2}$/.test(text)){const [m,s]=text.split(':').map(Number);return m*60+s;}
   const n=Number(text.replace(/\s/g,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.').replace(/(?:min|%|UA)$/i,''));return Number.isFinite(n)?n:null;
  }return text;}
 function compare(a,b,type,dir){const x=value(a,type),y=value(b,type);if(x===null)return y===null?0:1;if(y===null)return -1;const order=type==='number'?x-y:collator.compare(x,y);return dir==='desc'?-order:order;}
 function enhance(parent=document){for(const [index,table]of [...parent.querySelectorAll('table.stats-table')].entries()){
  if(table.dataset.gcSorted==='true')continue;table.dataset.gcSorted='true';const headers=[...table.tHead?.rows[0]?.cells||[]],body=table.tBodies[0];if(!headers.length||!body)continue;
  const container=table.closest('[id]')?.id||'table',heading=table.closest('section')?.querySelector('h2,h3')?.textContent||'';const identity=container+'|'+heading+'|'+headers.map(h=>h.textContent.trim()).join('|');
  const types=headers.map((h,i)=>h.dataset.sortType||(/atleta|jogador|jogadores|equipa|posição|origem|zona|sessão|data|adversário/i.test(h.textContent)?'text':i===0?'text':'number'));
  const original=[...body.rows];
  function sort(col,dir){const rows=[...body.rows].map((row,i)=>({row,i}));rows.sort((a,b)=>{const ac=a.row.cells[col],bc=b.row.cells[col],av=ac?.dataset.sortValue??ac?.textContent,bv=bc?.dataset.sortValue??bc?.textContent;return compare(av,bv,types[col],dir)||a.i-b.i;});body.append(...rows.map(x=>x.row));headers.forEach((h,i)=>{h.setAttribute('aria-sort',i===col?(dir==='asc'?'ascending':'descending'):'none');const arrow=h.querySelector('.gc-sort-arrow');if(arrow)arrow.textContent=i===col?(dir==='asc'?' ↑':' ↓'):' ↕';});remembered.set(identity,{col,dir});}
  headers.forEach((h,col)=>{const text=h.textContent.trim(),button=document.createElement('button'),label=document.createElement('span'),arrow=document.createElement('span');button.type='button';button.className='gc-sort-button';label.textContent=text;arrow.className='gc-sort-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent=' ↕';button.append(label,arrow);button.onclick=()=>{const previous=remembered.get(identity),dir=previous?.col===col?(previous.dir==='desc'?'asc':'desc'):types[col]==='number'?'desc':'asc';sort(col,dir);};h.replaceChildren(button);h.setAttribute('aria-sort','none');});
  const prior=remembered.get(identity);if(prior&&prior.col<headers.length)sort(prior.col,prior.dir);
 }}
 function clear(container){for(const key of remembered.keys())if(key.startsWith(container+'|'))remembered.delete(key);}
 root.GCStatsTables={enhance,value,compare,clear};
})(typeof window==='undefined'?globalThis:window);
