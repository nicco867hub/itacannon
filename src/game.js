import { CREATORS, ZONES } from './creators.js';
import { safeStorage, boundedNumber } from './storage.js';

export const CANNON_MUZZLE_OFFSET=1.94;
export const BURGER_BITE_PHASES=[.28,.53,.78];
export const LEMON_SCENE_SECONDS=3;
export const POOP_SCENE_SECONDS=1.95;
export const CREATOR_EXIT_SECONDS=.9;
export const CREATOR_EXIT_HEIGHT=62;
export function smoothTransition(t){
  t=clamp(t,0,1);
  return t*t*t*(t*(t*6-15)+10);
}
export function creatorExitLift(age){
  return CREATOR_EXIT_HEIGHT*smoothTransition(age/CREATOR_EXIT_SECONDS);
}
const PHYSICS_STEP=1/120;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const randomBetween=(min,max)=>min+Math.random()*(max-min);
const ITEM_TYPES=['burger','spring','poop','disco','lemon'];
export const LION_SPAWN_CHANCE=.018;
const MAX_FLAPS_PER_LAUNCH=8;
const FLAP_COST=100/MAX_FLAPS_PER_LAUNCH;
const FLAP_REGEN_SECONDS=4;
const FLAP_STROKE_SECONDS=.34;
export const REGENERATED_FLAP_BOOST=1.8;

export class GameModel {
  constructor() {
    this.best=Math.floor(boundedNumber(safeStorage.getItem('itacannon-best'),0,0,1e12));
    this.reset();
  }
  reset() {
    this.state='aim'; this.stateBeforePause=null;this.elapsed=0; this.totalTime=0; this.accumulator=0;
    this.angle=38; this.power=.5; this.phaseClock=0;
    this.cannonX=-2.3;
    this.player={x:-.3,y:2.2,z:0,vx:0,vy:0,vz:0,rotation:0,spin:0};
    this.groundContacts=0;this.lastGroundImpactAt=-Infinity;
    this.maxShots=3;this.shotsUsed=0;this.rearmProgress=0;this.rearmDuration=0;this.rearmTo=null;this.rearmFromCannonX=this.cannonX-14;
    this.specialProgress=0;this.specialDuration=0;this.discoRemaining=0;this.lionRemaining=0;
    this.lionBouncePending=false;
    this.departingCreators=[];this.departingItems=[];this.departureStartedAt=-Infinity;this.departureType=null;this.departureX=0;this.departureFinal=false;
    this.energy=100; this.boostedFlaps=0; this.flapRegenProgress=0; this.flap=0;this.flapStroke=-1;this.flapStrokeQueued=false;
    this.distance=0;this.previousDistance=0; this.bounces=0; this.score=0; this.combo=0; this.maxCombo=0;
    this.creatorHits=0; this.creatorEvents=[]; this.newRecord=false;
    this.items=[];this.creators=CREATORS.map(profile=>({profile,x:0,y:1.19,z:0,hit:false}));this.creatorSpawnIndex=0;
    this.positionCreators();
    this.positionItems();
  }
  action() {
    if(this.state==='aim'){this.launch();return 'launch';}
    if(this.state==='flight'){return this.pulse();}
    return '';
  }
  launch() {
    const a=this.angle*Math.PI/180, speed=28+this.power*17;
    this.player.x=this.cannonX+.03+Math.cos(a)*CANNON_MUZZLE_OFFSET; this.player.y=.14+1.25+Math.sin(a)*CANNON_MUZZLE_OFFSET;
    this.player.vx=Math.cos(a)*speed; this.player.vy=Math.sin(a)*speed;
    this.player.rotation=a; this.player.spin=0; this.launchAngle=a;
    this.groundContacts=0;this.lionBouncePending=false;this.lastGroundImpactAt=-Infinity;
    this.state='flight'; this.elapsed=0;this.flap=0;this.flapStroke=-1;this.flapStrokeQueued=false; this.energy=100;this.boostedFlaps=0;this.flapRegenProgress=0;this.shotsUsed++;
    this.accumulator=0;
  }
  pulse() {
    if(this.energy<FLAP_COST)return false;
    const boost=this.boostedFlaps>0?REGENERATED_FLAP_BOOST:1;
    if(this.boostedFlaps>0)this.boostedFlaps--;
    this.player.vy+=2.1*boost; this.player.vx+=2.55*boost; this.energy=Math.max(0,this.energy-FLAP_COST); this.flap=boost;
    if(this.flapStroke<0)this.flapStroke=0;
    else this.flapStrokeQueued=true;
    return true;
  }
  flapRegenSeconds(){return FLAP_REGEN_SECONDS;}
  restoreFlaps(count){
    const available=Math.max(0,Math.floor((100-this.energy+1e-8)/FLAP_COST));
    const restored=Math.min(count,available);
    this.energy=Math.min(100,this.energy+restored*FLAP_COST);
    this.boostedFlaps=Math.min(MAX_FLAPS_PER_LAUNCH,this.boostedFlaps+restored);
    if(this.energy===100)this.flapRegenProgress=0;
    return restored;
  }
  pause(){
    if(this.state==='paused'){this.state=this.stateBeforePause;this.stateBeforePause=null;return true;}
    if(['aim','flight','rearming','eating','poop','lemonScene'].includes(this.state)){
      this.stateBeforePause=this.state;this.state='paused';return true;
    }
    return false;
  }
  displayDistance(){
    if(this.state!=='flight')return this.distance;
    const alpha=clamp(this.accumulator/PHYSICS_STEP,0,1);
    return this.previousDistance+(this.distance-this.previousDistance)*alpha;
  }
  update(dt) {
    if(this.state==='paused')return;
    if(this.lionRemaining>0){
      this.lionRemaining=Math.max(0,this.lionRemaining-dt);
      if(this.lionRemaining===0)this.creatorEvents.push({type:'lionEnd',reason:'timeout'});
    }
    if(this.discoRemaining>0){
      this.discoRemaining=Math.max(0,this.discoRemaining-dt);
      if(this.discoRemaining===0)this.creatorEvents.push({type:'discoEnd',reason:'timeout'});
    }
    this.totalTime+=dt;
    if(this.state==='aim'){
      this.phaseClock+=dt;
      const wave=(Math.sin(this.phaseClock*2.35)+1)/2;
      this.angle=16+wave*36;this.power=.12+wave*.88;
      return;
    }
    if(this.state==='rearming'){
      this.rearmProgress=Math.min(1,this.rearmProgress+dt/this.rearmDuration);
      this.player.x=this.rearmTo.x;this.player.y=this.rearmTo.y;this.player.rotation=this.angle*Math.PI/180;
      if(this.rearmProgress>=1){
        this.state='aim';this.elapsed=0;this.accumulator=0;this.player={...this.player,x:-.3,y:2.2,vx:0,vy:0,vz:0,rotation:0,spin:0};
        this.creatorEvents.push({type:'ready'});
      }
      return;
    }
    if(this.state==='eating'||this.state==='poop'||this.state==='lemonScene'){
      const previousProgress=this.specialProgress;
      this.specialProgress=Math.min(1,this.specialProgress+dt/this.specialDuration);
      if(this.state==='eating'){
        for(const [index,at] of BURGER_BITE_PHASES.entries()){
          if(previousProgress<at&&this.specialProgress>=at)this.creatorEvents.push({type:'burgerBite',index});
        }
      }
      this.player.vx=0;this.player.vy=0;this.player.y=.76;this.player.rotation=0;
      if(this.specialProgress>=1){
        if(this.state==='eating')this.creatorEvents.push({type:'burgerEaten'});
        if(this.state==='lemonScene')this.creatorEvents.push({type:'lemonEnd'});
        this.beginRearm();
      }
      return;
    }
    if(this.state!=='flight')return;
    if(this.flapStroke>=0){
      this.flapStroke+=dt/FLAP_STROKE_SECONDS;
      if(this.flapStroke>=1){
        this.flapStroke=this.flapStrokeQueued?Math.min(1,this.flapStroke-1):-1;
        this.flapStrokeQueued=false;
      }
    }
    if(this.energy<100){
      this.flapRegenProgress+=dt/this.flapRegenSeconds();
      while(this.flapRegenProgress>=1&&this.energy<100){
        this.flapRegenProgress-=1;
        this.restoreFlaps(1);
      }
      if(this.energy===100)this.flapRegenProgress=0;
    }
    this.maintainCreatorStream();
    this.maintainItemStream();
    this.accumulator=Math.min(this.accumulator+Math.min(dt,.05),.12);
    const step=PHYSICS_STEP;
    while(this.accumulator>=step&&this.state==='flight'){this.integrate(step);this.accumulator-=step;}
    this.flap=Math.max(0,this.flap-dt*3.2);
  }
  integrate(dt) {
    const p=this.player;this.previousDistance=this.distance;this.elapsed+=dt;
    const zone=ZONES.reduce((prev,z)=>p.x>=z.start?z:prev,ZONES[0]);
    const wind=Math.sin(p.x*.018+this.elapsed*.7)*.34;
    p.vx+=wind*dt; p.vy-=9.6*dt;
    const drag=Math.pow(.997,dt*60); p.vx*=drag;p.vy*=drag;
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    const pathAngle=Math.atan2(p.vy,p.vx),turn=Math.atan2(Math.sin(pathAngle-p.rotation),Math.cos(pathAngle-p.rotation));
    p.rotation+=turn*(1-Math.exp(-dt*7));p.spin+=p.vx*dt*.2;
    this.distance=Math.max(this.distance,Math.max(0,(p.x+.3)*2));
    for(const c of this.creators){
      if(c.hit)continue;
      const dx=p.x-c.x,dy=p.y-c.y,dist=Math.hypot(dx,dy);
      if(dist<1.8&&Math.abs(p.z-c.z)<1.35){
        c.hit=true;c.hitAt=this.elapsed;c.hitAtTotal=this.totalTime;c.respawnAt=this.totalTime+.72;this.bounces++;this.combo++;this.maxCombo=Math.max(this.maxCombo,this.combo);this.creatorHits++;
        this.groundContacts=0;
        const nlen=Math.max(.001,dist),nx=dx/nlen,ny=dy/nlen;
        const dot=p.vx*nx+p.vy*ny, restitution=c.profile.bounce;
        if(dot<0){p.vx-=(1+restitution)*dot*nx;p.vy-=(1+restitution)*dot*ny;}
        const kick=c.profile.kick||{forward:3,lift:6};
        p.vx=Math.max(22,p.vx)+kick.forward*1.55;
        p.vy=Math.max(2.2,Math.max(0,p.vy)*.24+kick.lift*.42);
        const comboBoost=Math.max(0,Math.min(4,this.combo-1));
        if(comboBoost){p.vx+=comboBoost*2.1;p.vy+=comboBoost*.65;}
        p.vy=Math.min(15,p.vy);
        p.x+=nx*.3;p.y+=ny*.3;
        this.score+=250+this.combo*90+comboBoost*150;this.creatorEvents.push({type:'creator',creator:c.profile,x:c.x,y:c.y,combo:this.combo,comboBoost});
      }
    }
    for(const item of this.items){
      if(item.used)continue;
      const dx=p.x-item.x,dy=p.y-item.y;
      const pickupRadius=item.type==='lemon' ? .95 : item.type==='lion'?1.75:['burger','poop'].includes(item.type)?1.35:1.55;
      const depthRadius=item.type==='lemon' ? .85 : 1.35;
      if(Math.abs(p.z-item.z)<depthRadius&&Math.hypot(dx,dy)<pickupRadius&&p.y<2.5){
        item.used=true;item.hitAtTotal=this.totalTime;
        if(item.type!=='disco')this.stopDiscoEffect('collision');
        if(item.type!=='lion')this.stopLionMusic('collision');
        if(item.type==='spring'){
          p.vy=Math.max(p.vy,13.5);p.vx=Math.max(20,p.vx)+8;p.y=Math.max(p.y,1.05);this.groundContacts=0;this.bounces++;this.combo=0;
          this.score+=350;this.creatorEvents.push({type:'item',item:item.type,x:item.x,y:1.05});
        }else if(item.type==='disco'){
          p.vx=Math.max(52,p.vx+22);p.vy=Math.min(19,Math.max(15,Math.max(0,p.vy)*.38+13));
          p.y=Math.max(p.y,1.15);this.groundContacts=0;this.bounces++;this.discoRemaining=30;
          this.score+=450;this.creatorEvents.push({type:'item',item:item.type,x:item.x,y:1.05});
        }else if(item.type==='lion'){
          p.vx=Math.max(270,p.vx+220);p.vy=Math.max(70,Math.min(82,Math.max(0,p.vy)+68));
          p.y=Math.max(p.y,1.15);this.groundContacts=0;this.lionBouncePending=true;this.bounces++;
          this.lionRemaining=30;this.score+=5000;
          this.creatorEvents.push({type:'item',item:item.type,x:item.x,y:1.05,bonus:5000});
        }else{
          this.state=item.type==='burger'?'eating':item.type==='lemon'?'lemonScene':'poop';
          this.specialProgress=0;this.specialDuration=item.type==='lemon'?LEMON_SCENE_SECONDS:item.type==='burger'?2.15:POOP_SCENE_SECONDS;
          p.x=item.x;p.y=.76;p.vx=0;p.vy=0;p.rotation=0;this.combo=0;
          this.creatorEvents.push({type:'item',item:item.type,x:item.x,y:.9});
          return;
        }
      }
    }
    if(p.y<.76&&p.vy<0){
      const impact=Math.abs(p.vy),lionLanding=this.lionBouncePending;
      if(impact>=.9&&this.elapsed-this.lastGroundImpactAt>=.08){
        this.creatorEvents.push({type:'groundImpact',impact,slide:Math.abs(p.vx)});
        this.lastGroundImpactAt=this.elapsed;
      }
      p.y=.76;p.vy=lionLanding?Math.min(28,impact*.58):impact*.22;p.vx*=lionLanding ? .94 : .82;
      this.lionBouncePending=false;this.groundContacts++;this.combo=0;
      if(this.groundContacts>=3&&Math.abs(p.vy)<1.2&&Math.abs(p.vx)<4.2)this.endFlight();
    }
    this.score=Math.max(this.score,Math.floor(this.distance*1.15+this.elapsed*12+this.bounces*90));
    if(p.y<-2)this.endFlight();
  }
  positionCreators(startX=this.cannonX+18){
    let creatorX=startX;
    for(const c of this.creators){
      const phase=this.creatorSpawnIndex%8;
      creatorX+=phase===3||phase===4?randomBetween(5.4,7.2):randomBetween(10.5,18.5);this.creatorSpawnIndex++;
      if(this.items?.length)creatorX=this.findCreatorX(creatorX,true);
      c.x=creatorX;c.y=1.19;c.z=0;c.hit=false;c.hitAt=null;c.hitAtTotal=null;c.respawnAt=0;
    }
    this.nextCreatorX=creatorX;
  }
  nextCreatorGap(){
    const phase=this.creatorSpawnIndex%8;this.creatorSpawnIndex++;
    return phase===3||phase===4?randomBetween(5.4,7.2):randomBetween(10.5,18.5);
  }
  findCreatorX(startX,collectedOnly=false){
    let x=startX,tries=0;
    while(tries++<40&&(this.items||[]).some(item=>(!collectedOnly||(item.used&&item.x>=this.player.x-12))&&Math.abs(item.x-x)<5.4))x+=this.nextCreatorGap();
    return x;
  }
  maintainCreatorStream(){
    const p=this.player;
    for(const c of this.creators){
      const respawnReady=c.hit&&this.totalTime>=c.respawnAt;
      const passed=!c.hit&&c.x<p.x-12;
      if(respawnReady||passed){
        this.nextCreatorX=this.findCreatorX(Math.max(this.nextCreatorX,p.x+12)+this.nextCreatorGap());
        c.x=this.nextCreatorX;c.y=1.19;c.z=0;c.hit=false;c.hitAt=null;c.hitAtTotal=null;c.respawnAt=0;
      }
    }
  }
  pickItemType(previous=null){
    if(previous!=='lion'&&Math.random()<LION_SPAWN_CHANCE)return 'lion';
    const choices=ITEM_TYPES.filter(type=>type!==previous);
    const weights=choices.map(type=>type==='disco' ? .18 : type==='lemon' ? .5 : 1);
    let roll=Math.random()*weights.reduce((sum,w)=>sum+w,0);
    for(let i=0;i<choices.length;i++){roll-=weights[i];if(roll<0)return choices[i];}
    return choices[choices.length-1];
  }
  itemPositionClear(x,ignoreItem=null){
    return !this.creators.some(c=>Math.abs(c.x-x)<5.4)
      &&!(this.items||[]).some(item=>item!==ignoreItem&&Math.abs(item.x-x)<9.5);
  }
  findItemX(startX,ignoreItem=null){
    let x=startX,tries=0;
    while(tries++<50&&!this.itemPositionClear(x,ignoreItem))x+=randomBetween(5.5,8.5);
    return x;
  }
  positionItems(startX=this.cannonX+13){
    const order=ITEM_TYPES.filter(type=>type!=='disco');
    for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
    const retained=(this.items||[]).filter(item=>item.used&&!['burger','lemon'].includes(item.type)&&item.x>=this.player.x-12&&item.x>=this.cannonX+9);
    this.items=retained;
    const newItemCount=Math.max(0,10-retained.length);
    let previous=null;
    this.nextItemX=startX;this.items=Array.from({length:newItemCount},(_,i)=>{
      const x=this.findItemX(this.nextItemX+randomBetween(18,30));
      this.nextItemX=x;
      const type=i<order.length?order[i]:this.pickItemType(previous);
      previous=type;
      return {type,x,y:.82,z:.65,used:false};
    });
    this.items=[...retained,...this.items];
  }
  maintainItemStream(){
    const p=this.player;
    for(const item of this.items)if(item.x<p.x-12){
      const x=this.findItemX(Math.max(this.nextItemX,p.x+16)+randomBetween(19,34),item);
      this.nextItemX=x;item.x=x;item.type=this.pickItemType(item.type);item.y=.82;item.z=.65;item.used=false;
    }
  }
  endFlight(){
    if(this.state!=='flight')return;
    this.beginRearm();
  }
  stopDiscoEffect(reason='stopped'){
    if(this.discoRemaining<=0)return;
    this.discoRemaining=0;this.creatorEvents.push({type:'discoEnd',reason});
  }
  stopLionMusic(reason='stopped'){
    if(this.lionRemaining<=0)return;
    this.lionRemaining=0;this.creatorEvents.push({type:'lionEnd',reason});
  }
  beginRearm(){
    this.stopDiscoEffect('stopped');
    this.stopLionMusic('stopped');
    this.departureType=this.state;this.departureX=this.player.x;this.departureStartedAt=this.totalTime;this.departureFinal=this.shotsUsed>=this.maxShots;
    this.departingCreators=this.creators.map(c=>Math.abs(c.x-this.departureX)<48?{...c}:null);
    this.departingItems=this.items.map(item=>Math.abs(item.x-this.departureX)<48?{...item}:null);
    if(this.shotsUsed>=this.maxShots){this.finish();return;}
    const a=this.angle*Math.PI/180;
    this.cannonX=this.player.x-.03-Math.cos(a)*CANNON_MUZZLE_OFFSET;
    const target={x:this.cannonX+.03+Math.cos(a)*CANNON_MUZZLE_OFFSET,y:.14+1.25+Math.sin(a)*CANNON_MUZZLE_OFFSET};
    const distance=Math.hypot(this.player.x-target.x,this.player.y-target.y);
    this.rearmTo=target;
    this.rearmFromCannonX=this.cannonX-14;
    this.rearmProgress=0;this.rearmDuration=clamp(1.35+distance/70,1.55,2.45);
    this.player.x=target.x;this.player.y=target.y;this.player.rotation=a;
    this.positionCreators(this.cannonX+18);this.combo=0;
    this.positionItems(this.cannonX+13);
    this.player.vx=0;this.player.vy=0;this.state='rearming';
    this.creatorEvents.push({type:'rearm'});
  }
  finish() {
    if(this.state==='over')return;
    this.stopDiscoEffect('stopped');
    this.stopLionMusic('stopped');
    this.state='over';
    const meters=Math.floor(this.distance);
    this.newRecord=meters>this.best;
    if(this.newRecord){this.best=meters;safeStorage.setItem('itacannon-best',String(meters));}
  }
}


