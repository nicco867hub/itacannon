import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Only recordings used by the game belong in the published build.
const publishedAudio=new Set([
  'il-leone-intro.mp3','boom-baby.mp3','limone-rubino.mp3','chill-jazz.wav',
  'blur-hit-v2.mp3','pesh-hit.mp3','marza-hit.mp3','cicciogamer89-hit-v2.mp3',
  'favij-hit.mp3','j0k3r-hit.mp3','dario-moccia-hit-v2.mp3',
  'eating-gravity.wav','eating-pizza-short.ogg'
]);
let outputDirectory;

export default defineConfig({
  base: './',
  plugins: [{
    name: 'development-csp',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/i, '')
    }
  }, {
    name: 'secure-static-release',
    apply: 'build',
    configResolved(config){outputDirectory=resolve(config.root,config.build.outDir);},
    closeBundle(){
      const audioDirectory=resolve(outputDirectory,'assets/audio');
      for(const entry of readdirSync(audioDirectory,{withFileTypes:true})){
        if(!entry.isFile()||!publishedAudio.has(entry.name)){
          if(!entry.isFile())throw Error('Unexpected directory in audio assets');
          rmSync(resolve(audioDirectory,entry.name));
        }
      }
      const htmlPath=resolve(outputDirectory,'index.html');
      let html=readFileSync(htmlPath,'utf8');
      let scriptHash;
      html=html.replace(/<(script|link)\b[^>]*\b(?:src|href)="\.\/(assets\/index-[\w-]+\.(js|css))"[^>]*>/g,(tag,kind,path,extension)=>{
        const digest='sha384-'+createHash('sha384').update(readFileSync(resolve(outputDirectory,path))).digest('base64');
        if(extension==='js')scriptHash=digest;
        return tag.replace(/>$/, ' integrity="'+digest+'">');
      });
      if(!scriptHash||!html.includes("script-src 'self'"))throw Error('Missing entry script or CSP');
      html=html.replace("script-src 'self'","script-src '"+scriptHash+"'");
      writeFileSync(htmlPath,html);
    }
  }],
  build: { target: 'es2022' },
  server: { host: '127.0.0.1' },
});
