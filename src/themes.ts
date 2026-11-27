import type { CSSProperties } from 'react';
export const readingThemes=[
  {id:'white',label:'纸白',paper:'#fbfaf7',ink:'#34312d',secondary:'#8c8780',surface:'#fdfcf9',border:'#e5e1d9',control:'#eeece6',accent:'#536f8d',faded:'#c7c2b8',fold:'#75644b0c',selection:'#9fbad657'},
  {id:'warm',label:'暖砂',paper:'#f3ead9',ink:'#493d2e',secondary:'#95856f',surface:'#f8f1e5',border:'#dfd3bd',control:'#e9ddc8',accent:'#806745',faded:'#c2b69f',fold:'#82643c0d',selection:'#b8a07857'},
  {id:'sage',label:'雾绿',paper:'#e9eee6',ink:'#344339',secondary:'#7d8a7e',surface:'#f0f4ed',border:'#d3ddce',control:'#dce5d6',accent:'#547763',faded:'#aebcad',fold:'#4f715b0b',selection:'#94b39b60'},
  {id:'slate',label:'云灰',paper:'#e9edf1',ink:'#35424e',secondary:'#7c8997',surface:'#f1f4f7',border:'#d4dce5',control:'#dce3eb',accent:'#587896',faded:'#b0bac6',fold:'#496a8b0a',selection:'#91acc960'},
  {id:'dark',label:'夜蓝',paper:'#232a34',ink:'#d2d8e1',secondary:'#8a97a8',surface:'#2b3441',border:'#3b4655',control:'#354152',accent:'#9db8d7',faded:'#5d6b7d',fold:'#080d151c',selection:'#7899c35c'}
] as const;
export type Paper=typeof readingThemes[number]['id'];
export const themeFor=(paper:string)=>readingThemes.find(t=>t.id===paper)||readingThemes[0];
// Excalidraw applies invert(93%) + hue-rotate(180deg) to a dark canvas.
// Feed the inverse colour so its displayed paper matches the reading surface.
export function canvasBackground(paper:string){
  return canvasColor(themeFor(paper).paper,paper);
}
export function canvasColor(hex:string,paper:string){
  if(paper!=='dark')return hex;
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  return '#'+[-.574*r+1.43*g+.144*b,.426*r+.43*g+.144*b,.426*r+1.43*g-.856*b].map(v=>Math.max(0,Math.min(255,Math.round((.93-v)/.86*255))).toString(16).padStart(2,'0')).join('');
}
export function themeVariables(paper:string):CSSProperties {
  const t=themeFor(paper);return {'--paper':t.paper,'--ink':t.ink,'--secondary':t.secondary,'--chrome':t.surface,'--separator':t.border,'--control':t.control,'--blue':t.accent,'--faded':t.faded,'--fold':t.fold,'--selection':t.selection} as CSSProperties;
}
