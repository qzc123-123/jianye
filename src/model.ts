export type Run = { source:string; start:number; text:string; kind:string; deletedBy:string[]; suppressed?:boolean; src?:string; alt?:string; restoredDeletes?:string[]; color?:string };
export type Block = { id:string; type:string; runs:Run[]; src?:string; alt?:string; notes?:string[] };
export type Chapter = { id:string; title:string; blocks:Block[] };
export type Book = { id:string; title:string; author:string; chapters:Chapter[]; resources:Record<string,{type:string;data:string}>; coverPath?:string; demo?:boolean; formatRevision?:number };
export type Anchor = { chapter:number; blockId:string; offset:number; source?:string; sourceOffset?:number };
export type TextRange = { blockId:string; start:number; end:number };
export type SelectionInfo = { text:string; ranges:TextRange[]; rect:{x:number;y:number;width:number;height:number} };
export type Edit = { id:string; type:'delete'|'insert'|'restore'; label:string; text:string; time:number; active:boolean; blockId?:string; chapter:number; restored?:{source:string;start:number;end:number;deleteIds:string[]}[] };
export type Settings = { columns?:'auto'|'single'|'double'; spacing?:'compact'|'regular'|'relaxed'; fontSize:number; font:'serif'|'sans'; layout:'comfortable'|'original'; paper:'white'|'warm'|'sage'|'slate'|'dark' };
export type Bookmark = { anchor:Anchor; text:string; id:string };
export type Reading = { bookmarks?:Bookmark[]; chapter:number; spread:number; anchor:Anchor|null; mode:'book'|'canvas' };
export type Drawing = { elements:any[]; appState:Record<string,any>; files:Record<string,any> };
export type DocumentData = { version:2; id:string; book:Book; reading:Reading; settings:Settings; history:Edit[]; drawing:Drawing; updated:number };

// Original text keeps its space as a faint trace. Reader-created text and
// paragraph breaks disappear when deleted, but stay in the model for undo.
export const visibleRun=(run:Run)=>!run.suppressed&&!((run.kind==='thought'||run.kind==='break')&&run.deletedBy.length>0);
export const activeRuns=(block:Block)=>block.runs.filter(visibleRun);
export const textOf=(block:Block)=>activeRuns(block).map(run=>run.text).join('');
export const cleanText=(block:Block)=>activeRuns(block).filter(run=>!run.deletedBy.length).map(run=>run.kind==='image'?'':run.text).join('');
export function cleanIndexToOffset(block:Block,index:number){let logical=0,clean=0;for(const run of activeRuns(block)){if(!run.deletedBy.length&&run.kind!=='image'){if(index<clean+run.text.length)return logical+Math.max(0,index-clean);clean+=run.text.length;}logical+=run.text.length;}return logical;}
// Book structure is immutable after import. Edits only change runs inside a block.
const blockIndexes = new WeakMap<Book, Map<string, Block>>();
export function findBlock(book:Book,id:string) {
  let index = blockIndexes.get(book);
  if(!index){
    index=new Map();
    for(const chapter of book.chapters)for(const block of chapter.blocks)index.set(block.id,block);
    blockIndexes.set(book,index);
  }
  return index.get(id);
}
export function searchBook(book:Book,query:string,limit=60){
  const needle=query.trim(),results:{chapter:number;blockId:string;offset:number;end:number;title:string;text:string}[]=[];let more=false;
  if(!needle)return {results,more};
  for(let chapter=0;chapter<book.chapters.length;chapter++)for(const block of book.chapters[chapter].blocks){
    const text=cleanText(block);let from=0,at:number;
    while((at=text.indexOf(needle,from))>=0){if(results.length===limit){more=true;return {results,more};}results.push({chapter,blockId:block.id,offset:cleanIndexToOffset(block,at),end:cleanIndexToOffset(block,at+needle.length-1)+1,title:book.chapters[chapter].title,text:text.slice(Math.max(0,at-20),at+needle.length+80)});from=at+needle.length;}
  }
  return {results,more};
}
export const makeId=()=>crypto.randomUUID();
export function makeAnchor(book:Book,chapter:number,blockId:string,offset:number):Anchor {
  const block=findBlock(book,blockId);let at=0;
  for(const run of block?activeRuns(block):[]){if(offset<at+run.text.length)return {chapter,blockId,offset,source:run.source,sourceOffset:run.start+Math.max(0,offset-at)};at+=run.text.length;}
  return {chapter,blockId,offset};
}
export function resolveAnchor(book:Book,anchor:Anchor):Anchor {
  if(!anchor.source||anchor.sourceOffset===undefined)return anchor;const block=findBlock(book,anchor.blockId);if(!block)return anchor;
  let at=0,fallback:number|undefined;
  for(const run of block.runs){const matches=run.source===anchor.source&&anchor.sourceOffset>=run.start&&anchor.sourceOffset<=run.start+run.text.length;
    const visible=visibleRun(run);
    if(matches){const position=at+(visible?anchor.sourceOffset-run.start:0);if(anchor.sourceOffset<run.start+run.text.length&&visible)return {...anchor,offset:position};fallback=position;}
    if(visible)at+=run.text.length;
  }
  return fallback===undefined?anchor:{...anchor,offset:fallback};
}

export function splitRuns(runs:Run[],offset:number):number {
  let at=0;
  for(let i=0;i<runs.length;i++) {
    const r=runs[i];if(!visibleRun(r))continue;
    if(offset===at)return i;
    if(offset>at&&offset<at+r.text.length){const n=offset-at;runs.splice(i,1,{...r,text:r.text.slice(0,n),deletedBy:[...r.deletedBy]},{...r,start:r.start+n,text:r.text.slice(n),deletedBy:[...r.deletedBy]});return i+1;}
    at+=r.text.length;
  }
  return runs.length;
}

export function deleteText(book:Book,ranges:TextRange[],id:string) {
  for(const part of ranges){const b=findBlock(book,part.blockId);if(!b)continue;splitRuns(b.runs,part.end);splitRuns(b.runs,part.start);let at=0;
    for(const run of b.runs){if(!visibleRun(run))continue;const from=at;at+=run.text.length;if(from>=part.start&&at<=part.end)run.deletedBy=[...new Set([...run.deletedBy,id])];}}
}

export function insertText(book:Book,blockId:string,offset:number,text:string,id:string,kind='thought',sourceStart=0) {
  const block=findBlock(book,blockId);if(!block)return;
  const at=splitRuns(block.runs,offset);block.runs.splice(at,0,{source:id,start:sourceStart,text,kind,deletedBy:[]});
}

export function toggleEdit(book:Book,edit:Edit,active:boolean) {
  const target = book.chapters[edit.chapter];
  for(const chapter of target?[target]:book.chapters)for(const block of chapter.blocks)for(const run of block.runs){
    if(edit.type==='insert'&&run.source===edit.id)run.suppressed=!active;
    if(edit.type==='delete'){
      if(!active&&run.deletedBy.includes(edit.id)){run.restoredDeletes=[...new Set([...(run.restoredDeletes||[]),edit.id])];run.deletedBy=run.deletedBy.filter(id=>id!==edit.id);}
      else if(active&&run.restoredDeletes?.includes(edit.id))run.deletedBy=[...new Set([...run.deletedBy,edit.id])];
    }
    if(edit.type==='restore')for(const r of edit.restored||[])if(run.source===r.source&&run.start>=r.start&&run.start+run.text.length<=r.end){run.deletedBy=active?run.deletedBy.filter(id=>!r.deleteIds.includes(id)):[...new Set([...run.deletedBy,...r.deleteIds])];}
  }
  edit.active=active;
}
export function restoreText(book:Book,ranges:TextRange[]){
  const restored:NonNullable<Edit['restored']>=[];
  for(const part of ranges){const b=findBlock(book,part.blockId);if(!b)continue;splitRuns(b.runs,part.end);splitRuns(b.runs,part.start);let at=0;
    for(const run of b.runs){if(!visibleRun(run))continue;const start=at;at+=run.text.length;if(start>=part.start&&at<=part.end&&run.deletedBy.length){restored.push({source:run.source,start:run.start,end:run.start+run.text.length,deleteIds:[...run.deletedBy]});run.restoredDeletes=[...new Set([...(run.restoredDeletes||[]),...run.deletedBy])];run.deletedBy=[];}}
  }return restored;
}
export function selectionDeleted(book:Book,info:SelectionInfo){let deleted=false,live=false;for(const p of info.ranges){let at=0;for(const run of activeRuns(findBlock(book,p.blockId)!)){const start=at;at+=run.text.length;if(at>p.start&&start<p.end&&run.text.trim()){if(run.deletedBy.length)deleted=true;else live=true;}}}return deleted&&!live;}

/** Visual paragraph boundaries only. No character is removed or rewritten. */
export function paragraphBoundaries(text:string,comfortable=true):number[] {
  const breaks:number[]=[];let start=0;let quoteDepth=0;
  for(let i=0;i<text.length;i++) {
    if(text[i]==='\n'&&text[i+1]==='\n'){breaks.push(i+2);start=i+2;i++;continue;}
    if(!comfortable||text.length<175)continue;
    if('“「『'.includes(text[i]))quoteDepth++;
    if('”」』'.includes(text[i]))quoteDepth=Math.max(0,quoteDepth-1);
    const strong=/[。！？；]/.test(text[i]);
    const clause=/[，：]/.test(text[i])&&i+1-start>=130&&text.length-i>50&&!/[。！？；]/.test(text.slice(i+1,i+46));
    if(!strong&&!clause)continue;
    let end=i+1;while(end<text.length&&'”’」』）'.includes(text[end]))end++;
    const closing=end>i+1;
    if((quoteDepth===0||closing)&&end-start>=82&&text.length-end>=38){breaks.push(end);start=end;i=end-1;if(closing)quoteDepth=0;}
  }
  return [...new Set([0,...breaks,text.length])];
}

export function paragraphParts(block:Block,comfortable=true):{start:number;end:number;runs:Run[]}[] {
  const text=textOf(block);const isParagraph=['p','quote'].includes(block.type);
  const bounds=isParagraph?paragraphBoundaries(text,comfortable):[0,text.length];
  return bounds.slice(0,-1).map((start,i)=>{
    const end=bounds[i+1];let at=0;const runs:Run[]=[];
    for(const run of activeRuns(block)){const from=Math.max(start,at),to=Math.min(end,at+run.text.length);if(to>from)runs.push({...run,start:run.start+from-at,text:run.text.slice(from-at,to-at)});at+=run.text.length;}
    return {start,end,runs};
  });
}

export function initialDocument(book:Book):DocumentData {
  const intro=book.chapters.findIndex(chapter=>chapter.title.includes('引言'));
  return {version:2,id:book.id,book,reading:{chapter:Math.max(0,intro),spread:0,anchor:null,mode:'book'},settings:{fontSize:20,font:'serif',layout:'comfortable',paper:'white'},history:[],drawing:{elements:[],files:{},appState:{viewBackgroundColor:'#fafaf9',currentItemFontFamily:2,currentItemFontSize:20,currentItemRoughness:0,currentItemStrokeColor:'#343434',currentItemStrokeWidth:1,currentItemFillStyle:'solid',currentItemBackgroundColor:'transparent',scrollX:0,scrollY:0,zoom:{value:1}}},updated:Date.now()};
}

export function wrapCanvasText(text:string,width=340,fontSize=20):string {
  const ctx=document.createElement('canvas').getContext('2d')!;ctx.font=`${fontSize}px Helvetica, "PingFang SC", sans-serif`;
  return text.split('\n').map(line=>{let out='',current='';for(const char of line){if(current&&ctx.measureText(current+char).width>width){out+=current+'\n';current=char;}else current+=char;}return out+current;}).join('\n');
}

export function canvasAppState(state:any) {
  const keys=['viewBackgroundColor','scrollX','scrollY','zoom','currentItemFontFamily','currentItemFontSize','currentItemRoughness','currentItemStrokeColor','currentItemStrokeWidth','currentItemFillStyle','currentItemBackgroundColor'];
  return Object.fromEntries(keys.filter(k=>state[k]!==undefined).map(k=>[k,state[k]]));
}
