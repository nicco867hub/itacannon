import { safeStorage, boundedNumber } from './storage.js';

const BURGER_BITE_OFFSETS=[.43,1.12,1.64];

export class AudioManager {
  constructor(){
    this.ctx=null;
    this.master=null;
    this.musicMaster=null;
    this.initializing=null;
    this.enabled=safeStorage.getItem('itacannon-effects')!=='off';
    this.backgroundEnabled=safeStorage.getItem('itacannon-background-music')!=='off';
    this.volume=boundedNumber(safeStorage.getItem('itacannon-volume'),100,0,100)/100;
    this.tracks={
      lion:{file:'il-leone-intro.mp3',level:.33},
      disco:{file:'boom-baby.mp3',level:.42},
      lemon:{file:'limone-rubino.mp3',level:.35},
      jazz:{file:'chill-jazz.wav',level:.24}
    };
    this.fartBuffer=null;
    this.groundNoise=null;
    this.crunchBuffer=null;
    this.chewingSample={};this.mouthClips=[];
    this.burgerLevels=BURGER_BITE_OFFSETS.map(()=>.16);
    this.primedBytes=new Map();
    this.jazzPrimed=false;
    this.hitEffects={
      blur:{file:'blur-hit-v2.mp3'},
      pesh:{file:'pesh-hit.mp3?v=2'},
      therealmarza:{file:'marza-hit.mp3'},
      cicciogamer89:{file:'cicciogamer89-hit-v2.mp3'},
      favij:{file:'favij-hit.mp3'},
      j0k3r:{file:'j0k3r-hit.mp3'},
      'dario-moccia':{file:'dario-moccia-hit-v2.mp3'}
    };
    this.hitVoices=new Set();
    this.launchSources=new Map();
    this.launchStopTimer=0;
    this.activeSpecial=null;
    this.jazzStarting=null;
    this.jazzLastTime=null;
    this.jazzStalledChecks=0;
    this.jazzAttempt=0;
    this.jazzStartAt=0;
    this.jazzRepairAfter=0;
    this.contextWasRunning=false;
    this.specialStarting=null;
    this.lastContextTime=null;
    this.stalledChecks=0;
    this.contextRepair=null;
    this.contextRecovery=null;
    this.suspendedChecks=0;
  }
  primeBytes(name,file=this.tracks[name]?.file){
    if(this.primedBytes.has(name))return this.primedBytes.get(name);
    const url=(import.meta.env?.BASE_URL??'./')+'assets/audio/'+file;
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),45000);
    const bytes=fetch(url,{priority:'high',signal:controller.signal})
      .then(response=>response.ok?response.arrayBuffer():null).catch(()=>null).finally(()=>clearTimeout(timeout));
    this.primedBytes.set(name,bytes);
    void bytes.then(data=>{if(!data&&this.primedBytes.get(name)===bytes)this.primedBytes.delete(name);});
    return bytes;
  }
  primeLion(){return this.primeBytes('lion');}
  prepareJazzElement(){
    const track=this.tracks.jazz;
    if(track.element)return track.element;
    const url=(import.meta.env?.BASE_URL??'./')+'assets/audio/'+track.file;
    const element=track.element=new Audio(url);
    element.preload='auto';element.loop=true;element.volume=this.volume*track.level;
    element.addEventListener('pause',()=>{setTimeout(()=>this.ensureJazz(),150);});
    element.addEventListener('ended',()=>this.ensureJazz());
    return element;
  }
  primeJazz(){
    this.jazzPrimed=true;
    this.prepareJazzElement();
    const bytes=this.primeBytes('jazz');
    this.ensureJazz();
    return bytes;
  }
  async init(onProgress=()=>{}){
    const total=Object.keys(this.tracks).length+Object.keys(this.hitEffects).length+2;
    onProgress(this.initializing?this.loadedTracks??0:0,total);
    if(!this.initializing){
      const Ctx=window.AudioContext||window.webkitAudioContext;
      if(Ctx){
        this.ctx=new Ctx();
        this.master=this.ctx.createGain();
        this.master.gain.value=this.enabled?this.volume:0;
        this.master.connect(this.ctx.destination);
        this.musicMaster=this.ctx.createGain();
        this.musicMaster.gain.value=this.volume;this.musicMaster.connect(this.ctx.destination);
        this.ctx.addEventListener('statechange',()=>{
          if(this.ctx.state==='running'){this.contextWasRunning=true;this.ensureJazz();}
          else this.stopLaunchSound();
        });
        this.contextWasRunning=this.ctx.state==='running';
      }
      const base=import.meta.env?.BASE_URL??'./';
      this.loadedTracks=0;
      const musicLoads=Object.values(this.tracks).map(async track=>{
        const url=base+'assets/audio/'+track.file;
        const existing=!!track.element;
        track.token=0;
        if(track===this.tracks.jazz)this.prepareJazzElement();
        else track.element??=new Audio(url);
        track.element.preload='auto';track.element.volume=this.volume*track.level;
        track.element.muted=track!==this.tracks.jazz&&!this.enabled;
        if(!existing)track.element.load();
        if(track===this.tracks.jazz){
          track.element.loop=true;
        }
        const primedName=track===this.tracks.lion?'lion':track===this.tracks.jazz?'jazz':null;
        if(primedName&&this.ctx){
          const bytes=await this.primeBytes(primedName);
          if(bytes){try{track.buffer=await this.ctx.decodeAudioData(bytes.slice(0));}catch{}}
          if(!track.buffer)await this.loadTrackBuffer(track,url);
        }else await this.loadTrackBuffer(track,url);
        if(track===this.tracks.jazz)this.ensureJazz();
        onProgress(++this.loadedTracks,total);
      });
      const hitLoads=Object.values(this.hitEffects).map(async effect=>{
        const url=base+'assets/audio/'+effect.file;
        effect.element=new Audio(url);effect.element.preload='auto';
        await this.loadTrackBuffer(effect,url);
        onProgress(++this.loadedTracks,total);
      });
      const chewingLoad=this.loadTrackBuffer(this.chewingSample,base+'assets/audio/eating-gravity.wav')
        .then(()=>{this.prepareBurgerLevels();onProgress(++this.loadedTracks,total);});
      const mouthLoad=this.loadMouthClips(base+'assets/audio/eating-pizza-short.ogg')
        .catch(()=>{}).then(()=>onProgress(++this.loadedTracks,total));
      this.initializing=Promise.allSettled([...musicLoads,...hitLoads,chewingLoad,mouthLoad]);
    }
    if(this.ctx?.state==='suspended'){try{void this.ctx.resume().catch(()=>{});}catch{}}
    this.ensureJazz();
    await this.initializing;
    onProgress(total,total);
    this.ensureJazz();
  }
  async loadTrackBuffer(track,url){
    if(!this.ctx)return;
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(url,{signal:controller.signal});
      if(response.ok)track.buffer=await this.ctx.decodeAudioData(await response.arrayBuffer());
    }catch{track.buffer=null;}
    finally{clearTimeout(timeout);}
  }
  prepareBurgerLevels(){
    const buffer=this.chewingSample.buffer;
    if(!buffer)return;
    const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
    this.burgerLevels=BURGER_BITE_OFFSETS.map(offset=>{
      const first=Math.floor(offset*buffer.sampleRate),length=Math.floor(.21*buffer.sampleRate);
      let sum=0,peak=0,count=0;
      for(let i=0;i<length;i+=8){
        for(const channel of channels){
          const value=channel[first+i]||0;
          sum+=value*value;peak=Math.max(peak,Math.abs(value));count++;
        }
      }
      const rms=Math.sqrt(sum/Math.max(1,count));
      return Math.min(.4,.014/Math.max(rms,.001),.12/Math.max(peak,.001));
    });
  }
  async loadMouthClips(url){
    const sample={};
    await this.loadTrackBuffer(sample,url);
    if(!sample.buffer||!this.ctx)return;
    const buffer=sample.buffer,rate=buffer.sampleRate;
    const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
    const length=Math.floor(rate*.34),limit=Math.min(buffer.duration- .4,30);
    const candidates=[];
    for(let start=.2;start<limit;start+=.16){
      const first=Math.floor(start*rate);let sum=0,peak=0,count=0;
      for(let i=0;i<length;i+=8){
        let value=0;for(const channel of channels)value+=channel[first+i]||0;
        value/=channels.length;sum+=value*value;peak=Math.max(peak,Math.abs(value));count++;
      }
      const rms=Math.sqrt(sum/count);
      if(rms>.0015&&peak>rms*1.25)candidates.push({first,start,rms,peak});
    }
    if(!candidates.length)return;
    const sorted=candidates.map(c=>c.rms).sort((a,b)=>a-b),target=sorted[Math.floor(sorted.length*.6)];
    candidates.sort((a,b)=>Math.abs(Math.log(a.rms/target))-Math.abs(Math.log(b.rms/target)));
    const chosen=[];
    for(const c of candidates){
      if(chosen.every(other=>Math.abs(other.start-c.start)>1.1))chosen.push(c);
      if(chosen.length===3)break;
    }
    this.mouthClips=chosen.map(c=>{
      const clip=this.ctx.createBuffer(1,length,rate),out=clip.getChannelData(0);
      let previous=0,sum=0,peak=0;
      for(let i=0;i<length;i++){
        let value=0;for(const channel of channels)value+=channel[c.first+i]||0;
        value/=channels.length;
        const filtered=value-previous*.96;previous=value;
        out[i]=filtered;sum+=filtered*filtered;peak=Math.max(peak,Math.abs(filtered));
      }
      const gain=Math.min(.65/Math.max(peak,.001),.045/Math.max(Math.sqrt(sum/length),.001));
      for(let i=0;i<length;i++)out[i]*=gain;
      return clip;
    });
  }
  setVolume(value){
    this.volume=boundedNumber(value,1,0,1);
    safeStorage.setItem('itacannon-volume',String(Math.round(this.volume*100)));
    if(this.master)this.master.gain.setTargetAtTime(this.enabled?this.volume:0,this.ctx.currentTime,.04);
    if(this.musicMaster)this.musicMaster.gain.setTargetAtTime(this.volume,this.ctx.currentTime,.04);
    for(const track of Object.values(this.tracks))if(track.element&&!track.fadeTimer)track.element.volume=this.volume*track.level;
    for(const voice of this.hitVoices)this.updateHitVoiceVolume(voice);
  }
  toggle(){
    this.enabled=!this.enabled;
    safeStorage.setItem('itacannon-effects',this.enabled?'on':'off');
    if(this.master)this.master.gain.setTargetAtTime(this.enabled?this.volume:0,this.ctx.currentTime,.05);
    for(const [name,track] of Object.entries(this.tracks))if(track.element&&name!=='jazz')track.element.muted=!this.enabled;
    for(const voice of this.hitVoices)voice.muted=!this.enabled;
    if(this.enabled&&this.activeSpecial)this.pauseJazz();
    else this.ensureJazz();
    return this.enabled;
  }
  toggleBackground(){
    this.backgroundEnabled=!this.backgroundEnabled;
    safeStorage.setItem('itacannon-background-music',this.backgroundEnabled?'on':'off');
    if(this.backgroundEnabled)this.recoverPlayback();
    else this.pauseJazz();
    return this.backgroundEnabled;
  }
  recoverPlayback(){
    if(!this.initializing)void this.init().catch(()=>{});
    this.ensureJazz(true);
    if(this.ctx&&this.ctx.state!=='running'&&this.ctx.state!=='closed'){
      if(!this.contextRecovery){
        try{
          this.contextRecovery=Promise.resolve(this.ctx.resume())
            .then(()=>{this.ensureSpecial();this.ensureJazz();}).catch(()=>{})
            .finally(()=>{this.contextRecovery=null;});
        }catch{}
      }
    }else{this.ensureSpecial();this.ensureJazz();}
  }
  backgroundPreloaded(){
    const track=this.tracks.jazz;
    if(track.buffer)return true;
    const element=track.element;
    try{
      return !!(element&&Number.isFinite(element.duration)&&element.buffered.length&&
        element.buffered.end(element.buffered.length-1)>=element.duration-.15);
    }catch{return false;}
  }
  async preloadBackground(timeout=15000){
    if(!this.backgroundEnabled||this.backgroundPreloaded())return true;
    this.recoverPlayback();
    const bytes=this.primeBytes('jazz');
    return new Promise(resolve=>{
      let done=false;
      const finish=ready=>{if(done)return;done=true;clearInterval(poll);clearTimeout(timer);resolve(ready);};
      const poll=setInterval(()=>{if(!this.backgroundEnabled||this.backgroundPreloaded())finish(true);},50);
      const timer=setTimeout(()=>finish(this.backgroundPreloaded()),timeout);
      void bytes.then(data=>{if(data)finish(true);});
    });
  }
  maintainPlayback(){
    if(!this.initializing)return;
    const track=this.tracks.jazz,jazz=track.element;
    if(this.backgroundEnabled&&(!this.activeSpecial||!this.enabled)&&jazz&&!track.source){
      const time=jazz.currentTime;
      this.jazzStalledChecks=!jazz.paused&&time===this.jazzLastTime?this.jazzStalledChecks+1:0;
      this.jazzLastTime=time;
      const startStuck=this.jazzStarting&&performance.now()-this.jazzStartAt>8000;
      if((this.jazzStalledChecks>=3||jazz.error||startStuck)&&performance.now()>=this.jazzRepairAfter){
        this.jazzStalledChecks=0;this.jazzLastTime=null;this.jazzAttempt++;
        this.jazzStarting=null;this.jazzRepairAfter=performance.now()+15000;
        jazz.pause();jazz.load();
      }
      this.ensureJazz();
    }
    if(this.contextWasRunning&&this.ctx&&this.ctx.state!=='running'&&this.ctx.state!=='closed'){
      this.suspendedChecks++;
      if(this.suspendedChecks>=2&&track.source){
        this.pauseJazz();this.ensureJazz();
      }
      this.recoverPlayback();return;
    }
    this.suspendedChecks=0;
    if(this.ctx?.state==='running'){
      const time=this.ctx.currentTime;
      this.stalledChecks=time===this.lastContextTime?this.stalledChecks+1:0;
      this.lastContextTime=time;
      if(this.stalledChecks>=2&&!this.contextRepair){
        this.stalledChecks=0;
        this.contextRepair=this.ctx.suspend().then(()=>this.ctx.resume())
          .then(()=>{this.ensureSpecial();this.ensureJazz();})
          .catch(()=>{}).finally(()=>{this.contextRepair=null;});
        return;
      }
    }else if(this.ctx)return;
    this.ensureSpecial();this.ensureJazz();
  }
  tone(freq,duration,type='sine',gain=.2,when,endFreq,launchSound=false){
    if(!this.ctx||!this.master||!this.enabled)return;
    const t=when??this.ctx.currentTime,osc=this.ctx.createOscillator(),amp=this.ctx.createGain();
    osc.type=type;
    osc.frequency.setValueAtTime(freq,t);
    if(endFreq)osc.frequency.exponentialRampToValueAtTime(Math.max(25,endFreq),t+duration);
    amp.gain.setValueAtTime(.0001,t);
    amp.gain.exponentialRampToValueAtTime(gain,t+.015);
    amp.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(amp);amp.connect(this.master);
    if(launchSound)this.trackLaunchSource(osc,amp);
    else osc.onended=()=>{osc.disconnect();amp.disconnect();};
    osc.start(t);osc.stop(t+duration+.03);
  }
  trackLaunchSource(source,...nodes){
    this.launchSources.set(source,nodes);
    source.onended=()=>{
      this.launchSources.delete(source);
      source.disconnect();for(const node of nodes)node.disconnect();
      if(!this.launchSources.size){clearTimeout(this.launchStopTimer);this.launchStopTimer=0;}
    };
  }
  stopLaunchSound(){
    clearTimeout(this.launchStopTimer);this.launchStopTimer=0;
    for(const [source,nodes] of this.launchSources){
      source.onended=null;
      try{source.stop();}catch{}
      try{source.disconnect();for(const node of nodes)node.disconnect();}catch{}
    }
    this.launchSources.clear();
  }
  launch(){
    // Never queue a blast on a suspended clock for later playback.
    if(this.ctx?.state!=='running'||!this.master||!this.enabled)return;
    this.stopLaunchSound();
    const t=this.ctx.currentTime,ctx=this.ctx;
    if(!this.launchNoise){
      const length=Math.floor(ctx.sampleRate*.8);
      this.launchNoise=ctx.createBuffer(1,length,ctx.sampleRate);
      const samples=this.launchNoise.getChannelData(0);
      let low=0;
      for(let i=0;i<length;i++){
        const white=Math.random()*2-1;
        low=.78*low+.22*white;
        samples[i]=.58*white+.72*low;
      }
    }
    const noiseLayer=(type,frequency,endFrequency,duration,level,attack)=>{
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),amp=ctx.createGain();
      source.buffer=this.launchNoise;filter.type=type;filter.Q.value=.7;
      filter.frequency.setValueAtTime(frequency,t);
      filter.frequency.exponentialRampToValueAtTime(endFrequency,t+duration*.85);
      amp.gain.setValueAtTime(.0001,t);
      amp.gain.exponentialRampToValueAtTime(level,t+attack);
      amp.gain.exponentialRampToValueAtTime(.0001,t+duration);
      source.connect(filter);filter.connect(amp);amp.connect(this.master);
      this.trackLaunchSource(source,filter,amp);
      source.start(t);source.stop(t+duration+.01);
    };
    noiseLayer('lowpass',1600,75,.78,.40,.008);
    noiseLayer('highpass',2600,900,.095,.17,.002);
    this.tone(92,.62,'sine',.29,t,29,true);
    this.tone(290,.13,'triangle',.10,t,58,true);
    // Bound the effect to wall time even if the audio clock stalls.
    this.launchStopTimer=setTimeout(()=>this.stopLaunchSound(),950);
  }
  flap(){this.tone(600,.09,'triangle',.045,undefined,260);}
  groundImpact(impact,slide){
    const ctx=this.ctx;
    if(ctx?.state!=='running'||!this.master||!this.enabled||impact<.9)return;
    const force=Math.min(1,Math.max(0,(impact-.9)/20)),speed=Math.min(1,Math.max(0,slide/35)),t=ctx.currentTime;
    if(!this.groundNoise){
      this.groundNoise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.45),ctx.sampleRate);
      const data=this.groundNoise.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    }
    const noise=(type,from,to,start,duration,level,attack)=>{
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),amp=ctx.createGain();
      source.buffer=this.groundNoise;filter.type=type;filter.Q.value=.7;
      filter.frequency.setValueAtTime(from,start);filter.frequency.exponentialRampToValueAtTime(to,start+duration);
      amp.gain.setValueAtTime(0,start);amp.gain.linearRampToValueAtTime(level,start+attack);
      amp.gain.linearRampToValueAtTime(0,start+duration);
      source.connect(filter);filter.connect(amp);amp.connect(this.master);
      source.onended=()=>{source.disconnect();filter.disconnect();amp.disconnect();};
      source.start(start,0,duration);
    };
    noise('lowpass',700+force*600,120,t,.09+force*.06,.07+force*.19,.003);
    noise('bandpass',1000+speed*900,350,t+.018,.12+speed*.19,.025+speed*.085,.018);
    const osc=ctx.createOscillator(),amp=ctx.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(85+force*35,t);
    osc.frequency.exponentialRampToValueAtTime(38,t+.11);
    amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(.035+force*.12,t+.004);
    amp.gain.linearRampToValueAtTime(0,t+.13);
    osc.connect(amp);amp.connect(this.master);osc.onended=()=>{osc.disconnect();amp.disconnect();};
    osc.start(t);osc.stop(t+.14);
  }
  comboChime(count){
    if(this.ctx?.state!=='running'||!this.enabled||count<3||count%2!==1)return;
    const tier=(count-3)/2,t=this.ctx.currentTime;
    const chords=[[0,4],[0,4,7],[0,3,7,10],[0,4,7,12],[0,5,9,12],[0,4,9,14]];
    const root=60+(tier%7)*2,chord=chords[tier%chords.length];
    const frequency=note=>440*Math.pow(2,(note-69)/12);
    chord.forEach((interval,i)=>{
      const f=frequency(root+interval),start=t+i*.065;
      this.tone(f,.24+i*.025,'triangle',.046-i*.004,start);
      this.tone(f*2,.15,'sine',.012,start+.01);
    });
  }
  achievementUnlocked(){
    if(this.ctx?.state!=='running'||!this.enabled)return;
    const t=this.ctx.currentTime;
    this.tone(523.25,.18,'sine',.065,t);
    this.tone(659.25,.2,'sine',.06,t+.09);
    this.tone(783.99,.36,'triangle',.055,t+.18);
  }
  updateHitVoiceVolume(voice){
    const elapsed=Math.max(0,voice.currentTime||0),duration=voice.duration;
    const attack=Math.min(1,elapsed/.035);
    const release=Number.isFinite(duration)?Math.min(1,Math.max(0,duration-elapsed)/.28):1;
    voice.volume=this.volume*.65*Math.min(attack,release);
  }
  creatorHit(slug){
    const effect=this.hitEffects[slug];
    if(!this.enabled||!effect||(!effect.buffer&&!effect.element))return;
    if(this.ctx?.state==='running'&&effect.buffer){
      const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
      source.buffer=effect.buffer;
      const t=this.ctx.currentTime,duration=effect.buffer.duration;
      const attack=Math.min(.035,duration*.18),release=Math.min(.28,duration*.3);
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.65,t+attack);
      gain.gain.setValueAtTime(.65,t+duration-release);
      gain.gain.linearRampToValueAtTime(0,t+duration);
      source.connect(gain);gain.connect(this.master);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      source.start();return;
    }
    if(!effect.element)return;
    const voice=effect.element.cloneNode();
    voice.volume=0;voice.muted=!this.enabled;
    this.hitVoices.add(voice);
    let frame=0;
    const fade=()=>{this.updateHitVoiceVolume(voice);if(!voice.paused&&!voice.ended)frame=requestAnimationFrame(fade);};
    const cleanup=()=>{cancelAnimationFrame(frame);this.hitVoices.delete(voice);};
    voice.addEventListener('ended',cleanup,{once:true});
    voice.addEventListener('error',cleanup,{once:true});
    void voice.play().then(fade).catch(cleanup);
  }
  springBoing(){
    if(!this.ctx||!this.enabled)return;
    const t=this.ctx.currentTime;
    this.tone(230,.32,'sine',.105,t,720);
    this.tone(720,.29,'triangle',.09,t+.045,185);
    this.tone(360,.26,'sine',.045,t+.19,540);
  }
  poopSplat(){
    if(!this.ctx||!this.enabled)return;
    if(!this.fartBuffer){
      const rate=this.ctx.sampleRate,duration=.78,length=Math.floor(rate*duration);
      this.fartBuffer=this.ctx.createBuffer(1,length,rate);
      const data=this.fartBuffer.getChannelData(0);let phase=0;
      for(let i=0;i<length;i++){
        const t=i/rate,u=t/duration;
        const pitch=88-39*u+21*Math.sin(2*Math.PI*(29*t-7*t*t))+7*Math.sin(2*Math.PI*51*t);
        phase+=2*Math.PI*pitch/rate;
        const buzz=Math.tanh(2.5*(Math.sin(phase)+.42*Math.sin(2*phase)+.17*Math.sin(3*phase)));
        const flutter=.62+.38*Math.sin(2*Math.PI*(13*t-4*t*t))**2;
        const envelope=Math.min(1,t/.025)*Math.min(1,(duration-t)/.2)*(1-.3*u);
        data[i]=.7*envelope*flutter*(.82*buzz+.18*(Math.random()*2-1));
      }
    }
    const t=this.ctx.currentTime,source=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter(),amp=this.ctx.createGain();
    source.buffer=this.fartBuffer;source.playbackRate.value=.96+Math.random()*.08;
    filter.type='lowpass';filter.frequency.setValueAtTime(850,t);filter.frequency.exponentialRampToValueAtTime(320,t+.7);filter.Q.value=.8;
    amp.gain.value=.3;source.connect(filter);filter.connect(amp);amp.connect(this.master);
    source.onended=()=>{source.disconnect();filter.disconnect();amp.disconnect();};source.start(t);
  }
  burgerCrunch(index=0){
    if(this.ctx?.state!=='running'||!this.enabled)return;
    if(this.chewingSample.buffer){
      const biteIndex=index%BURGER_BITE_OFFSETS.length,offset=BURGER_BITE_OFFSETS[biteIndex],biteLevel=this.burgerLevels[biteIndex];
      const source=this.ctx.createBufferSource(),amp=this.ctx.createGain(),filter=this.ctx.createBiquadFilter(),t=this.ctx.currentTime,duration=.21;
      source.buffer=this.chewingSample.buffer;
      filter.type='lowpass';filter.frequency.value=2200;filter.Q.value=.65;
      amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(biteLevel,t+.012);
      amp.gain.setValueAtTime(biteLevel,t+duration-.065);amp.gain.linearRampToValueAtTime(0,t+duration);
      source.connect(filter);filter.connect(amp);amp.connect(this.master);
      source.onended=()=>{source.disconnect();filter.disconnect();amp.disconnect();};
      source.start(t,offset,duration);
      if(this.mouthClips.length){
        const chew=this.ctx.createBufferSource(),tone=this.ctx.createBiquadFilter(),level=this.ctx.createGain(),start=t+.13;
        chew.buffer=this.mouthClips[index%this.mouthClips.length];
        chew.playbackRate.value=[.97,1.03,.94][index%3];
        tone.type='lowpass';tone.frequency.value=1700;tone.Q.value=.6;
        level.gain.setValueAtTime(0,start);level.gain.linearRampToValueAtTime(.24,start+.035);
        level.gain.setValueAtTime(.24,start+.22);level.gain.linearRampToValueAtTime(0,start+.33);
        chew.connect(tone);tone.connect(level);level.connect(this.master);
        chew.onended=()=>{chew.disconnect();tone.disconnect();level.disconnect();};
        chew.start(start);chew.stop(start+.34);
      }
      return;
    }
    if(!this.crunchBuffer){
      const rate=this.ctx.sampleRate,duration=.23,length=Math.floor(rate*duration);
      this.crunchBuffer=this.ctx.createBuffer(1,length,rate);
      const data=this.crunchBuffer.getChannelData(0);let low=0;
      const cracks=[.005,.031,.061,.092,.127,.164];
      for(let i=0;i<length;i++){
        const t=i/rate,noise=Math.random()*2-1;
        low=.72*low+.28*noise;
        let envelope=0;
        for(let j=0;j<cracks.length;j++){
          const age=t-cracks[j];
          if(age>=0)envelope+=Math.min(1,age/.0015)*Math.exp(-age*(100-j*7))*(1-j*.09);
        }
        data[i]=Math.min(1,envelope)*(.72*(noise-low)+.28*low)*Math.min(1,(duration-t)/.025);
      }
    }
    const source=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter(),amp=this.ctx.createGain();
    source.buffer=this.crunchBuffer;source.playbackRate.value=.9+Math.random()*.2;
    filter.type='lowpass';filter.frequency.value=2400;filter.Q.value=.7;
    amp.gain.value=.14;source.connect(filter);filter.connect(amp);amp.connect(this.master);
    source.onended=()=>{source.disconnect();filter.disconnect();amp.disconnect();};source.start();
  }
  end(){this.tone(320,.3,'triangle',.08,undefined,145);}
  playLionTrack(){return this.startSpecial('lion');}
  playDiscoTrack(){return this.startSpecial('disco');}
  playLemonTrack(){return this.startSpecial('lemon');}
  startSpecial(name){
    const pending=this.playTrack(name).catch(()=>false);
    this.specialStarting=pending;
    pending.finally(()=>{if(this.specialStarting===pending)this.specialStarting=null;});
    return pending;
  }
  ensureSpecial(){
    if(!this.activeSpecial||this.specialStarting)return;
    const track=this.tracks[this.activeSpecial];
    if(!track.source&&(!track.element||track.element.paused))this.startSpecial(this.activeSpecial);
  }
  stopLionTrack(){this.stopTrack('lion');this.ensureJazz();}
  stopDiscoTrack(){this.stopTrack('disco');this.ensureJazz();}
  stopLemonTrack(){this.stopTrack('lemon');this.ensureJazz();}
  stopSpecialMusic(){for(const name of ['lion','disco','lemon'])this.stopTrack(name);this.ensureJazz();}
  ensureJazz(retry=false){
    const track=this.tracks.jazz;
    const element=track.element;
    if(track.source&&this.ctx?.state==='closed'){
      try{track.source.stop();}catch{}
      track.source=null;track.gain=null;track.offset=0;
    }
    if(!this.backgroundEnabled||(!this.initializing&&!this.jazzPrimed)||(this.activeSpecial&&this.enabled)||!element||track.source)return;
    // A looping buffer avoids network stalls and media-element pauses during play.
    if(this.ctx?.state==='running'&&this.musicMaster&&track.buffer){
      let source,gain;
      try{
        source=this.ctx.createBufferSource();gain=this.ctx.createGain();
        const t=this.ctx.currentTime;
        source.buffer=track.buffer;source.loop=true;
        gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(track.level,t+.08);
        source.connect(gain);gain.connect(this.musicMaster);
        const offset=(!element.paused?element.currentTime:(track.offset??0))%track.buffer.duration;
        source.start(t,offset);
        track.source=source;track.gain=gain;track.startedAt=t;track.offset=offset;
        this.jazzAttempt++;this.jazzStarting=null;
        source.onended=()=>{
          source.disconnect();gain.disconnect();
          if(track.source===source){track.source=null;track.gain=null;this.ensureJazz();}
        };
        element.pause();
        return;
      }catch{try{source?.disconnect();gain?.disconnect();}catch{}}
    }
    if(!element.paused||(this.jazzStarting&&!retry))return;
    element.loop=true;element.muted=false;element.volume=this.volume*track.level;
    const attempt=++this.jazzAttempt;
    this.jazzStartAt=performance.now();
    let playing;
    try{playing=element.play();}catch{return;}
    const starting=Promise.resolve(playing).then(()=>{
      if(track.source||!this.backgroundEnabled||(this.activeSpecial&&this.enabled))element.pause();
    }).catch(()=>{}).finally(()=>{if(this.jazzAttempt===attempt)this.jazzStarting=null;});
    this.jazzStarting=starting;
  }
  pauseJazz(){
    const track=this.tracks.jazz;
    this.jazzAttempt++;this.jazzStarting=null;this.jazzLastTime=null;this.jazzStalledChecks=0;
    track.token=(track.token??0)+1;
    if(track.source&&this.ctx){
      track.offset=((track.offset??0)+Math.max(0,this.ctx.currentTime-track.startedAt))%track.buffer.duration;
      const source=track.source;
      track.source=null;track.gain=null;
      try{source.stop();}catch{}
    }else if(track.element&&Number.isFinite(track.element.currentTime)){
      track.offset=track.element.currentTime;
    }
    if(track.element)track.element.pause();
  }
  async playTrack(name){
    if(name==='jazz'&&(!this.backgroundEnabled||(this.activeSpecial&&this.enabled)))return false;
    if(name!=='jazz'){
      for(const special of ['lion','disco','lemon'])this.stopTrack(special);
      this.activeSpecial=name;
      if(this.enabled)this.pauseJazz();
      else this.ensureJazz();
    }
    const track=this.tracks[name],token=++track.token;
    if(this.ctx&&this.ctx.state!=='running'&&this.ctx.state!=='closed'){
      try{void this.ctx.resume().then(()=>this.ensureSpecial()).catch(()=>{});}catch{}
    }
    if(token!==track.token||(name==='jazz'&&this.activeSpecial&&this.enabled))return false;
    if(this.ctx?.state==='running'&&track.buffer){
      const source=this.ctx.createBufferSource(),gain=this.ctx.createGain(),t=this.ctx.currentTime;
      source.buffer=track.buffer;source.loop=true;
      gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(track.level,t+.15);
      source.connect(gain);gain.connect(name==='jazz'?this.musicMaster:this.master);
      track.source=source;track.gain=gain;
      source.onended=()=>{
        const wasCurrent=track.source===source;
        if(wasCurrent){track.source=null;track.gain=null;}
        source.disconnect();gain.disconnect();
        if(wasCurrent){
          if(name==='jazz')this.ensureJazz();
          else this.ensureSpecial();
        }
      };
      if(name==='jazz'){
        track.startedAt=t;source.start(t,track.offset??0);
      }else source.start();
      return true;
    }
    if(!track.element)return false;
    try{
      if(name!=='jazz'&&track.element.readyState>0)track.element.currentTime=0;
      track.element.volume=this.volume*track.level;
      track.element.loop=true;
      await track.element.play();
      if(token!==track.token){
        if(name==='jazz'&&(!this.backgroundEnabled||(this.activeSpecial&&this.enabled)))track.element.pause();
        return false;
      }
      return true;
    }catch{return false;}
  }
  stopTrack(name,immediate=true){
    const track=this.tracks[name];
    if(this.activeSpecial===name)this.activeSpecial=null;
    track.token=(track.token??0)+1;
    const source=track.source,gain=track.gain,t=this.ctx?.currentTime??0;
    track.source=null;track.gain=null;
    if(source){
      try{
        gain.gain.cancelScheduledValues(t);
        if(immediate){gain.gain.setValueAtTime(0,t);source.stop(t);}
        else{gain.gain.setTargetAtTime(0,t,.07);source.stop(t+.35);}
      }catch{try{source.stop();}catch{}}
    }
    if(track.fadeTimer){clearInterval(track.fadeTimer);track.fadeTimer=null;}
    const element=track.element;
    if(!element)return;
    if(immediate){element.pause();if(element.readyState>0)element.currentTime=0;element.volume=this.volume*track.level;}
    else if(!element.paused){
      const initial=element.volume,start=performance.now();
      track.fadeTimer=setInterval(()=>{
        const progress=Math.min(1,(performance.now()-start)/420);
        element.volume=initial*(1-progress);
        if(progress>=1){
          clearInterval(track.fadeTimer);track.fadeTimer=null;
          element.pause();if(element.readyState>0)element.currentTime=0;element.volume=this.volume*track.level;
        }
      },30);
    }
  }
}
