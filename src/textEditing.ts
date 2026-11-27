import type { Anchor, Book, SelectionInfo, TextRange } from './model';
import { makeAnchor, resolveAnchor } from './model';

function textLength(range:Range){const fragment=range.cloneContents();fragment.querySelectorAll('.note-marker,[data-draft]').forEach(n=>n.remove());return fragment.textContent?.length||0;}
export function textPosition(flow:HTMLElement,node:Node,offset:number){
  const element=node.nodeType===3?node.parentElement:node as HTMLElement;
  const part=element?.closest<HTMLElement>('.reading-part');if(!part||!flow.contains(part)||part.tagName==='FIGURE')return null;
  const range=document.createRange();range.selectNodeContents(part);range.setEnd(node,offset);
  return {blockId:part.dataset.block!,offset:Math.min(Number(part.dataset.end),Number(part.dataset.start)+textLength(range))};
}
export function selectionInfo(flow:HTMLElement,range:Range):SelectionInfo|null {
  if(!flow.contains(range.commonAncestorContainer)||range.collapsed)return null;
  const ranges:TextRange[]=[];
  for(const part of flow.querySelectorAll<HTMLElement>('.reading-part')){
    if(part.tagName==='FIGURE'||!range.intersectsNode(part))continue;
    let logical=Number(part.dataset.start);
    const walker=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode as Text;if(!node.parentElement?.closest('.book-run'))continue;
      const length=node.length,offset=logical;logical+=length;
      if(!length||range.comparePoint(node,length)<0||range.comparePoint(node,0)>0)continue;
      const start=offset+(range.startContainer===node?range.startOffset:0),end=offset+(range.endContainer===node?range.endOffset:length);
      if(end<=start)continue;const last=ranges.at(-1);
      if(last&&last.blockId===part.dataset.block&&last.end===start)last.end=end;else ranges.push({blockId:part.dataset.block!,start,end});
    }
  }
  if(!ranges.length)return null;
  const bounds=flow.parentElement!.getBoundingClientRect();const rect=[...range.getClientRects()].find(r=>r.width>0&&r.left>=bounds.left-2&&r.left<bounds.right)||range.getBoundingClientRect();
  const fragment=range.cloneContents();fragment.querySelectorAll('.note-marker,[data-draft]').forEach(n=>n.remove());
  return {text:fragment.textContent||'',ranges,rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}};
}
export function caretAnchor(flow:HTMLElement,book:Book,chapter:number){
  const selection=getSelection();if(!selection?.focusNode||!flow.contains(selection.focusNode))return null;
  const point=textPosition(flow,selection.focusNode,selection.focusOffset);return point?makeAnchor(book,chapter,point.blockId,point.offset):null;
}
export function placeCaret(flow:HTMLElement,book:Book,anchor:Anchor){
  const resolved=resolveAnchor(book,anchor);
  const parts=[...flow.querySelectorAll<HTMLElement>('.reading-part')].filter(p=>p.dataset.block===resolved.blockId);
  const part=parts.find(p=>Number(p.dataset.start)<=resolved.offset&&Number(p.dataset.end)>resolved.offset)||parts.at(-1);if(!part)return;
  const walker=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);let at=Number(part.dataset.start),last:Text|undefined;
  while(walker.nextNode()){
    const node=walker.currentNode as Text;if(node.parentElement?.closest('.note-marker,[data-draft]'))continue;last=node;
    if(at+node.length>resolved.offset){const range=document.createRange();range.setStart(node,Math.max(0,resolved.offset-at));range.collapse(true);flow.focus({preventScroll:true});const sel=getSelection();sel?.removeAllRanges();sel?.addRange(range);return;}at+=node.length;
  }
  if(last){const range=document.createRange();range.setStart(last,last.length);range.collapse(true);getSelection()?.removeAllRanges();getSelection()?.addRange(range);}
}
export function caretAtPoint(x:number,y:number):Range|null {
  const doc=document as Document&{caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null;caretRangeFromPoint?:(x:number,y:number)=>Range|null};
  if(doc.caretPositionFromPoint){const p=doc.caretPositionFromPoint(x,y);if(p){const r=document.createRange();r.setStart(p.offsetNode,p.offset);r.collapse(true);return r;}}
  return doc.caretRangeFromPoint?.(x,y)||null;
}

/** A single glyph-sized caret, rather than WebKit's fragmented column caret. */
export function caretGeometry(flow:HTMLElement,win:HTMLElement,selection:Selection|null){
  if(!selection?.isCollapsed||!selection.rangeCount||!selection.focusNode||!flow.contains(selection.focusNode))return null;
  let node=selection.focusNode,offset=selection.focusOffset;
  const parent=node.nodeType===3?node.parentElement:node as HTMLElement;
  if(!parent||parent.closest('.note-marker,.book-figure,.manual-delimiter'))return null;
  const fontSize=parseFloat(getComputedStyle(parent).fontSize)||parseFloat(getComputedStyle(flow).fontSize);
  const bounds=win.getBoundingClientRect(),columns=getComputedStyle(flow).columnCount==='1'?1:2,gap=parseFloat(getComputedStyle(flow).columnGap),columnWidth=(bounds.width-gap*(columns-1))/columns,stride=columnWidth+gap;
  const place=(r:DOMRect,x=r.left)=>{
    const left=x-bounds.left,column=columns===1||left<=columnWidth+1?0:1,edge=column*stride;
    if(left<edge-1||left>edge+columnWidth+1||r.bottom<=bounds.top||r.top>=bounds.bottom)return null;
    const height=Math.min(Math.max(1,r.height),fontSize*1.25),top=Math.max(0,r.top-bounds.top+(r.height-height)/2);
    return {left:Math.max(edge,Math.min(edge+columnWidth-1,left)),top,height:Math.min(height,bounds.height-top),column};
  };
  const nativeRects=[...selection.getRangeAt(0).getClientRects()].filter(r=>r.height>0&&r.height<=fontSize*1.6&&r.width<=2);
  if(node.nodeType!==3){
    const child=node.childNodes[offset]||node.childNodes[offset-1];
    if(child){const walker=document.createTreeWalker(child,NodeFilter.SHOW_TEXT);const text=child.nodeType===3?child:walker.nextNode();if(text){node=text;offset=selection.focusOffset<selection.focusNode.childNodes.length?0:(text.textContent?.length||0);}}
  }
  if(node.nodeType===3&&node.textContent?.length){
    const length=node.textContent.length,after=offset>=length,index=Math.min(length-1,offset),range=document.createRange();range.setStart(node,index);range.setEnd(node,index+1);
    for(const r of range.getClientRects())if(r.width>0&&r.height>0){const x=after?r.right:r.left;const glyph=place(r,x);if(!glyph)continue;for(const native of nativeRects)if(Math.abs(native.top-r.top)<fontSize*.6&&Math.abs(native.left-x)<fontSize*.6){const result=place(native);if(result)return result;}return glyph;}
  }
  for(const r of nativeRects){const result=place(r);if(result)return result;}
  // Empty inline thoughts still need an insertion mark before typing begins.
  const editor=parent.closest<HTMLElement>('[data-draft]');if(editor&&!editor.textContent)for(const r of editor.getClientRects())if(r.height>0&&r.height<=fontSize*1.6){const result=place(r);if(result)return result;}
  return null;
}
