import {build} from 'esbuild';
import {makeIPadLaunch} from './ipad-launch.mjs';
import {readFile, writeFile, mkdir, rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../dist/',import.meta.url)), checking=process.argv.includes('--check');
const options={absWorkingDir:root,bundle:true,minify:true,write:false,target:['safari17','chrome110'],legalComments:'inline'};
const [js,css]=await Promise.all([
  build({...options,stdin:{contents:"import './app.js'; import './delivery.js';",resolveDir:root,loader:'js'},format:'esm',external:['/print/vendor/qrcode.mjs']}),
  build({...options,stdin:{contents:['styles.css','post-office.css','christmas/snow.css','christmas/event.css'].map(f=>'@import "./'+f+'";').join('\n'),resolveDir:root,loader:'css'},plugins:[{
    name:'keep-existing-public-assets',
    setup(b){b.onResolve({filter:/.*/},args=>{
      if(args.kind!=='url-token')return;
      if(/^(?:data:|https?:|\/|#)/.test(args.path))return {path:args.path,external:true};
      return {path:'/'+path.relative(root,path.resolve(args.resolveDir,args.path)).split(path.sep).join('/'),external:true};
    });}
  }]})
]);
const index=path.join(root,'index.html'), html=await readFile(index,'utf8');
const marker=/<!-- kiosk:assets -->[\s\S]*?<!-- \/kiosk:assets -->/;
if(!marker.test(html))throw Error('Missing kiosk:assets marker');
const tags=[],current=new Set();
for(const [name,ext,result] of [['studio','css',css],['kiosk','js',js]]){
  const bytes=result.outputFiles[0].contents, hash=createHash('sha256').update(bytes).digest('hex').slice(0,16);
  const url='startup/'+name+'-'+hash+'.'+ext, dest=path.join(root,url);
  if(checking){if(!(await readFile(dest)).equals(bytes))throw Error('Stale startup bundle: run npm run build:startup');}
  else {await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,bytes);}
  current.add(url);
  tags.push(ext==='css'?`<link rel="stylesheet" href="${url}">`:`<script type="module" src="${url}"></script>`);
  console.log(url,bytes.length+' bytes');
}
const next=html.replace(marker,'<!-- kiosk:assets -->'+tags.join('')+'<!-- /kiosk:assets -->');
if(checking){if(next!==html)throw Error('Stale entry point: run npm run build:startup');}
else {
  await writeFile(index,next);
  // Only remove the generated artifacts referenced by the replaced entry point.
  for(const [old] of html.match(marker)[0].matchAll(/startup\/(?:studio|kiosk)-[a-f0-9]{16}\.(?:css|js)/g))
    if(!current.has(old))await rm(path.join(root,old),{force:true});
}

const pack=await makeIPadLaunch(root,next,js.outputFiles[0].text,css.outputFiles[0].text);
const launch=path.join(root,'ipad','launch.json');
if(checking){if(!(await readFile(launch)).equals(pack))throw Error('Stale iPad launch file: run npm run build:startup');}
else{await mkdir(path.dirname(launch),{recursive:true});await writeFile(launch,pack);}
