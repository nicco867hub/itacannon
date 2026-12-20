// Browser storage can be unavailable in private or restricted contexts.
export const safeStorage={
  getItem(key){
    try{return globalThis.localStorage?.getItem(key)??null;}catch{return null;}
  },
  setItem(key,value){
    try{globalThis.localStorage?.setItem(key,value);}catch{}
  }
};

export function boundedNumber(value,fallback,min,max){
  if(value===null||value===undefined||value==='')return fallback;
  const number=Number(value);
  return Number.isFinite(number)?Math.min(max,Math.max(min,number)):fallback;
}
