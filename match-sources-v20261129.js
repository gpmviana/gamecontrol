// Local archives represent the version explicitly saved/selected on this device.
// Never write to either source or combine two versions of the same match.
export function mergeMatchArchives(cloud,local){
 const games=new Map();
 for(const source of [cloud,local])for(const game of Array.isArray(source)?source:[]){
  if(game&&typeof game==='object'&&typeof game.id==='string'&&game.id)games.set(game.id,game);
 }
 return [...games.values()];
}
