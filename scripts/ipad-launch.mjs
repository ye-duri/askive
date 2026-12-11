// Build from the same public entry point as the website. The live origin and API routes stay unchanged.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

export async function makeIPadLaunch(root,index,js,css){
  const assets=new Map();
  async function dataURL(name,type){
    if(!assets.has(name)) assets.set(name,'data:'+type+';base64,'+(await readFile(path.join(root,name))).toString('base64'));
    return assets.get(name);
  }
  for(const [name,mime] of [['christmas/winter-night.webp','image/webp'],['fonts/SUIT-Variable.woff2','font/woff2']]){
    css=css.replaceAll('url(/'+name+')','url('+await dataURL(name,mime)+')');
  }
  let html=index.replace(/<link rel="preload" as="image" href="christmas\/winter-night.webp"[^>]*>/,'');
  for(const [src,name] of [...html.matchAll(/src="(christmas\/(?:[\w-]+\.(?:png|svg))(?:\?[^"]*)?)"/g)].map(m=>[m[0],m[1].split('?')[0]])){
    html=html.replace(src,'src="'+await dataURL(name,name.endsWith('.svg')?'image/svg+xml':'image/png')+'"');
  }
  let previews='';
  for(const id of ['butter','blue','red'])previews+='<meta id="bundled-preview-'+id+'" content="'+await dataURL('christmas/'+id+'-sample.webp','image/webp')+'">';
  if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Embedded asset contains a closing tag');
  html=html.replace(/<!-- kiosk:assets -->[\s\S]*?<!-- \/kiosk:assets -->/,()=>previews+'<style>'+css+'</style><script type="module">'+js+'</script>');
  return Buffer.from(JSON.stringify({schema:1,scriptHash:createHash('sha256').update(js).digest('base64'),html}));
}
