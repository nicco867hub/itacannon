import { safeStorage } from './storage.js';

export const ACHIEVEMENTS=[
  {id:'first-run',name:'Prima Run',description:'Avvia la tua prima run.'},
  {id:'aura',name:'Avrai aura?',description:'Colpisci Pesh una volta.'},
  {id:'trimon',name:'Trimon',description:'Colpisci TheRealMarza una volta.'},
  {id:'compilation',name:'Compilation',description:'Raccogli il limone una volta.'},
  {id:'lion',name:'Il leone',description:'Raccogli il leone una volta.'},
  {id:'ciccione',name:'Ciccione',description:'Mangia un panino una volta.'},
  {id:'laziale',name:'Laziale',description:'Prendi la cacca una volta.'},
  {id:'supreme',name:'Cannoniere Supremo',description:'Percorri 5.000 metri in una singola run.'},
  {id:'cannon-king',name:'Il Re Cannoniere',description:'Percorri 10.000 metri in una singola run.'},
  {id:'lion-king',name:'Il Re Leone',description:'Raccogli due leoni nella stessa run.'}
];

const STORAGE_KEY='itacannon-achievements-v1';

export class AchievementManager {
  constructor(storage=safeStorage){
    this.storage=storage;
    this.unlocked=new Set();
    this.lionsThisRun=0;
    try{
      const raw=storage.getItem(STORAGE_KEY);
      const saved=JSON.parse(raw&&raw.length<=4096?raw:'[]');
      if(Array.isArray(saved))for(const item of ACHIEVEMENTS)if(saved.includes(item.id))this.unlocked.add(item.id);
    }catch{}
  }
  unlock(id){
    const item=ACHIEVEMENTS.find(a=>a.id===id);
    if(!item||this.unlocked.has(id))return [];
    this.unlocked.add(id);
    try{this.storage.setItem(STORAGE_KEY,JSON.stringify([...this.unlocked]));}catch{}
    return [item];
  }
  startRun(){
    this.lionsThisRun=0;
    return this.unlock('first-run');
  }
  onEvent(event){
    if(event.type==='burgerEaten')return this.unlock('ciccione');
    if(event.type==='creator'){
      if(event.creator.slug==='pesh')return this.unlock('aura');
      if(event.creator.slug==='therealmarza')return this.unlock('trimon');
    }
    if(event.type==='item'){
      if(event.item==='lemon')return this.unlock('compilation');
      if(event.item==='poop')return this.unlock('laziale');
      if(event.item==='lion'){
        this.lionsThisRun++;
        return [...this.unlock('lion'),...(this.lionsThisRun>=2?this.unlock('lion-king'):[])];
      }
    }
    return [];
  }
  checkDistance(meters){
    return [...(meters>=5000?this.unlock('supreme'):[]),...(meters>=10000?this.unlock('cannon-king'):[])];
  }
}
