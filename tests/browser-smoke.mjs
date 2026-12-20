import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, extname, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// Run after building. Set CHROME_PATH to a local Chromium executable.
const chrome=process.env.CHROME_PATH;
if(!chrome||!existsSync(chrome))throw Error('Impostare CHROME_PATH su un eseguibile Chromium.');
const root=resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css',
  '.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.txt':'text/plain','.svg':'image/svg+xml'};
let tamperScript=false;
const server=createServer((req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(!path.startsWith('/itacannon/'))throw Error('Path');
    const file=resolve(root,path.slice('/itacannon/'.length)||'index.html');
    if(!file.startsWith(root+sep)||!types[extname(file)])throw Error('Path');
    res.writeHead(200,{'Content-Type':types[extname(file)]});
    const body=readFileSync(file);
    res.end(tamperScript&&extname(file)==='.js'?Buffer.concat([body,Buffer.from(';window.__tampered=true;')]):body);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const profile=mkdtempSync(resolve(tmpdir(),'itacannon-browser-'));
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,
  '--disable-background-networking','--disable-component-update','--disable-extensions','--disable-sync',
  '--no-first-run','--no-default-browser-check','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'],
  {windowsHide:true,stdio:'ignore'});
let socket;
async function until(fn,description){
  for(let i=0;i<200;i++){
    try{const result=await fn();if(result)return result;}catch{}
    await delay(100);
  }
  throw Error('Timeout: '+description);
}
try{
  const port=await until(()=>existsSync(resolve(profile,'DevToolsActivePort'))&&
    Number(readFileSync(resolve(profile,'DevToolsActivePort'),'utf8').split('\n')[0]),'Chromium');
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let id=0;const pending=new Map(),violations=[],exceptions=[],requests=[],failedResponses=[];
  socket.onmessage=({data})=>{
    const message=JSON.parse(data);
    if(message.id){const job=pending.get(message.id);if(job){pending.delete(message.id);message.error?job.reject(message.error):job.resolve(message.result);}return;}
    if(message.method==='Runtime.exceptionThrown')exceptions.push(message.params.exceptionDetails.text);
    if(message.method==='Network.requestWillBeSent')requests.push(message.params.request.url);
    if(message.method==='Network.responseReceived'&&message.params.response.status>=400){
      const {status,url}=message.params.response;failedResponses.push({status,path:new URL(url).pathname});
    }
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}));
  });
  const evaluate=async expression=>{
    const result=await send('Runtime.evaluate',{expression,returnByValue:true,userGesture:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const unexpectedRequests=()=>requests.filter(url=>{
    if(url.startsWith('data:')||url.startsWith('blob:'))return false;
    const parsed=new URL(url);
    if(parsed.origin!==origin||!parsed.pathname.startsWith('/itacannon/'))return true;
    const path=parsed.pathname.slice('/itacannon/'.length);
    const allowedPath=path===''||path==='favicon.svg'||
      /^assets\/(?:index-[\w-]+\.(?:js|css)|audio\/[\w.-]+\.(?:mp3|wav|ogg))$/.test(path);
    const allowedQuery=!parsed.search||(path===''&&parsed.search==='?mobile-test=1')||
      (path==='assets/audio/pesh-hit.mp3'&&parsed.search==='?v=2');
    return !allowedPath||!allowedQuery;
  });
  const clickElement=async selector=>{
    const point=await evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
  };
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument',{source:
    `window.__csp=[];window.__launchNoiseStarts=0;window.__backgroundStarts=0;window.__jazzPreloads=0;
    const fetchAudio=window.fetch;window.fetch=(url,...args)=>{if(String(url).includes('chill-jazz'))window.__jazzPreloads++;return fetchAudio(url,...args);};
    document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective));
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(...args){const result=play.apply(this,args);
      if(this.src.includes('chill-jazz'))return result.then(value=>{window.__backgroundStarts++;return value;});return result;};
    if(window.AudioBufferSourceNode){
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        if(this.buffer&&Math.abs(this.buffer.duration-.8)<.002)window.__launchNoiseStarts++;
        if(this.buffer&&this.buffer.duration>45&&this.buffer.duration<55)window.__backgroundStarts++;
        return start.apply(this,args);
      };
    }`});
  await send('Page.navigate',{url:origin+'/itacannon/'});
  await until(()=>evaluate("document.querySelector('#home')?.classList.contains('visible')"),'menu dopo precaricamento');
  assert.ok(await evaluate('window.__jazzPreloads>0'),'Musica precaricata prima di premere Gioca');
  const recorded=await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,userGesture:true,expression:
    `(async()=>{const ctx=new AudioContext();try{const data=await (await fetch('./assets/audio/il-leone-intro.mp3')).arrayBuffer();const clip=await ctx.decodeAudioData(data);return clip.duration>=30&&clip.duration<32;}finally{await ctx.close();}})()`});
  assert.equal(recorded.result.value,true,'Musica del leone decodificabile');
  const crunch=await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,userGesture:true,expression:
    `(async()=>{const ctx=new AudioContext();try{for(const file of ['eating-gravity.wav','eating-pizza-short.ogg']){const data=await (await fetch('./assets/audio/'+file)).arrayBuffer();if(!(await ctx.decodeAudioData(data)).duration)return false;}return true;}finally{await ctx.close();}})()`});
  assert.equal(crunch.result.value,true,'Registrazioni del morso decodificabili');
  await evaluate("document.querySelector('[data-panel=settings]').click()");
  assert.equal(await evaluate("document.querySelector('#volume-slider').value"),'100');
  await evaluate("document.querySelector('#settings-screen [data-close]').click()");
  await evaluate("document.querySelector('[data-panel=achievements]').click()");
  assert.equal(await evaluate("document.querySelector('#achievements-screen').classList.contains('visible')"),true);
  await evaluate("document.querySelector('#achievements-screen [data-close]').click()");
  await evaluate("document.querySelector('[data-panel=news]').click()");
  assert.equal(await evaluate("document.querySelector('#news-screen').classList.contains('visible')"),true);
  assert.equal(await evaluate("document.querySelector('#news-screen .news-card h3').textContent"),'Prima Versione');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
  assert.equal(await evaluate("document.querySelector('#home').classList.contains('visible')"),true);
  await evaluate("document.querySelector('[data-panel=news]').click();document.querySelector('#news-screen [data-close]').click()");
  await delay(1000);
  assert.equal(await evaluate('window.__launchNoiseStarts'),0,'Nessun cannone nel menu');
  await clickElement('#play-button');
  await until(()=>evaluate("!document.querySelector('#loading-screen').classList.contains('visible') && !document.querySelector('#hud').classList.contains('hidden')"),'avvio');
  assert.ok(await evaluate('window.__backgroundStarts>0'),'Musica avviata prima della partita');
  const metricsAligned="(()=>{const tops=[...document.querySelectorAll('.hud-stats > div small')].map(e=>e.getBoundingClientRect().top);return Math.max(...tops)-Math.min(...tops)<2})()";
  const metricsSeparated="(()=>{const d=document.querySelector('.hud-distance').getBoundingClientRect(),s=document.querySelector('.hud-stats').getBoundingClientRect(),r=document.querySelector('.hud-right').getBoundingClientRect();return d.left<s.left&&s.right<r.right&&parseFloat(getComputedStyle(document.querySelector('#distance')).fontSize)>parseFloat(getComputedStyle(document.querySelector('#speed')).fontSize)&&!(d.right>s.left&&d.bottom>s.top&&s.bottom>d.top)&&!(s.right>r.left&&s.bottom>r.top&&r.bottom>s.top)})()";
  assert.equal(await evaluate(metricsAligned),true,'Indicatori allineati su desktop');
  assert.equal(await evaluate(metricsSeparated),true,'Distanza, valori e spinta separati su desktop');
  await clickElement('#pause-button');
  assert.equal(await evaluate("document.querySelector('#pause-screen').classList.contains('visible')"),true,'Pausa durante la mira');
  await clickElement('#resume-button');
  assert.equal(await evaluate("document.querySelector('#pause-screen').classList.contains('visible')"),false,'Ripresa della mira');
  await evaluate("document.querySelector('#action-button').click()");
  assert.equal(await evaluate("document.querySelector('#action-button').classList.contains('hidden')"),false,'Click sintetico ignorato');
  await delay(1100);
  assert.equal(await evaluate('window.__launchNoiseStarts'),0,'Nessun cannone durante la mira');
  await clickElement('#action-button');
  await until(()=>evaluate('window.__launchNoiseStarts===2'),'suono del lancio');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space'});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space'});
  await delay(800);
  assert.equal(await evaluate('window.__launchNoiseStarts'),2,'Un solo suono per lancio');
  violations.push(...await evaluate('window.__csp'));
  assert.deepEqual(violations,[],'Violazioni CSP');
  assert.deepEqual(exceptions,[],'Eccezioni JavaScript');
  assert.deepEqual(failedResponses,[],'Risposte HTTP di errore');
  assert.deepEqual(unexpectedRequests(),[],'Richieste non previste');
  // Exercise actual touch events on a phone-sized viewport.
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await send('Page.navigate',{url:origin+'/itacannon/?mobile-test=1'});
  await until(()=>evaluate("location.search==='?mobile-test=1' && document.querySelector('#home')?.classList.contains('visible')"),'menu mobile');
  const tap=async(x,y)=>{
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const tapElement=async selector=>{
    const point=await evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await tap(point.x,point.y);
  };
  await tapElement('#play-button');
  await until(()=>evaluate("!document.querySelector('#hud').classList.contains('hidden')"),'avvio mobile');
  assert.equal(await evaluate(metricsAligned),true,'Indicatori allineati su mobile');
  assert.equal(await evaluate(metricsSeparated),true,'Distanza, valori e spinta separati su mobile');
  await tap(195,430);
  await until(()=>evaluate("document.querySelector('#action-button').classList.contains('hidden')"),'lancio touch');
  assert.equal(await evaluate("document.querySelector('#energy-bar').style.width"),'100%','Il lancio non deve attivare un flap');
  await tap(195,430);
  await until(()=>evaluate("parseFloat(document.querySelector('#energy-bar').style.width) < 100"),'flap touch');
  await tapElement('#pause-button');
  await until(()=>evaluate("document.querySelector('#pause-screen').classList.contains('visible')"),'pausa touch');
  await tapElement('#resume-button');
  await until(()=>evaluate("!document.querySelector('#pause-screen').classList.contains('visible')"),'ripresa touch');
  await send('Emulation.setDeviceMetricsOverride',{width:1024,height:768,deviceScaleFactor:2,mobile:true});
  await delay(250);
  const energyBefore=await evaluate("parseFloat(document.querySelector('#energy-bar').style.width)");
  await tap(512,384);
  await until(()=>evaluate(`parseFloat(document.querySelector('#energy-bar').style.width) < ${energyBefore}`),'flap tablet');
  assert.deepEqual(await evaluate('window.__csp'),[],'Violazioni CSP mobile');
  assert.deepEqual(failedResponses,[],'Risposte HTTP di errore mobile');
  assert.deepEqual(unexpectedRequests(),[],'Richieste non previste mobile');
  // Storage restrictions must not prevent the menu from loading.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:
    "window.__storageBlockedTest=true;Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError')}});"});
  await send('Page.reload');
  await until(()=>evaluate("window.__storageBlockedTest && document.querySelector('#achievement-list')?.children.length > 0"),'storage bloccato');
  assert.deepEqual(await evaluate('window.__csp'),[]);
  assert.deepEqual(exceptions,[]);
  // Every audio file must finish loading before the menu can be used.
  const stalledScript=await send('Page.addScriptToEvaluateOnNewDocument',{source:
    "window.__audioStalledTest=true;const originalFetch=window.fetch;window.fetch=(url,...args)=>String(url).includes('marza-hit')?new Promise(resolve=>{window.__releaseAudio=()=>originalFetch(url,...args).then(resolve)}):originalFetch(url,...args);"});
  await send('Page.reload');
  await until(()=>evaluate("window.__audioStalledTest && document.querySelector('#achievement-list')?.children.length > 0"),'menu con audio bloccato');
  assert.equal(await evaluate("document.querySelector('#loading-screen').classList.contains('visible')"),true,'Banner durante il caricamento');
  assert.equal(await evaluate("document.querySelector('#home').classList.contains('visible')"),false,'Menu bloccato fino al caricamento');
  await until(()=>evaluate("typeof window.__releaseAudio==='function'"),'richiesta audio sospesa');
  await evaluate('window.__releaseAudio();true');
  await until(()=>evaluate("document.querySelector('#home').classList.contains('visible')"),'caricamento completato');
  await tapElement('#play-button');
  await until(()=>evaluate("!document.querySelector('#hud').classList.contains('hidden')"),'avvio dopo precaricamento');
  await tap(512,384);
  await until(()=>evaluate("document.querySelector('#action-button').classList.contains('hidden')"),'lancio dopo precaricamento');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:stalledScript.identifier});
  // Preloading must work even when the browser denies automatic playback.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:
    "window.__playDeniedTest=true;AudioContext.prototype.resume=()=>new Promise(()=>{});"});
  await send('Page.reload');
  await until(()=>evaluate("window.__playDeniedTest && document.querySelector('#home')?.classList.contains('visible')"),'menu con autoplay bloccato');
  assert.equal(await evaluate("!!document.querySelector('#enable-background')"),false,'Nessun pulsante di attivazione');
  await tapElement('#play-button');
  await until(()=>evaluate("!document.querySelector('#hud').classList.contains('hidden')"),'partita con musica precaricata e autoplay bloccato');
  // A modified bundle must not execute even when served from the same origin.
  tamperScript=true;
  await send('Page.navigate',{url:origin+'/itacannon/?integrity-test=1'});
  await until(()=>evaluate("location.search==='?integrity-test=1' && document.readyState==='complete'"),'verifica integrità');
  assert.equal(await evaluate("window.__tampered===true"),false,'Bundle alterato bloccato');
  assert.equal(await evaluate("document.querySelector('#home').classList.contains('visible')"),false,'Bundle alterato non inizializza il gioco');
  console.log('Test desktop e touch mobile superati, nessuna richiesta esterna o violazione CSP.');
}catch(error){
  console.error(error);throw error;
}finally{
  socket?.close();browser.kill();server.close();
  await new Promise(resolve=>{if(browser.exitCode!==null)resolve();else{browser.once('exit',resolve);setTimeout(resolve,3000).unref();}});
  if(profile.startsWith(resolve(tmpdir(),'itacannon-browser-')))try{rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch{}
}
