import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

// Original synthesized sounds for the public edition. No sampled voices or songs.
const dir=resolve(process.argv[2]||'public-release/public/assets/audio');
mkdirSync(dir,{recursive:true});
const rate=22050;
function wav(name,seconds,voice){
  const n=Math.floor(seconds*rate),buf=Buffer.alloc(44+n*2);
  buf.write('RIFF',0);buf.writeUInt32LE(36+n*2,4);buf.write('WAVEfmt ',8);
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);
  buf.writeUInt32LE(rate,24);buf.writeUInt32LE(rate*2,28);buf.writeUInt16LE(2,32);
  buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(n*2,40);
  let seed=4317;
  for(let i=0;i<n;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const t=i/rate,noise=seed/2147483648-1;
    const value=Math.max(-.95,Math.min(.95,voice(t,noise)));
    buf.writeInt16LE(Math.round(value*32767),44+i*2);
  }
  writeFileSync(join(dir,name+'.wav'),buf);
}
const note=(t,f,d)=>Math.sin(2*Math.PI*f*t)*Math.min(1,t/.012)*Math.max(0,1-t/d)**2;
function tune(name,notes,step){
  wav(name,notes.length*step,(t)=>{
    const i=Math.min(notes.length-1,Math.floor(t/step)),u=t-i*step,f=notes[i];
    return .24*note(u,f,step)+.07*note(u,f*2,step*.8);
  });
}
tune('public-lion',[196,247,294,392,330,294,247,294,392,494,392,330,294,247,220,196],.28);
tune('public-disco',[330,440,523,440,392,494,587,494,330,440,659,523,392,330,294,330],.21);
tune('public-lemon',[392,494,587,494,440,392,330,392,494,587,659,587],.24);
for(const [i,id] of ['blur','pesh','therealmarza','cicciogamer89','favij','j0k3r','dario-moccia'].entries()){
  const f=330+i*43;
  wav('public-hit-'+id,.48,t=>.24*note(t,f,.23)+.16*note(Math.max(0,t-.11),f*1.5,.36));
}
wav('public-chew',2.2,(t,noise)=>{
  const p=t%.43,env=Math.exp(-p*28)*Math.min(1,p/.008);
  return .16*noise*env;
});
wav('public-mouth',1.2,(t,noise)=>{
  const p=t%.3;return .1*noise*Math.min(1,p/.018)*Math.exp(-p*18);
});
