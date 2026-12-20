import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameQuality } from '../src/frame-quality.js';

test('Rendering resolution adapts down under sustained load and recovers gradually',()=>{
  const quality=new FrameQuality(true);
  assert.equal(quality.pixelRatio(3),1.35);
  for(let i=0;i<70;i++)quality.sample(1/30);
  assert.equal(quality.pixelRatio(3),1.15);
  for(let i=0;i<650;i++)quality.sample(1/60);
  assert.equal(quality.pixelRatio(3),1.35);
  assert.equal(quality.pixelRatio(1),1);
});

test('Background pauses do not reduce rendering quality',()=>{
  const quality=new FrameQuality(true);
  for(let i=0;i<100;i++){quality.sample(1/60);quality.sample(2);}
  assert.equal(quality.level,0);
});
