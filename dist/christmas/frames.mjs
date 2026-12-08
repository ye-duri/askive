// One four-cut strip is shown on screen. Only the print file contains two copies.
export const christmasFrames = [
  {id:'butter',name:'버터 니트',detail:'따뜻한 버터빛 니트',swatch:'#e6ca83'},
  {id:'blue',name:'포스터 블루',detail:'눈 내리는 푸른 겨울밤',swatch:'#345793'},
  {id:'red',name:'크리스마스 레드',detail:'리본처럼 선명한 레드',swatch:'#bd3246'}
].map(frame=>({...frame,src:`christmas/${frame.id}.png${frame.id==='butter'?'?v=butter-knit-all':frame.id==='red'?'?v=poster-red-snow-restored':''}`,sample:`christmas/${frame.id}-sample.webp${frame.id==='butter'?'?v=butter-knit-all':frame.id==='red'?'?v=poster-red-snow-restored':''}`,
  sourceWidth:600,sourceHeight:1776,count:4,slots:[140,487,834,1181].map(y=>[28/600,y/1776,544/600,332/1776])}));
export function printPair(strip){
  const sheet=document.createElement('canvas');sheet.width=strip.width*2;sheet.height=strip.height;
  const ctx=sheet.getContext('2d');ctx.drawImage(strip,0,0);ctx.drawImage(strip,strip.width,0);return sheet;
}
