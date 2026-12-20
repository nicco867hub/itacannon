import { defineConfig } from 'vite';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

// Keep the original recordings in the repository, outside the deployed build.
const unusedRecordings=['blur-hit.mp3','cicciogamer89-hit.mp3','dario-moccia-hit.mp3'];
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
    name: 'exclude-unused-recordings',
    apply: 'build',
    configResolved(config){outputDirectory=resolve(config.root,config.build.outDir);},
    closeBundle(){
      for(const file of unusedRecordings)rmSync(resolve(outputDirectory,'assets/audio',file),{force:true});
    }
  }],
  build: { target: 'es2022' },
  server: { host: '127.0.0.1' },
});
