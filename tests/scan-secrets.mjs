import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Inspect tracked files before installing dependencies. Never print matched values.
const root=realpathSync(resolve(dirname(fileURLToPath(import.meta.url)),'..'));
const entries=execFileSync('git',['ls-files','--stage','-z'],{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024})
  .split('\0').filter(Boolean);
if(!entries.length)throw Error('Nessun file Git tracciato da controllare.');
const rules=[
  ['private key',/-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['GitHub token',/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['AWS key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['Slack token',/\bxox[baprs]-[A-Za-z0-9-]{20,}/],
  ['Google API key',/\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Bearer token',/\bBearer\s+[A-Za-z0-9._~+\/-]{24,}/i],
  ['credential assignment',/(?:password|api[_-]?key|client[_-]?secret|access[_-]?token)\s*[:=]\s*['"][^'"\r\n]{12,}['"]/i],
  ['credential URL',/https?:\/\/[^\s/:]+:[^\s/@]+@/i]
];
let issues=0;
for(const entry of entries){
  const match=entry.match(/^(\d+) [a-f0-9]+ (\d)\t([\s\S]+)$/);
  if(!match)throw Error('Formato Git non valido');
  const [,mode,stage,name]=match;
  const report=label=>{console.error(label+': '+name);issues++;};
  if(!['100644','100755'].includes(mode)||stage!=='0'){report('Tipo Git non consentito');continue;}
  if(/(?:^|\/)(?:\.env(?:\..*)?|id_(?:rsa|ed25519)|\.npmrc)$|\.(?:pem|key|p12|pfx)$/i.test(name)){
    report('Nome di file sensibile');continue;
  }
  const path=realpathSync(resolve(root,name));
  if(!path.startsWith(root+sep)){report('Percorso esterno');continue;}
  const text=readFileSync(path).toString('latin1');
  // Also recognize common UTF-16 metadata in media files.
  const normalized=text.includes('\0')?text.replaceAll('\0',''):text;
  for(const [label,pattern] of rules)if(pattern.test(text)||pattern.test(normalized))report(label);
}
if(issues){console.error('Controllo segreti fallito:',issues,'segnalazioni.');process.exitCode=1;}
else console.log('Controllo segreti completato su',entries.length,'file tracciati.');
