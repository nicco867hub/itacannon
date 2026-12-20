import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { safeStorage, boundedNumber } from '../src/storage.js';
import { GameModel } from '../src/game.js';
import { AudioManager } from '../src/audio.js';
import { AchievementManager } from '../src/achievements.js';
import { entryAssets } from '../scripts/retain-pages-assets.mjs';

test('Published entry assets are restricted to local hashed bundles',()=>{
  assert.deepEqual(entryAssets('<script src="./assets/index-abc_1.js"></script><link href="./assets/index-def.css"><script src="../evil.js"></script><link href="https://example.com/assets/index-xyz.css">'),
    ['assets/index-abc_1.js','assets/index-def.css']);
});

test('Storage unavailable or full does not prevent play',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('Storage blocked');}});
  try{
    assert.equal(safeStorage.getItem('test'),null);
    assert.doesNotThrow(()=>safeStorage.setItem('test','value'));
    const game=new GameModel(),audio=new AudioManager(),achievements=new AchievementManager();
    assert.equal(game.best,0);assert.equal(audio.volume,1);
    assert.equal(achievements.startRun().length,1);
    game.launch();assert.equal(game.pulse(),true);
    audio.setVolume(.5);audio.toggleBackground();
  }finally{
    if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);
    else delete globalThis.localStorage;
  }
});

test('Volume defaults to 100% and respects saved preferences',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>key==='itacannon-volume'?'35':null}});
  try{assert.equal(new AudioManager().volume,.35);}
  finally{
    if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);
    else delete globalThis.localStorage;
  }
});

test('Stored values are bounded and malformed achievements are ignored',()=>{
  assert.equal(boundedNumber('Infinity',65,0,100),65);
  assert.equal(boundedNumber('<img>',0,0,100),0);
  assert.equal(boundedNumber('999',0,0,100),100);
  assert.equal(boundedNumber('-2',0,0,100),0);
  const achievements=new AchievementManager({getItem:()=>'{'.repeat(5000),setItem(){throw Error('Full');}});
  assert.equal(achievements.unlocked.size,0);
  assert.equal(achievements.startRun().length,1);
});

test('Laziale unlocks once when the poop is collected and survives reload',()=>{
  const saved=new Map(),storage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)};
  const achievements=new AchievementManager(storage);
  assert.deepEqual(achievements.onEvent({type:'item',item:'burger'}),[]);
  assert.equal(achievements.onEvent({type:'item',item:'poop'})[0].name,'Laziale');
  assert.deepEqual(achievements.onEvent({type:'item',item:'poop'}),[]);
  const restored=new AchievementManager(storage);
  assert.ok(restored.unlocked.has('laziale'));
  assert.deepEqual(restored.onEvent({type:'item',item:'poop'}),[]);
});

test('Launch audio is never queued on a suspended clock and can be cancelled',()=>{
  const audio=new AudioManager();
  let created=0,stopped=0,disconnected=0;
  const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}});
  const node=()=>({gain:param(),frequency:param(),Q:param(),connect(){},disconnect(){disconnected++;}});
  const source=()=>({...node(),start(){},stop(){stopped++;}});
  const context={state:'suspended',currentTime:0,sampleRate:100,
    createBuffer(){created++;return {getChannelData:()=>new Float32Array(80)};},
    createBufferSource:source,createBiquadFilter:node,createGain:node,createOscillator:source};
  audio.ctx=context;audio.master=node();
  audio.launch();
  assert.equal(created,0);assert.equal(audio.launchSources.size,0);
  context.state='running';audio.launch();
  assert.equal(created,1);assert.equal(audio.launchSources.size,4);
  audio.stopLaunchSound();
  assert.equal(audio.launchSources.size,0);assert.equal(audio.launchStopTimer,0);
  assert.ok(stopped>=4&&disconnected>=4);
});

test('Creator sounds have independent attack and release ramps',()=>{
  const audio=new AudioManager(),ramps=[],sources=[];
  audio.ctx={state:'running',currentTime:4,createGain:()=>({
    gain:{setValueAtTime:(...args)=>ramps.push(['set',...args]),linearRampToValueAtTime:(...args)=>ramps.push(['ramp',...args])},
    connect(){},disconnect(){}
  }),createBufferSource:()=>{
    const source={connect(){},disconnect(){},start(){}};sources.push(source);return source;
  }};
  audio.master={};audio.hitEffects.blur.buffer={duration:1};
  audio.creatorHit('blur');audio.creatorHit('blur');
  assert.equal(sources.length,2);
  assert.deepEqual(ramps.slice(0,4),[['set',0,4],['ramp',.65,4.035],['set',.65,4.72],['ramp',0,5]]);
});

test('Effects toggle leaves background music enabled during an object track',()=>{
  const audio=new AudioManager(),effectGains=[],musicGains=[];
  audio.ctx={state:'running',currentTime:1};
  audio.master={gain:{setTargetAtTime:value=>effectGains.push(value)}};
  audio.musicMaster={gain:{setTargetAtTime:value=>musicGains.push(value)}};
  audio.activeSpecial='lion';
  const actions=[];audio.pauseJazz=()=>actions.push('pause jazz');
  audio.ensureJazz=()=>actions.push('jazz');audio.startBuffer=name=>actions.push(name);
  audio.toggle();assert.equal(audio.enabled,false);assert.deepEqual(actions,['jazz']);
  audio.toggle();assert.equal(audio.enabled,true);assert.deepEqual(actions,['jazz','pause jazz','lion']);
  assert.deepEqual(effectGains,[0,1]);assert.deepEqual(musicGains,[]);
});

test('Background loops from a decoded buffer and resumes from its position after special music',()=>{
  const audio=new AudioManager(),sources=[],starts=[];
  const gain=()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){},setTargetAtTime(){}},connect(){},disconnect(){}});
  audio.ctx={state:'running',currentTime:10,createGain:gain,createBufferSource(){
    const source={connect(){},disconnect(){},start:(...args)=>starts.push(args),stop(){}};
    sources.push(source);return source;
  }};
  audio.musicMaster={};audio.master={};
  audio.tracks.jazz.buffer={duration:30};audio.tracks.lion.buffer={duration:15};
  audio.ensureMusic();assert.equal(audio.tracks.jazz.source,sources[0]);
  assert.deepEqual(starts,[[10,0]]);
  audio.maintainPlayback();assert.equal(sources.length,1);
  audio.ctx.currentTime=12;audio.playLionTrack();
  assert.equal(audio.tracks.jazz.source,null);assert.equal(audio.tracks.jazz.offset,2);
  assert.equal(audio.tracks.lion.source,sources[1]);
  audio.stopLionTrack();assert.deepEqual(starts[2],[12,2]);
  sources[0].onended();assert.equal(audio.tracks.jazz.source,sources[2]);
});

test('Burger bites have a synthetic fallback and respect the effects switch',()=>{
  const audio=new AudioManager(),played=[];
  const node=()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){}},frequency:{value:0},Q:{value:0},connect(){},disconnect(){}});
  audio.ctx={state:'running',currentTime:3,sampleRate:8000,createBuffer(_channels,length){
    const data=new Float32Array(length);return {getChannelData:()=>data};
  },createBufferSource(){return {...node(),playbackRate:{value:1},start(){played.push(this.buffer);}};},
    createGain:node,createBiquadFilter:node};
  audio.master={};for(let i=0;i<3;i++)audio.burgerCrunch(i);
  assert.equal(played.length,3);assert.ok(played.every(buffer=>buffer===audio.crunchBuffer));
  audio.enabled=false;audio.burgerCrunch(0);assert.equal(played.length,3);
});

test('Burger bites restore the layered recordings used before the News update',()=>{
  const audio=new AudioManager(),starts=[],buffers=[];
  const node=()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){}},frequency:{value:0},Q:{value:0},connect(){},disconnect(){}});
  audio.ctx={state:'running',currentTime:3,createGain:node,createBiquadFilter:node,createBufferSource(){
    const source={...node(),playbackRate:{value:1},start:(...args)=>starts.push(args),stop(){}};
    buffers.push(source);return source;
  }};
  audio.master={};audio.chewingSample.buffer={};audio.mouthClips=[{}];
  audio.burgerCrunch(1);
  assert.deepEqual(starts,[[3,1.12,.21],[3.13]]);
  assert.equal(buffers[0].buffer,audio.chewingSample.buffer);assert.equal(buffers[1].buffer,audio.mouthClips[0]);
});

test('Ground audio combines a thud and friction only while effects are enabled',()=>{
  const audio=new AudioManager(),starts=[];
  const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}});
  const node=()=>({gain:param(),frequency:param(),Q:param(),connect(){},disconnect(){},start:(...args)=>starts.push(args),stop(){}});
  audio.ctx={state:'running',currentTime:2,sampleRate:1000,createBuffer(_channels,length){
    const data=new Float32Array(length);return {getChannelData:()=>data};
  },createBufferSource:node,createBiquadFilter:node,createGain:node,createOscillator:node};
  audio.master={};audio.groundImpact(12,20);assert.equal(starts.length,3);
  audio.enabled=false;audio.groundImpact(12,20);assert.equal(starts.length,3);
});

test('All audio must decode before readiness and failed files retry',async()=>{
  const audio=new AudioManager(),seen=[],progress=[];
  const old=globalThis.window;
  globalThis.window={};
  audio.ctx={state:'suspended',resume:()=>new Promise(()=>{})};
  audio.fetchBuffer=async file=>{
    seen.push(file);
    if(file==='chill-jazz.wav'&&seen.filter(f=>f===file).length===1)throw Error('Temporary failure');
    return {duration:1,numberOfChannels:1,sampleRate:10,getChannelData:()=>new Float32Array(10)};
  };
  try{
    const loading=audio.init((n,total)=>progress.push([n,total]));
    assert.equal(audio.ready,false);
    await loading;
    assert.equal(audio.ready,true);assert.equal(seen.length,14);
    assert.deepEqual(progress.at(-1),[13,13]);
    assert.ok(Object.values(audio.hitEffects).every(effect=>effect.buffer));
    assert.ok(Object.values(audio.tracks).every(track=>track.buffer));
  }finally{if(old===undefined)delete globalThis.window;else globalThis.window=old;}
});

test('A pending autoplay resume cannot block a later gesture',async()=>{
  const audio=new AudioManager();let attempts=0;
  audio.ctx={state:'suspended',resume:()=>{attempts++;return new Promise(()=>{});}};
  audio.recoverPlayback();audio.recoverPlayback();assert.equal(attempts,2);
});

test('Runtime source has no HTML injection or code execution sinks',()=>{
  for(const name of readdirSync(new URL('../src/',import.meta.url)).filter(n=>n.endsWith('.js'))){
    const source=readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
    assert.doesNotMatch(source,/\b(?:innerHTML|outerHTML|insertAdjacentHTML|eval)\b|document\.write\s*\(|new\s+Function\s*\(/,name);
  }
});

test('Runtime network access remains limited to local audio',()=>{
  for(const name of readdirSync(new URL('../src/',import.meta.url)).filter(n=>n.endsWith('.js'))){
    const source=readFileSync(new URL('../src/'+name,import.meta.url),'utf8')
      .replaceAll('http://www.w3.org/2000/svg','');
    assert.doesNotMatch(source,/https?:\/\/|\b(?:XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/,name);
    if(name!=='audio.js')assert.doesNotMatch(source,/\bfetch\s*\(/,name);
    assert.doesNotMatch(source,/\bdocument\.cookie\b|\bsessionStorage\b|\bindexedDB\b/,name);
  }
});

test('Production policy and workflow restrict executable content',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const workflow=readFileSync(new URL('../.github/workflows/pages.yml',import.meta.url),'utf8');
  assert.match(html,/default-src 'none'/);
  assert.match(html,/script-src 'self'/);
  assert.match(html,/base-uri 'none'/);
  assert.doesNotMatch(html,/'unsafe-(?:inline|eval)'/);
  for(const line of workflow.match(/^\s*(?:-\s*)?uses:.*$/gm)??[])
    assert.match(line,/@[a-f0-9]{40}(?:\s|$)/);
});
