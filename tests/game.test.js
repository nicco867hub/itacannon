import test from 'node:test';
import assert from 'node:assert/strict';
import { GameModel, LEMON_SCENE_SECONDS, POOP_SCENE_SECONDS, CREATOR_EXIT_SECONDS, CREATOR_EXIT_HEIGHT, creatorExitLift, smoothTransition, LION_SPAWN_CHANCE } from '../src/game.js';

function pickupStep(type,position,velocity=0){
  const game=new GameModel();
  game.state='flight';game.creators=[];game.items=[{type,x:0,y:.82,z:.65,used:false}];
  Object.assign(game.player,{x:0,y:.76,z:0,vx:velocity,vy:0,...position});
  game.integrate(1/120);
  return {used:game.items[0].used,state:game.state,events:game.creatorEvents};
}

for(const [type,state] of [['burger','eating'],['poop','poop'],['lemon','lemonScene']]){
  test(type+' activates at the restored pickup radius',()=>{
    for(const position of [{},{x:.85},{z:.1}]){
      const hit=pickupStep(type,position);
      assert.equal(hit.used,true);assert.equal(hit.state,state);
      assert.ok(hit.events.some(event=>event.type==='item'&&event.item===type));
    }
    for(const position of [{x:1.6},{z:-.8},{y:2.4}]){
      const miss=pickupStep(type,position);
      assert.equal(miss.used,false);assert.equal(miss.state,'flight');assert.deepEqual(miss.events,[]);
    }
  });
}

test('Spring adds forward speed while keeping its vertical boost',()=>{
  const game=new GameModel();
  game.state='flight';game.creators=[];game.items=[{type:'spring',x:0,y:.82,z:.65,used:false}];
  Object.assign(game.player,{x:0,y:.76,z:0,vx:30,vy:-2});
  game.integrate(1/120);
  assert.equal(game.items[0].used,true);
  assert.ok(game.player.vx>37.8);
  assert.equal(game.player.vy,13.5);
});

test('The first landing after a lion has a stronger impact-based bounce',()=>{
  const game=new GameModel();game.state='flight';game.creators=[];
  game.items=[{type:'lion',x:0,y:.82,z:.65,used:false}];
  Object.assign(game.player,{x:0,y:.76,z:0,vx:0,vy:0});game.integrate(1/120);
  assert.equal(game.items[0].used,true);assert.equal(game.lionBouncePending,true);
  const land=()=>{Object.assign(game.player,{x:20,y:.761,vx:50,vy:-40});game.integrate(1/120);return {vy:game.player.vy,vx:game.player.vx};};
  const lion=land(),normal=land();
  assert.ok(lion.vy>normal.vy*2);assert.ok(lion.vx>normal.vx);assert.equal(game.lionBouncePending,false);
});

test('Lion is rare and never appears consecutively',()=>{
  const game=new GameModel(),random=Math.random;
  try{
    assert.ok(LION_SPAWN_CHANCE>.01&&LION_SPAWN_CHANCE<.025);
    Math.random=()=>LION_SPAWN_CHANCE/2;assert.equal(game.pickItemType(),'lion');
    assert.notEqual(game.pickItemType('lion'),'lion');
    Math.random=()=>LION_SPAWN_CHANCE*2;assert.notEqual(game.pickItemType(),'lion');
  }finally{Math.random=random;}
});

test('Ground impacts emit friction events without confusing creator bounces',()=>{
  const game=new GameModel();game.state='flight';game.creators=[];game.items=[];
  Object.assign(game.player,{x:0,y:.761,z:0,vx:15,vy:-10});game.integrate(1/120);
  const impact=game.creatorEvents.find(event=>event.type==='groundImpact');
  assert.ok(impact.impact>9&&impact.slide>14);
  Object.assign(game.player,{y:.761,vy:-10});game.integrate(1/120);
  assert.equal(game.creatorEvents.filter(event=>event.type==='groundImpact').length,1,'Contatti ravvicinati attenuati');
  const creator=new GameModel();creator.state='flight';creator.items=[];
  creator.creators=[{profile:{bounce:.5,kick:{forward:3,lift:6}},x:0,y:1.19,z:0,hit:false}];
  Object.assign(creator.player,{x:0,y:1.19,z:0,vx:10,vy:0});creator.integrate(1/120);
  assert.ok(creator.creatorEvents.some(event=>event.type==='creator'));
  assert.ok(!creator.creatorEvents.some(event=>event.type==='groundImpact'));
});

test('Lemon scene ends and signals audio stop after three seconds',()=>{
  const game=new GameModel();
  game.state='flight';game.creators=[];game.items=[{type:'lemon',x:0,y:.82,z:.65,used:false}];
  Object.assign(game.player,{x:0,y:.76,z:0,vx:0,vy:0});
  game.integrate(1/120);assert.equal(game.state,'lemonScene');
  assert.equal(LEMON_SCENE_SECONDS,3);
  game.update(LEMON_SCENE_SECONDS-.1);
  assert.equal(game.state,'lemonScene');
  game.update(.11);
  assert.notEqual(game.state,'lemonScene');
  assert.equal(game.creatorEvents.filter(event=>event.type==='lemonEnd').length,1);
});

test('Pause preserves the aiming and rearming states and freezes timers',()=>{
  const game=new GameModel(),angle=game.angle;
  game.discoRemaining=10;
  assert.equal(game.pause(),true);assert.equal(game.state,'paused');
  game.update(1);assert.equal(game.angle,angle);assert.equal(game.discoRemaining,10);
  game.pause();assert.equal(game.state,'aim');
  game.state='rearming';game.rearmProgress=.4;
  game.pause();game.update(1);assert.equal(game.rearmProgress,.4);
  game.pause();assert.equal(game.state,'rearming');
});

test('Distance display interpolates between physics steps without exceeding distance',()=>{
  const game=new GameModel();game.state='flight';game.creators=[];game.items=[];
  game.maintainCreatorStream=()=>{};game.maintainItemStream=()=>{};
  Object.assign(game.player,{x:10,y:5,z:0,vx:30,vy:0});
  game.distance=20.6;game.update(1/80);
  assert.ok(game.displayDistance()>game.previousDistance);
  assert.ok(game.displayDistance()<game.distance);
});

test('Poop scene uses the shorter duration',()=>{
  const game=new GameModel();game.state='flight';game.creators=[];
  game.items=[{type:'poop',x:0,y:.82,z:.65,used:false}];
  Object.assign(game.player,{x:0,y:.76,z:0,vx:0,vy:0});game.integrate(1/120);
  assert.equal(game.state,'poop');assert.equal(game.specialDuration,POOP_SCENE_SECONDS);
  assert.ok(POOP_SCENE_SECONDS<2.55);
});

test('Stopping items start rearming and retain nearby creators for their exit',()=>{
  for(const shots of [1,3]){
    const game=new GameModel();game.state='lemonScene';game.specialDuration=3;game.specialProgress=0;
    game.shotsUsed=shots;game.player.x=0;
    game.creators.forEach((creator,i)=>{creator.x=i===0?2:1000+i;});
    game.update(3);
    assert.equal(game.state,shots===3?'over':'rearming');
    assert.equal(game.departingCreators[0].x,2);assert.equal(game.departingCreators[1],null);
    assert.equal(game.departureType,'lemonScene');assert.equal(game.departureFinal,shots===3);
    assert.equal(game.creatorEvents.filter(event=>event.type==='lemonEnd').length,1);
  }
});

test('Creator exits and cannon transitions accelerate and settle smoothly',()=>{
  assert.equal(creatorExitLift(0),0);
  assert.equal(creatorExitLift(CREATOR_EXIT_SECONDS),CREATOR_EXIT_HEIGHT);
  assert.equal(creatorExitLift(CREATOR_EXIT_SECONDS*2),CREATOR_EXIT_HEIGHT);
  assert.ok(creatorExitLift(CREATOR_EXIT_SECONDS*.25)<CREATOR_EXIT_HEIGHT*.25);
  assert.ok(creatorExitLift(CREATOR_EXIT_SECONDS*.75)>CREATOR_EXIT_HEIGHT*.75);
  assert.ok(smoothTransition(.001)<.00001);
  assert.ok(1-smoothTransition(.999)<.00001);
});

test('Every stopping scene records nearby creators before rearming',()=>{
  for(const state of ['eating','poop','lemonScene']){
    const game=new GameModel();game.state=state;game.specialDuration=1;game.shotsUsed=1;
    game.player.x=0;game.creators.forEach((c,i)=>{c.x=i===0?2:1000+i;});
    game.update(1);
    assert.equal(game.state,'rearming');assert.equal(game.departureType,state);
    assert.equal(game.departingCreators[0].x,2);assert.equal(game.departingCreators[1],null);
  }
});

test('Rearming retains nearby ground items for the upward exit',()=>{
  for(const state of ['flight','eating','poop','lemonScene']){
    const game=new GameModel();game.state=state;game.shotsUsed=1;game.player.x=10;
    game.items=[{type:'spring',x:12,used:false},{type:'burger',x:14,used:true},{type:'lion',x:1000,used:false}];
    game.beginRearm();
    assert.equal(game.departureType,state);assert.equal(game.departingItems[0].x,12);
    assert.equal(game.departingItems[1].used,true);assert.equal(game.departingItems[2],null);
    assert.notEqual(game.departingItems[0],game.items[0]);
  }
});
