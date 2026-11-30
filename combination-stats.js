(function(root){'use strict';
 function combinations(games,size){const groups=new Map();let excluded=0,goals=0;
  for(const game of games||[]){if(game.deleted)continue;const roster=new Map((game.players||[]).map(p=>[String(p.id),p]));
   for(const event of game.timeline||[]){if(!['GF_A','GA_A'].includes(event.type))continue;goals++;
    const source=Array.isArray(event.lineup)&&event.lineup.length?event.lineup:Array.isArray(event.activeIds)?event.activeIds.map(id=>roster.get(String(id))):[];
    if(source.length<2||source.length>5||source.some(p=>!p||p.id===undefined)){excluded++;continue;}
    const ids=source.map(p=>String(p.id));if(new Set(ids).size!==ids.length){excluded++;continue;}
    const field=source.map(p=>({...roster.get(String(p.id)),...p})).filter(p=>!p.isGK).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
    if(field.length<size||size===4&&field.length!==4){excluded++;continue;}
    function choose(start,list){if(list.length===size){const team=game.sourceTeamId||game.teamProfile||'',key=JSON.stringify([team,list.map(p=>String(p.id))]);let row=groups.get(key);if(!row){row={ids:list.map(p=>String(p.id)),names:list.map(p=>p.name||roster.get(String(p.id))?.name||'Atleta'),team:game.sourceTeamName||game.teamA||'Equipa',teamId:team,gf:0,ga:0,games:new Set()};groups.set(key,row);}row[event.type==='GF_A'?'gf':'ga']++;row.games.add(String(team)+'/'+String(game.id));return;}for(let i=start;i<field.length;i++)choose(i+1,[...list,field[i]]);}
    choose(0,[]);
   }
  }
  return {rows:[...groups.values()].map(r=>({...r,games:r.games.size,events:r.gf+r.ga,balance:r.gf-r.ga})),excluded,goals};
 }
 function rank(rows,{sort='balance',min=1,limit=10}={}){return rows.filter(r=>r.events>=min).sort((a,b)=>(sort==='ga'?a.ga-b.ga:sort==='gf'?b.gf-a.gf:b.balance-a.balance)||b.gf-a.gf||b.events-a.events||a.names.join(' ').localeCompare(b.names.join(' '),'pt')).slice(0,limit||undefined);}
 root.GCCombinations={combinations,rank};
})(typeof window==='undefined'?globalThis:window);
