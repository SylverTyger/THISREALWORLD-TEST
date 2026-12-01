import { mkdtempSync, mkdirSync, copyFileSync, cpSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const source = mkdtempSync(join(tmpdir(), 'kara-flexatar-'));
const repo = join(source, 'upstream');
try {
  console.log('Downloading Flexatar reference scene and lip-sync models…');
  execFileSync('git', ['clone','--depth','1','--branch','main','https://github.com/Flexatar/flexatar-media-element.git',repo], {stdio:'inherit',timeout:180000});
  console.log('Reference revision:', execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim());
  mkdirSync('public/assets',{recursive:true});
  for (const name of ['scene.bundle.bin','silent_pattern.bin','lively_pattern.bin','emotion-insertions-v3.bundle.bin']) {
    const path = join(repo,'public','assets',name);
    if (!existsSync(path) || statSync(path).size < 128) throw new Error('Missing or invalid reference asset: '+name);
    copyFileSync(path,join('public','assets',name));
  }
  const models = join(repo,'public','models');
  if (!existsSync(models)) throw new Error('Flexatar neural models were not found.');
  cpSync(models,'public/models',{recursive:true});
  console.log('Reference assets installed. No personal avatar is uploaded.');
} finally {rmSync(source,{recursive:true,force:true});}
