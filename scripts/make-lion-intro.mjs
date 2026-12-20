import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const audio=new URL('../public/assets/audio/',import.meta.url);
const input=readFileSync(new URL('il-leone.mp3',audio));
function frameAt(offset){
  if(offset+4>input.length||input[offset]!==0xff||(input[offset+1]&0xe0)!==0xe0)return null;
  const version=(input[offset+1]>>3)&3,layer=(input[offset+1]>>1)&3;
  const bitrateIndex=input[offset+2]>>4,rateIndex=(input[offset+2]>>2)&3;
  if(version===1||layer!==1||bitrateIndex===0||bitrateIndex===15||rateIndex===3)return null;
  const rates=[44100,48000,32000],rate=rates[rateIndex]/(version===3?1:version===2?2:4);
  const bitrates=version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
  return {length:Math.floor((version===3?144:72)*bitrates[bitrateIndex]*1000/rate)+((input[offset+2]>>1)&1),seconds:(version===3?1152:576)/rate};
}
let start=0;
while(start<input.length){const frame=frameAt(start);if(frame&&frameAt(start+frame.length))break;start++;}
if(start>=input.length)throw Error('Nessuna sequenza MP3 valida.');
const first=frameAt(start),header=input.toString('latin1',start,start+first.length);
if(/Xing|Info|VBRI/.test(header))start+=first.length;
let end=start,seconds=0;
while(seconds<31){
  const frame=frameAt(end);
  if(!frame||end+frame.length>input.length)throw Error('Sequenza MP3 incompleta.');
  end+=frame.length;seconds+=frame.seconds;
}
const output=new URL('il-leone-intro.mp3',audio);
writeFileSync(output,input.subarray(start,end));
console.log(`Creato ${fileURLToPath(output)} (${seconds.toFixed(2)} s).`);
