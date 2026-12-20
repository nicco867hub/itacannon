import test from 'node:test';
import assert from 'node:assert/strict';
import { GameModel, LEMON_SCENE_SECONDS } from '../src/game.js';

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
