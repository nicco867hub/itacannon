// Adjust only rendering resolution. Simulation timing remains independent.
export class FrameQuality {
  constructor(mobile=false){
    this.levels=mobile?[1.35,1.15,.95,.8]:[2,1.75,1.5,1.25,1];
    this.level=0;this.reset();
  }
  reset(){this.seconds=0;this.frames=0;this.slowWindows=0;this.fastWindows=0;}
  pixelRatio(deviceRatio=1){return Math.min(Math.max(1,deviceRatio||1),this.levels[this.level]);}
  sample(dt){
    // Ignore pauses and long interruptions when estimating rendering speed.
    if(!Number.isFinite(dt)||dt<=0||dt>.25){this.reset();return false;}
    this.seconds+=dt;this.frames++;
    if(this.seconds<2)return false;
    const fps=this.frames/this.seconds;
    this.seconds=0;this.frames=0;
    this.slowWindows=fps<48?this.slowWindows+1:0;
    this.fastWindows=fps>56?this.fastWindows+1:0;
    if(this.slowWindows>=1&&this.level<this.levels.length-1){this.level++;this.reset();return true;}
    if(this.fastWindows>=4&&this.level>0){this.level--;this.reset();return true;}
    return false;
  }
}
