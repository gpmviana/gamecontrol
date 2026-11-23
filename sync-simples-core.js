// Only saved matches and roster metadata are shared. Live state stays on its device.
export function canonical(value){
 const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;
 return JSON.stringify(sort(value));
}
export function teamData(value){
 if(!value)return undefined;
 const {state,matchId,matchDate,...metadata}=value;
 return metadata;
}
export async function fingerprint(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)??'undefined')))).map(v=>v.toString(16).padStart(2,'0')).join('');}
export async function syncChoice(local,cloud,base){
 if(local===undefined)return cloud===undefined?'none':'incoming';
 if(cloud===undefined)return 'upload';
 if(canonical(local)===canonical(cloud))return 'equal';
 const digest=base?.digest||(base!==undefined?await fingerprint(base):null);
 if(digest&&await fingerprint(local)===digest)return 'incoming';
 if(digest&&await fingerprint(cloud)===digest)return 'upload';
 return 'conflict';
}
export function describe(value){
 if(!value)return 'Sem versão guardada';
 if(value.roster)return (value.name||'Equipa')+' · '+value.roster.length+' atletas no plantel'+(value.preferences?' · '+value.preferences.minutes+' min por parte · prolongamento '+value.preferences.overtime+' min':'');
 const seconds=(value.players||[]).reduce((n,p)=>n+(Number(p.seconds)||0),0);
 const s=Math.round(seconds);
 return (value.teamA||'Equipa')+' '+(value.scoreA??0)+'–'+(value.scoreB??0)+' '+(value.teamB||'Adversário')+' · '+(value.date||'sem data')+' · '+(value.timeline||[]).length+' eventos · '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' de utilização somada';
}
