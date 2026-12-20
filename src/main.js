import { GameModel, REGENERATED_FLAP_BOOST, LEMON_SCENE_SECONDS } from './game.js';
import { WorldView } from './scene.js';
import { CREATORS } from './creators.js';
import { AudioManager } from './audio.js';
import { ACHIEVEMENTS, AchievementManager } from './achievements.js';

const $=id=>document.getElementById(id);
const game=new GameModel(),audio=new AudioManager(),achievements=new AchievementManager();
audio.primeJazz();audio.primeLion();
const world=new WorldView($('scene'));
let screen='home',lastState=game.state,toastTimer=0,spaceLock=false,launching=false;
const screens={home:$('home'),achievements:$('achievements-screen'),news:$('news-screen'),characters:$('character-screen'),settings:$('settings-screen'),credits:$('credits-screen'),loading:$('loading-screen'),pause:$('pause-screen'),over:$('end-screen')};
function element(tag,className='',text=''){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text)node.textContent=text;
  return node;
}
function achievementStar(){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  path.setAttribute('d','M12 2C13.3 8.3 15.7 10.7 22 12C15.7 13.3 13.3 15.7 12 22C10.7 15.7 8.3 13.3 2 12C8.3 10.7 10.7 8.3 12 2Z');
  svg.append(path);return svg;
}
function setUnitValue(id,value,tag,unit){
  $(''+id).replaceChildren(document.createTextNode(String(value)),element(tag,'',unit));
}
const achievementQueue=[];let achievementTimer=0;
let comboTimer=0;
const comboColors=['#55dcff','#6bf6a2','#d3f36b','#ffd166','#ff9a57','#ff648c','#e381ff','#a18bff','#63a8ff'];
function hideCombo(){
  clearTimeout(comboTimer);comboTimer=0;
  const panel=$('combo-indicator');
  panel.classList.remove('is-visible','combo-pop');panel.setAttribute('aria-hidden','true');
}
function showCombo(count){
  if(count<2)return;
  const panel=$('combo-indicator');
  const color=comboColors[count-2]||'hsl('+Math.round((count*137.508)%360)+' 85% 70%)';
  panel.style.setProperty('--combo-color',color);
  $('combo-count').textContent='×'+count;
  panel.classList.remove('combo-pop');
  void panel.offsetWidth;
  panel.classList.add('is-visible','combo-pop');panel.setAttribute('aria-hidden','false');
  clearTimeout(comboTimer);comboTimer=setTimeout(hideCombo,1050);
}

function renderAchievements(){
  $('achievement-count').textContent=achievements.unlocked.size+' / '+ACHIEVEMENTS.length+' sbloccati';
  $('achievement-list').replaceChildren(...ACHIEVEMENTS.map(item=>{
    const unlocked=achievements.unlocked.has(item.id);
    const card=element('article','achievement-card '+(unlocked?'unlocked':'locked'));
    const symbol=element('span','achievement-symbol');symbol.setAttribute('aria-hidden','true');
    if(unlocked)symbol.append(achievementStar());else symbol.textContent='◇';
    const copy=element('div');copy.append(element('h3','',item.name),element('p','',item.description));
    card.append(symbol,copy,element('small','',unlocked?'Sbloccato':'Da sbloccare'));return card;
  }));
}
function queueAchievements(items){
  if(!items.length)return;
  achievementQueue.push(...items);renderAchievements();pumpAchievementBanner();
}
function pumpAchievementBanner(){
  if(achievementTimer||!achievementQueue.length||!['playing','over'].includes(screen))return;
  const banner=$('achievement-banner');$('achievement-banner-name').textContent=achievementQueue.shift().name;
  banner.classList.add('show');
  audio.achievementUnlocked();
  achievementTimer=setTimeout(()=>{
    banner.classList.remove('show');
    achievementTimer=setTimeout(()=>{achievementTimer=0;pumpAchievementBanner();},260);
  },3400);
}

$('creator-grid').replaceChildren(...CREATORS.map((creator,index)=>{
  const card=element('div','creator-card');card.style.setProperty('--card-color',creator.color);
  const copy=element('span');copy.append(element('b','',creator.name),element('small','',creator.look.summary));
  card.append(element('span','creator-swatch'),copy,element('i','card-index',String(index+1).padStart(2,'0')));
  return card;
}));

function updateTopButtons(){
  const playing=screen==='playing';$('pause-button').classList.toggle('hidden',!playing);
}
function updateAudioButtons(){
  const music=$('music-toggle'),sound=$('sound-toggle');
  music.setAttribute('aria-pressed',String(audio.backgroundEnabled));
  music.setAttribute('aria-label',(audio.backgroundEnabled?'Disattiva':'Attiva')+' musica di sottofondo');
  music.title=music.getAttribute('aria-label');
  sound.setAttribute('aria-pressed',String(audio.enabled));
  sound.title=audio.enabled?'Disattiva gli effetti sonori':'Attiva gli effetti sonori';
  sound.setAttribute('aria-label',sound.title);
}

function showScreen(name){
  screen=name;
  $('game').classList.toggle('is-playing',name==='playing');
  for(const [key,element] of Object.entries(screens))element.classList.toggle('visible',key===name);
  updateTopButtons();
  $('hud').classList.toggle('hidden',!['playing','pause','over'].includes(name));
  $('action-button').classList.toggle('hidden',name!=='playing'||game.state==='flight');
  if(name!=='playing')hideCombo();
  if(name==='home'){audio.stopSpecialMusic();world.stopDiscoEffects(true);world.setPreview();updateAudioPrompt();}
}
function updateAudioPrompt(){
  $('audio-start-prompt').classList.toggle('hidden',!audio.backgroundEnabled||audio.backgroundPlaying());
}
async function startGame(){
  if(launching)return;
  launching=true;
  if(['home','characters'].includes(screen)&&audio.backgroundEnabled){
    const ready=await audio.waitForBackground();
    if(!ready){
      launching=false;showScreen('home');updateAudioPrompt();
      notify('Attiva la musica o disattivala dal pulsante in alto');return;
    }
  }
  audio.stopSpecialMusic();game.reset();world.resetEnvironment(true);screen='loading';$('game').classList.remove('is-playing');updateTopButtons();
  queueAchievements(achievements.startRun());
  for(const el of Object.values(screens))el.classList.remove('visible');
  screens.loading.classList.add('visible');
  $('load-progress').style.width='0%';$('load-count').textContent='0 / 7 AUDIO';
  let audioWaitTimer;
  try{
    const loadingAudio=audio.init((loaded,total)=>{
      if(screen!=='loading')return;
      $('load-progress').style.width=(loaded/total*100)+'%';$('load-count').textContent=loaded+' / '+total+' AUDIO';
    });
    // Audio can continue loading during play, even on a slow connection.
    await Promise.race([loadingAudio,new Promise(resolve=>{audioWaitTimer=setTimeout(resolve,1500);})]);
    void loadingAudio.catch(()=>{});
  }catch{notify('Avvio in modalità audio ridotta');}
  finally{clearTimeout(audioWaitTimer);}
  screen='playing';
  $('game').classList.add('is-playing');
  updateTopButtons();
  for(const el of Object.values(screens))el.classList.remove('visible');
  $('hud').classList.remove('hidden');$('action-button').classList.remove('hidden');hideCombo();
  $('action-button').textContent='SPARA';const kbd=document.createElement('kbd');kbd.textContent='SPACE';$('action-button').append(kbd);
  game.angle=38;launching=false;updateHud();
  pumpAchievementBanner();
}
function openPanel(name){showScreen(name);}
function notify(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),1250);}
const distanceFormat=new Intl.NumberFormat('it-IT',{maximumFractionDigits:0});
let lastDistanceMeters=-1;
function updateDistance(){
  const meters=Math.floor(game.displayDistance());
  if(meters===lastDistanceMeters)return;
  lastDistanceMeters=meters;$('distance').firstChild.nodeValue=distanceFormat.format(meters);
}
function updateHud(){
  updateDistance();
  setUnitValue('speed',Math.round(Math.hypot(game.player.vx,game.player.vy)*3.6)+' ','i','km/h');
  $('bounces').textContent=game.bounces;$('attempts').textContent=Math.max(0,game.maxShots-game.shotsUsed);$('score').textContent=Math.floor(game.score).toLocaleString('it-IT');
  $('hud-best').textContent=game.best+' m';setUnitValue('menu-best',game.best+' ','em','m');
  $('energy-bar').style.width=game.energy+'%';
  $('energy-label').textContent=game.combo>1?'SPINTA · ×'+game.combo:'SPINTA';
  $('boosted-flaps').classList.toggle('hidden',game.boostedFlaps===0);
  const flapBonus=Math.round((REGENERATED_FLAP_BOOST-1)*100);
  $('boosted-flaps').textContent='BONUS +'+flapBonus+'% · '+game.boostedFlaps;
  $('energy-wrap').classList.toggle('has-boost',game.boostedFlaps>0);
  $('energy-wrap').title='Un flap ogni '+game.flapRegenSeconds().toFixed(1)+' secondi. I flap recuperati danno il '+flapBonus+'% di spinta in più.';
  if(game.state==='aim')$('action-button').firstChild.textContent='SPARA';
}
function doAction(event){
  if(!event?.isTrusted)return;
  if(screen==='home'){startGame();return;}
  if(screen!=='playing')return;
  audio.recoverPlayback();const result=game.action();
  if(result==='launch'){
    audio.launch();$('action-button').classList.add('hidden');hideCombo();
    notify(matchMedia('(any-pointer: coarse)').matches?'LANCIO! TOCCA PER LA SPINTA':'LANCIO! SPAZIO O CLIC PER LA SPINTA');
  }
  if(result===true)audio.flap();
  updateHud();
}
function togglePause(){
  if(screen==='playing'&&game.pause()){
    game.stopLionMusic('paused');game.stopDiscoEffect('paused');audio.stopSpecialMusic();world.stopDiscoEffects(true);showScreen('pause');
  }else if(screen==='pause'&&game.state==='paused'&&game.pause()){
    if(game.state==='lemonScene')audio.playLemonTrack();
    showScreen('playing');
  }
}
function showEnd(){
  $('final-distance').textContent=Math.floor(game.distance).toLocaleString('it-IT');
  $('final-bounces').textContent=game.bounces;$('final-creators').textContent=game.creatorHits;$('final-score').textContent=Math.floor(game.score).toLocaleString('it-IT');
  $('new-record').classList.toggle('hidden',!game.newRecord);$('end-title').textContent=game.newRecord?'Nuovo record!':'Tre lanci esauriti';
  $('hud').classList.add('hidden');showScreen('over');audio.stopSpecialMusic();world.stopDiscoEffects(true);audio.end();
}
function drainEvents(){
  for(const event of game.creatorEvents.splice(0)){
    queueAchievements(achievements.onEvent(event));
    if(event.type==='burgerBite')audio.burgerCrunch(event.index);
    if(event.type==='creator'){
      world.clearParticlesNear(event.x,event.y);
      audio.creatorHit(event.creator.slug);
      audio.comboChime(event.combo);
      const combo=event.combo||1;
      if(combo>1)showCombo(combo);
      else notify('RIMBALZO · '+event.creator.name);
    }
    if(event.type==='item'){
      if(event.item==='burger'){world.burst(event.x,event.y,'#f1bc58');notify('HAMBURGER · LO DIVORA');}
      if(event.item==='spring'){world.burst(event.x,event.y,'#ffca58');audio.springBoing();notify('MOLLA · SUPER SALTO!');}
      if(event.item==='poop'){world.poopSplash(event.x);audio.poopSplat();notify('CUMULO DI CACCA · BLOCCATO NELLO SCHIZZO');}
      if(event.item==='disco'){world.burst(event.x,event.y,'#ff54c8');audio.playDiscoTrack();notify('DISCOTECA · MUSICA E LUCI PER 30 SECONDI');}
      if(event.item==='lion'){world.burst(event.x,event.y,'#ffd267');audio.playLionTrack();notify('IL LEONE · SUPER RIMBALZO · +5.000 PUNTI');}
      if(event.item==='lemon'){world.burst(event.x,event.y,'#f4d637');audio.playLemonTrack();notify('LIMONE · PAUSA DI '+LEMON_SCENE_SECONDS+' SECONDI');}
    }
    if(event.type==='discoEnd'){audio.stopDiscoTrack();world.stopDiscoEffects(true);}
    if(event.type==='lionEnd')audio.stopLionTrack(event.reason!=='timeout');
    if(event.type==='lemonEnd')audio.stopLemonTrack();
    if(event.type==='rearm')notify('ATTERRAGGIO · RIENTRO NEL CANNONE');
    if(event.type==='ready')notify('CANNONE PRONTO · '+(game.maxShots-game.shotsUsed)+' LANCI RIMASTI');
  }
}
function actOnKey(event){
  if(event.defaultPrevented||event.isComposing)return;
  if(event.code==='Space'){
    if(event.repeat){event.preventDefault();return;}
    if(event.target instanceof Element&&event.target.closest('button,a,input,select,textarea,[contenteditable]'))return;
    event.preventDefault();if(spaceLock)return;spaceLock=true;doAction(event);
  }
  if(event.code==='Escape'){event.preventDefault();if(screen==='playing'||screen==='pause')togglePause();else if(['characters','settings','credits','achievements','news'].includes(screen))showScreen('home');}
  if(event.code==='KeyR'&&screen==='over'&&game.state==='over')startGame();
}
window.addEventListener('pointerdown',()=>audio.recoverPlayback());
window.addEventListener('pointerup',event=>{if(event.pointerType==='touch')audio.recoverPlayback();});
window.addEventListener('keydown',()=>audio.recoverPlayback());
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)audio.stopLaunchSound();
  else if(audio.initializing)audio.recoverPlayback();
});
window.addEventListener('pageshow',()=>{if(audio.initializing)audio.recoverPlayback();});
setTimeout(updateAudioPrompt,800);
setInterval(()=>{if(!document.hidden){audio.maintainPlayback();updateAudioPrompt();}},2000);
window.addEventListener('keydown',actOnKey);window.addEventListener('keyup',e=>{if(e.code==='Space')spaceLock=false;});
window.addEventListener('blur',()=>{spaceLock=false;});
$('play-button').addEventListener('click',startGame);$('roster-play').addEventListener('click',startGame);$('action-button').addEventListener('click',doAction);
$('game').addEventListener('pointerdown',event=>{
  if(screen!=='playing'||!event.isPrimary||event.button!==0)return;
  if(!(event.target instanceof Element)||event.target.closest('button,a,input,select,textarea,[contenteditable],.panel-screen,.modal-screen'))return;
  if(event.pointerType==='touch'&&event.cancelable)event.preventDefault();
  doAction(event);
},{passive:false});
document.querySelectorAll('[data-panel]').forEach(button=>button.addEventListener('click',()=>openPanel(button.dataset.panel)));
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>showScreen('home')));
$('pause-button').addEventListener('click',togglePause);$('resume-button').addEventListener('click',togglePause);
$('restart-button').addEventListener('click',startGame);
$('quit-button').addEventListener('click',()=>{game.reset();showScreen('home');});
$('replay-button').addEventListener('click',startGame);$('menu-button').addEventListener('click',()=>{game.reset();showScreen('home');});
$('sound-toggle').addEventListener('click',()=>{audio.toggle();audio.recoverPlayback();updateAudioButtons();});
$('music-toggle').addEventListener('click',()=>{audio.toggleBackground();updateAudioButtons();updateAudioPrompt();});
$('enable-background').addEventListener('click',async()=>{
  const ready=await audio.waitForBackground();updateAudioPrompt();
  if(!ready)notify('Audio bloccato dal browser. Controlla le autorizzazioni o disattiva la musica.');
});
const slider=$('volume-slider');slider.value=Math.round(audio.volume*100);$('volume-value').textContent=slider.value+'%';slider.addEventListener('input',()=>{audio.setVolume(Number(slider.value)/100);$('volume-value').textContent=slider.value+'%';});

let prev=performance.now(),nextHudUpdate=0;
document.addEventListener('visibilitychange',()=>{prev=performance.now();world.quality.reset();});
function frame(now){
  const rawDt=(now-prev)/1000,dt=Math.min(.05,Math.max(0,rawDt));prev=now;
  if(document.hidden){requestAnimationFrame(frame);return;}
  world.observeFrame(rawDt);
  game.update(dt);drainEvents();
  if(screen==='playing'||screen==='pause')updateDistance();
  if((screen!=='playing'||game.state!=='flight')&&audio.launchSources.size)audio.stopLaunchSound();
  if(screen==='playing')queueAchievements(achievements.checkDistance(game.distance));
  pumpAchievementBanner();
  if((screen==='playing'||screen==='pause')&&now>=nextHudUpdate){updateHud();nextHudUpdate=now+100;}
  if(game.state==='over'&&lastState!=='over')showEnd();
  if(screen==='playing'){
    const aiming=game.state==='aim',flying=game.state==='flight';
    $('action-button').classList.toggle('hidden',!aiming);
    if((!flying||game.combo<2)&&comboTimer)hideCombo();
  }
  const mode=screen==='playing'||screen==='pause'||screen==='over'?'game':screen==='characters'?'gallery':'menu';
  world.update(game,dt,mode);world.updateParticles(dt);
  lastState=game.state;requestAnimationFrame(frame);
}
renderAchievements();updateAudioButtons();showScreen('home');world.setPreview();requestAnimationFrame(frame);

