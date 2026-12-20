import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const base='https://nicco867hub.github.io/itacannon/';
const validAsset=/^assets\/index-[A-Za-z0-9_-]+\.(?:js|css)$/;
export function entryAssets(html){
  return [...new Set([...html.matchAll(/(?:src|href)="\.\/(assets\/index-[A-Za-z0-9_-]+\.(?:js|css))"/g)].map(m=>m[1]))];
}
function validHistory(value){
  return Array.isArray(value)?value.slice(0,4).filter(Array.isArray)
    .map(group=>[...new Set(group.filter(name=>typeof name==='string'&&validAsset.test(name)))].slice(0,4)):[];
}
async function get(path){
  return fetch(new URL(path,base),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
}
async function retain(){
  const dist=resolve('dist'),current=entryAssets(readFileSync(resolve(dist,'index.html'),'utf8'));
  if(current.length<2)throw Error('Asset di ingresso mancanti nella build.');
  const previous=await get('asset-history.json');
  let history=[];
  if(previous.ok)history=validHistory(await previous.json());
  else if(previous.status===404){
    const page=await get('');
    if(page.ok)history=[entryAssets(await page.text())];
  }else throw Error('Impossibile leggere la cronologia degli asset pubblicati.');
  const generations=[current,...history.filter(group=>group.join()!==current.join())].slice(0,4);
  for(const name of new Set(generations.flat())){
    const target=resolve(dist,name);
    if(existsSync(target))continue;
    const response=await get(name);
    if(!response.ok)throw Error('Asset precedente non disponibile: '+name);
    const data=new Uint8Array(await response.arrayBuffer());
    if(data.length>5_000_000)throw Error('Asset precedente troppo grande: '+name);
    mkdirSync(resolve(dist,'assets'),{recursive:true});writeFileSync(target,data);
  }
  writeFileSync(resolve(dist,'asset-history.json'),JSON.stringify(generations));
  console.log('Asset Pages conservati per '+generations.length+' versioni.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await retain();
