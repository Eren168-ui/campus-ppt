#!/usr/bin/env node
// Make a relocatable, offline copy. Running this command needs only Node.js.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const [theme,dir,...extra]=process.argv.slice(2);
if(!['wenxian','zhijian','compass','starter'].includes(theme)||!dir||extra.length){
  console.error('node scripts/init-deck.mjs <wenxian|zhijian|compass|starter> <new-directory>');
  process.exit(1);
}
const dest=path.resolve(dir);
const src=path.join(root,'examples',theme);
await fs.mkdir(path.dirname(dest),{recursive:true});
try { await fs.mkdir(dest); }
catch(e){ if(e.code!=='EEXIST') throw e; console.error('目标已存在，请用新目录。');process.exit(1); }
await fs.mkdir(path.join(dest,'assets'));
for(const name of ['deck.js','stage.css','theme.css']){
  await fs.copyFile(path.join(root,'assets',name),path.join(dest,'assets',name));
}
let html;
if(theme==='starter'){
  html=(await fs.readFile(path.join(root,'assets/template.html'),'utf8')).replaceAll('href="./','href="assets/').replaceAll('src="./','src="assets/');
  await fs.mkdir(path.join(dest,'media'));
} else {
  html=(await fs.readFile(path.join(src,'index.html'),'utf8')).replaceAll('../../assets/','assets/');
  await fs.copyFile(path.join(src,'project.css'),path.join(dest,'project.css'));
  await fs.cp(path.join(src,'media'),path.join(dest,'media'),{recursive:true});
}
await fs.writeFile(path.join(dest,'index.html'),html);
console.log('放映入口 '+path.join(dest,'index.html'));
