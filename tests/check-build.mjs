import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dist=resolve('dist'),html=readFileSync(resolve(dist,'index.html'),'utf8');
assert.match(html,/Content-Security-Policy/);
assert.doesNotMatch(html,/<script(?![^>]*\bsrc=)[^>]*>/i);
for(const match of html.matchAll(/(?:src|href)="([^"]+)"/g)){
  const url=match[1];
  if(url.startsWith('#'))continue;
  assert.ok(url.startsWith('./'), 'Non-relative build URL: '+url);
  assert.ok(existsSync(resolve(dist,url)), 'Missing build asset: '+url);
}
for(const file of readdirSync(resolve(dist,'assets')).filter(n=>n.endsWith('.css'))){
  const css=readFileSync(resolve(dist,'assets',file),'utf8');
  assert.doesNotMatch(css,/@import\s|url\(\s*['"]?https?:/i);
}
for(const name of ['blur-hit.mp3','cicciogamer89-hit.mp3','dario-moccia-hit.mp3']){
  assert.ok(!existsSync(resolve(dist,'assets/audio',name)),'Registrazione inutilizzata inclusa: '+name);
}
const audioSource=readFileSync('src/audio.js','utf8');
const audioFiles=[
  ...Array.from(audioSource.matchAll(/file:'([^']+)'/g),m=>m[1].split('?')[0]),
  ...Array.from(audioSource.matchAll(/assets\/audio\/([\w.-]+)/g),m=>m[1])
];
for(const name of audioFiles)assert.ok(existsSync(resolve(dist,'assets/audio',name)),'Audio mancante: '+name);
console.log('Build statica verificata');
