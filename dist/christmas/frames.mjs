// One four-cut strip is shown on screen. Only the print file contains two copies.
export const christmasFrames = [
  {id:'butter',digest:'13b0576fbba5134fe4820664f9fce153ff1273ec7ac3a11a86caceac8fd9e23b',name:'버터',swatch:'#e6ca83'},
  {id:'blue',digest:'650cf7125641175e2e6945460cbadd454cb1fbb66fedb8957a6dacd77670f98b',name:'블루',swatch:'#345793'},
  {id:'red',digest:'4cc57eea09c7b23adf27a7272b7851f94b7304df0e59735542266c7aaad93b74',name:'레드',swatch:'#870e23'}
].map(frame=>({...frame,src:`christmas/${frame.id}.png?v=${frame.digest.slice(0,12)}`,sample:`christmas/${frame.id}-sample.webp${frame.id==='butter'?'?v=butter-knit-all':frame.id==='red'?'?v=reference-crimson-3':''}`,
  sourceWidth:600,sourceHeight:1776,count:4,slots:[140,487,834,1181].map(y=>[28/600,y/1776,544/600,332/1776])}));
export function printPair(strip){
  const sheet=document.createElement('canvas');
  sheet.width=strip.width*2;
  sheet.height=strip.height;
  const ctx=sheet.getContext('2d');
  ctx.drawImage(strip,0,0);
  ctx.drawImage(strip,strip.width,0);

  // One light pixel and one dark pixel keep the cutting guide visible on all three frames.
  const dash=10, gap=14;
  for(let y=-dash/2;y<sheet.height;y+=dash+gap){
    ctx.fillStyle='rgba(255,248,238,0.43)';
    ctx.fillRect(strip.width-1,y,1,dash);
    ctx.fillStyle='rgba(44,39,43,0.38)';
    ctx.fillRect(strip.width,y,1,dash);
  }
  return sheet;
}
