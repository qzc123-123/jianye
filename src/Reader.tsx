import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Binding } from './Binding';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, CornerDownLeft, MessageSquarePlus, Scissors, WrapText, X, Check, Undo2 } from 'lucide-react';
import type { Anchor, Block, Book, Edit, Reading, Run, SelectionInfo, Settings, TextRange } from './model';
import { activeRuns, deleteText, findBlock, insertText, makeAnchor, makeId, paragraphParts, resolveAnchor, textOf, selectionDeleted, restoreText } from './model';
import { caretAnchor, caretAtPoint, caretGeometry, placeCaret, selectionInfo } from './textEditing';
import { placeExcerpt, writingArea } from './excerptPlacement';
import { deskOf } from './space/connect';
import { animatePageTurn } from './pageTurn';
import { chapterRevision, locatePage, pageMetrics, paginateBook, paginationRevision, type BookPagination } from './pagination';

export type ReaderHandle={ turn:(direction:number)=>void; goToPage:(page:number)=>void; isVisible:(anchor:Anchor)=>boolean; getAnchor:()=>Anchor|null; restore:(anchor:Anchor|null)=>void; clearSelection:()=>void; clipSelection:()=>boolean; deleteSelected:()=>void; commitDraft:()=>void };
type Props={framed:boolean;book:Book;reading:Reading;settings:Settings;revision:number;onEdit:(edit:Edit)=>void;onReading:(patch:Partial<Reading>)=>void;onPages:(first:number,total:number)=>void;onExcerpt:(selection:SelectionInfo,point?:{x:number;y:number},stay?:boolean)=>void;onDragPreview:(active:boolean)=>void;onNotes:(notes:string[])=>void;onSelect?:()=>void;};

const resourceCache=new WeakMap<Book,Map<string,string>>();
const illustrationCache=new Map<string,boolean>();
function adaptIllustration(image:HTMLImageElement){
  const source=image.currentSrc||image.src;let diagram=illustrationCache.get(source);
  if(diagram===undefined){try{const canvas=document.createElement('canvas');canvas.width=48;canvas.height=48;const context=canvas.getContext('2d',{willReadFrequently:true})!;context.drawImage(image,0,0,48,48);const pixels=context.getImageData(0,0,48,48).data;let white=0,colored=0,middle=0;
    for(let i=0;i<pixels.length;i+=4){const r=pixels[i],g=pixels[i+1],b=pixels[i+2],max=Math.max(r,g,b),min=Math.min(r,g,b);if(min>230&&max-min<20)white++;else if(min>55&&max<230)middle++;if(max-min>30)colored++;}
    diagram=white/2304>.66&&colored/2304<.045&&middle/2304<.25;
  }catch{diagram=false;}illustrationCache.set(source,diagram);}
  image.classList.toggle('paper-illustration',diagram);
}
function imageBytes(data:string) {
  // Avoid constructing an intermediate JS array for every image on older Macs.
  const bytes=Uint8Array as typeof Uint8Array & {fromBase64?:(s:string)=>Uint8Array<ArrayBuffer>};
  if(bytes.fromBase64)return bytes.fromBase64(data);
  const binary=atob(data),output=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)output[i]=binary.charCodeAt(i);
  return output;
}
export function bookImage(book:Book,path?:string){
  if(!path)return '';
  let cache=resourceCache.get(book);
  if(!cache){cache=new Map();resourceCache.set(book,cache);}
  if(cache.has(path))return cache.get(path)!;
  const resource=book.resources[path];
  if(!resource)return '';
  const url=URL.createObjectURL(new Blob([imageBytes(resource.data)],{type:resource.type}));
  cache.set(path,url);
  return url;
}
export function releaseBookImages(book:Book){const cache=resourceCache.get(book);if(cache)for(const url of cache.values()){URL.revokeObjectURL(url);illustrationCache.delete(url);}resourceCache.delete(book);}

function pointInText(node: HTMLElement, offset: number) {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let at = 0, last: Text | undefined;
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (text.parentElement?.closest('.note-marker,[data-draft]')) continue;
    if (at + text.length > offset) {
      const local = Math.max(0, offset - at);
      range.setStart(text, local);
      range.setEnd(text, local + 1);
      return range.getBoundingClientRect();
    }
    if (text.length) last = text;
    at += text.length;
  }
  if (!last) return node.getClientRects()[0];
  range.setStart(last, last.length - 1);
  range.setEnd(last, last.length);
  return range.getBoundingClientRect();
}

// Column flow orders blocks from left to right. Seek the first intersecting
// block, then the first glyph in view, including mid-paragraph page breaks.
function firstVisibleAnchor(book: Book, chapter: number, flow: HTMLElement, win: HTMLElement) {
  const bounds = win.getBoundingClientRect(), blocks = flow.children;
  let lo = 0, hi = blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (blocks[mid].getBoundingClientRect().right <= bounds.left + 1) lo = mid + 1;
    else hi = mid;
  }
  const range = document.createRange();
  for (let i = lo; i < blocks.length; i++) {
    const node = blocks[i] as HTMLElement, rect = node.getBoundingClientRect();
    if (rect.left >= bounds.right) break;
    if (rect.right <= bounds.left) continue;
    if (node.tagName === 'FIGURE') return { chapter, blockId: node.dataset.block!, offset: 0 };
    let offset = Number(node.dataset.start);
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      if (!text.parentElement?.closest('.book-run')) continue;
      const charRect = (n: number) => {
        range.setStart(text, n);
        range.setEnd(text, n + 1);
        return range.getBoundingClientRect();
      };
      let start = 0, end = text.length;
      if (end && charRect(0).right < bounds.left - 1) {
        while (start < end) {
          const mid = (start + end) >>> 1;
          if (charRect(mid).right < bounds.left - 1) start = mid + 1;
          else end = mid;
        }
      }
      for (let n = start; n < text.length; n++) {
        const r = charRect(n);
        if (r.left >= bounds.right) break;
        if (r.width > 0 && r.height > 0 && r.left >= bounds.left - 1 && r.right <= bounds.right + 1 &&
            r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1)
          return makeAnchor(book, chapter, node.dataset.block!, offset + n);
      }
      offset += text.length;
    }
  }
  return { chapter, blockId: book.chapters[chapter].blocks[0].id, offset: 0 };
}

function ExcerptPreview({ text, x, y }: { text: string; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  useLayoutEffect(() => {
    const card = ref.current!;
    const measure = () => setSize({ width: card.offsetWidth, height: card.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  const pos = placeExcerpt(writingArea(innerWidth, innerHeight), { x: x + 12, y: y + 12 }, size.width, size.height);
  return (
    <div ref={ref} className="excerpt-ghost" style={{transform: `translate3d(${pos.x}px,${pos.y}px,0) scale(${pos.scale})`}}>
      {text}<span className="copy-badge">+</span>
    </div>
  );
}

export const Reader=forwardRef<ReaderHandle,Props>(function Reader(props,ref){
  const {book,reading,settings,revision}=props;const propsRef=useRef(props);propsRef.current=props;
  const windowRef=useRef<HTMLDivElement>(null),flowRef=useRef<HTMLElement>(null),selectionRef=useRef<SelectionInfo|null>(null);
  const geometry=useRef({stride:0,count:2,pages:2,spread:reading.spread});
  const lastAnchor=useRef<Anchor|null>(reading.anchor);
  const [toolbar,setToolbar]=useState<SelectionInfo|null>(null);
  const [draft,setDraft]=useState<{blockId:string;offset:number}|null>(null);const draftRef=useRef(draft);draftRef.current=draft;
  const draftText=useRef('');const editorRef=useRef<HTMLSpanElement>(null);
  const [drag,setDrag]=useState<{text:string;x:number;y:number;left:boolean}|null>(null);
  const dragRef=useRef<{selection:SelectionInfo;startX:number;startY:number;moved:boolean;preview:boolean;domRange:Range}|null>(null);
  const leafAnimation=useRef<{cancel:()=>void}|null>(null);
  const pendingCaret=useRef<Anchor|null>(null),composition=useRef<{point:Anchor;selection:SelectionInfo|null}|null>(null),lastComposition=useRef({text:'',time:0});
  const typing=useRef<{edit:Edit;next:number;sourceEnd:number}|null>(null);
  const pointerId=useRef(0);
  const selecting=useRef<{start:Range;x:number;y:number}|null>(null);
  const caretRef=useRef<HTMLSpanElement>(null),caretFrame=useRef(0);
  const wheelGesture=useRef({time:0,distance:0,turned:false});
  const [domEpoch,setDomEpoch]=useState(0);
  const [pagination,setPagination]=useState({chapter:reading.chapter,first:1,total:2,columns:2});
  const [numbering,setNumbering]=useState<{layout:string;map:BookPagination}|null>(null);
  const pendingTurn=useRef<{chapter:number;spread:number;direction:number}|null>(null);
  const [size,setSize]=useState('');
  const layout=[size,settings.font,settings.fontSize,settings.spacing,settings.columns,settings.layout].join('|');
  const bookPages=numbering?.layout===layout?numbering.map:null;
  const chapter=book.chapters[reading.chapter];
  const layoutRevision=paginationRevision(),contentRevision=chapterRevision(chapter);
  const mediaFrame=useRef(0);

  function drawPage(){
    const g=geometry.current,chapter=propsRef.current.reading.chapter;
    // The transform must settle before reading the new anchor, even when
    // accessibility styles assign a tiny transition duration to every node.
    flowRef.current!.style.transform=`translate3d(${-g.spread*g.pages*g.stride}px,0,0)`;
    const first=g.spread*g.pages+1;
    setPagination(p=>p.chapter===chapter&&p.first===first&&p.total===g.count&&p.columns===g.pages
      ?p:{chapter,first,total:g.count,columns:g.pages});
  }

  function anchorSpread(anchor:Anchor,stride:number,pages:number) {
    const flow=flowRef.current, current=propsRef.current;
    if(!flow||!stride||anchor.chapter!==current.reading.chapter)return null;
    const {blockId,offset}=resolveAnchor(current.book,anchor);
    const nodes=[...flow.querySelectorAll<HTMLElement>(`.reading-part[data-block="${CSS.escape(blockId)}"]`)];
    const node=nodes.find(n=>Number(n.dataset.start)<=offset&&Number(n.dataset.end)>offset)||nodes.at(-1);
    if(!node)return null;
    const rect=pointInText(node,offset-Number(node.dataset.start));
    return rect?Math.floor(Math.max(0,rect.left-flow.getBoundingClientRect().left+2)/(stride*pages)):null;
  }

  function isVisible(anchor:Anchor) {
    const {spread,stride,pages}=geometry.current;
    return anchorSpread(anchor,stride,pages)===spread;
  }

  function restore(anchor:Anchor|null){
    const win=windowRef.current,flow=flowRef.current;
    if(!win||!flow)return;
    const {pages,gap,stride}=pageMetrics(flow,win);
    if(!stride)return;
    const count=Math.max(pages,Math.round((flow.scrollWidth+gap)/stride));
    const target=anchor?anchorSpread(anchor,stride,pages):null;
    if(target!==null)lastAnchor.current=anchor;
    const spread=target??geometry.current.spread;
    geometry.current={stride,count,pages,spread:Math.min(Math.max(0,spread),Math.ceil(count/pages)-1)};
    drawPage();
    if(target!==null && propsRef.current.reading.spread!==geometry.current.spread)
      propsRef.current.onReading({spread:geometry.current.spread});
    scheduleCaret();
  }

  function getAnchor():Anchor|null {
    const flow=flowRef.current,win=windowRef.current;
    if(!flow||!win)return null;
    const current=propsRef.current;
    return firstVisibleAnchor(current.book,current.reading.chapter,flow,win);
  }
  function stopPointer(){
    selecting.current=null;dragRef.current=null;setDrag(null);propsRef.current.onDragPreview(false);
    const flow=flowRef.current;if(flow?.hasPointerCapture(pointerId.current))flow.releasePointerCapture(pointerId.current);
  }
  function updateCaret(){
    const caret=caretRef.current,flow=flowRef.current,win=windowRef.current;if(!caret||!flow||!win)return;
    const active=document.activeElement;
    const rect=propsRef.current.reading.mode==='book'&&document.hasFocus()&&(active===flow||!!active&&flow.contains(active))&&!dragRef.current?caretGeometry(flow,win,getSelection()):null;
    caret.dataset.visible=String(!!rect);if(rect){const node=getSelection()?.focusNode,element=node?.nodeType===3?node.parentElement:node as HTMLElement|null;Object.assign(caret.style,{left:`${rect.left}px`,top:`${rect.top}px`,height:`${rect.height}px`,backgroundColor:getComputedStyle(element||flow).color});caret.dataset.column=String(rect.column);}
  }
  function scheduleCaret(){cancelAnimationFrame(caretFrame.current);caretFrame.current=requestAnimationFrame(updateCaret);}
  function clearSelection(){stopPointer();selectionRef.current=null;setToolbar(null);getSelection()?.removeAllRanges();if(caretRef.current)caretRef.current.dataset.visible='false';}
  function rememberPage(){
    lastAnchor.current=getAnchor();
    propsRef.current.onReading({spread:geometry.current.spread,anchor:lastAnchor.current});
  }
  function moveTo(chapter:number,spread:number,direction:number){
    leafAnimation.current?.cancel();
    deskOf(windowRef.current!)?.beforeTurn();
    clearSelection();
    flowRef.current?.blur();
    typing.current=null;
    if(chapter!==reading.chapter){
      pendingTurn.current={chapter,spread,direction};
      lastAnchor.current=null;
      propsRef.current.onReading({chapter,spread:spread===Number.MAX_SAFE_INTEGER?0:spread,anchor:null});
      return;
    }
    pendingTurn.current=null;
    const g=geometry.current;
    g.spread=Math.max(0,Math.min(spread,Math.ceil(g.count/g.pages)-1));
    drawPage();
    rememberPage();
    leafAnimation.current=animatePageTurn(windowRef.current!,direction);
  }
  function turn(direction:number){
    if(draftRef.current||!direction)return;
    const g=geometry.current,spread=g.spread+direction;
    if(spread<0){
      if(reading.chapter>0){
        const previous=reading.chapter-1;
        // A fast backward turn may arrive before full-book numbering finishes.
        const end=bookPages?(bookPages.offsets[reading.chapter]-bookPages.offsets[previous])/bookPages.columns-1:Number.MAX_SAFE_INTEGER;
        moveTo(previous,end,direction);
      }
    }else if(spread>=Math.ceil(g.count/g.pages)){
      if(reading.chapter<book.chapters.length-1)moveTo(reading.chapter+1,0,direction);
    }else moveTo(reading.chapter,spread,direction);
  }
  function goToPage(page:number){
    if(!bookPages||!Number.isFinite(page)||draftRef.current)return;
    const {chapter,spread}=locatePage(bookPages,page);
    const direction=chapter-reading.chapter||spread-geometry.current.spread;
    if(direction)moveTo(chapter,spread,direction);
  }
  function reflow(){
    const current=propsRef.current.reading;
    const target=pendingTurn.current;
    if(target&&target.chapter===current.chapter&&!current.anchor){
      if(target.direction){
        leafAnimation.current=animatePageTurn(windowRef.current!,target.direction);
        target.direction=0;
      }
      geometry.current.spread=target.spread;
      restore(null);
      // Final image dimensions can move the requested spread. Defer recording
      // a character anchor until it is safe to discard the page target.
      if([...flowRef.current!.querySelectorAll('img')].every(image=>image.complete)){
        pendingTurn.current=null;
        rememberPage();
      }
    }else{
      pendingTurn.current=null;
      restore(lastAnchor.current||current.anchor);
    }
  }
  function imageReady(event:React.SyntheticEvent<HTMLImageElement>){
    if(event.type==='load')adaptIllustration(event.currentTarget);
    if(!mediaFrame.current)mediaFrame.current=requestAnimationFrame(()=>{mediaFrame.current=0;reflow();});
  }

  useImperativeHandle(ref,()=>({turn,goToPage,getAnchor,isVisible,restore,clearSelection,clipSelection:()=>sendSelection(true),deleteSelected:()=>removeSelected(true),commitDraft:()=>finishThought(false,false)}));
  useLayoutEffect(()=>{
    setToolbar(null);
    geometry.current.spread=reading.spread;
    lastAnchor.current=reading.anchor;
    reflow();
    if(pendingCaret.current&&flowRef.current){
      placeCaret(flowRef.current,book,pendingCaret.current);
      pendingCaret.current=null;
    }
    if(windowRef.current){windowRef.current.scrollLeft=0;windowRef.current.parentElement!.scrollLeft=0;}
    updateCaret();
  },[chapter,revision,settings.fontSize,settings.font,settings.layout,settings.columns,settings.spacing,domEpoch]);
  useLayoutEffect(()=>{
    if(pagination.chapter!==reading.chapter)return;
    if(bookPages&&bookPages.columns===pagination.columns)
      propsRef.current.onPages(bookPages.offsets[pagination.chapter]+pagination.first,bookPages.total);
    else propsRef.current.onPages(1,0);
  },[pagination,bookPages,reading.chapter]);
  useEffect(()=>{
    const observer=new ResizeObserver(()=>{
      const win=windowRef.current,flow=flowRef.current;
      if(!win||!flow)return;
      reflow();
      const {width,height,pages,gap}=pageMetrics(flow,win);
      setSize([width,height,pages,gap].join(':'));
    });
    if(windowRef.current)observer.observe(windowRef.current);
    return()=>{observer.disconnect();cancelAnimationFrame(mediaFrame.current);};
  },[]);
  useEffect(()=>{
    if(!size)return;
    let cancelled=false;
    // Group key repeats and live window resizing into a single measurement.
    const timer=setTimeout(()=>{
      if(flowRef.current&&windowRef.current)paginateBook(book,settings,flowRef.current,windowRef.current,
        path=>bookImage(book,path),()=>cancelled).then(map=>{if(map&&!cancelled)setNumbering({layout,map});});
    },numbering?95:0);
    return()=>{cancelled=true;clearTimeout(timer);};
  },[book,layoutRevision,settings.fontSize,settings.font,settings.layout,settings.columns,settings.spacing,size]);
  useEffect(()=>{const visibility=()=>{if(document.hidden)leafAnimation.current?.cancel();};document.addEventListener('visibilitychange',visibility);return()=>document.removeEventListener('visibilitychange',visibility);},[]);
  const turnRef=useRef(turn);turnRef.current=turn;
  useEffect(()=>{const surface=windowRef.current?.closest('.reader-view');if(!surface)return;const wheel=(event:Event)=>{const e=event as WheelEvent;if(propsRef.current.reading.mode!=='book'||draftRef.current||composition.current||dragRef.current||e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY)*1.2||Math.abs(e.deltaX)<.5||!getSelection()?.isCollapsed)return;e.preventDefault();const now=performance.now(),gesture=wheelGesture.current;if(now-gesture.time>190){gesture.distance=0;gesture.turned=false;}gesture.time=now;if(gesture.turned)return;gesture.distance+=e.deltaX;if(Math.abs(gesture.distance)>45){gesture.turned=true;turnRef.current(gesture.distance>0?1:-1);}};surface.addEventListener('wheel',wheel,{passive:false});return()=>surface.removeEventListener('wheel',wheel);},[]);
  useEffect(()=>{if(draft){requestAnimationFrame(()=>{restore(lastAnchor.current);editorRef.current?.focus();});}},[draft]);

  function capture(show=true):SelectionInfo|null {
    if(draftRef.current||propsRef.current.reading.mode!=='book')return null;const sel=getSelection();if(!sel?.rangeCount||sel.isCollapsed){selectionRef.current=null;setToolbar(null);return null;}
    const flow=flowRef.current;if(!flow)return null;let info=selectionInfo(flow,sel.getRangeAt(0));if(info){const expected=info.ranges.map(p=>{const block=findBlock(propsRef.current.book,p.blockId);return block?textOf(block).slice(p.start,p.end):'';}).join('');if(expected.replace(/\s/g,'')!==info.text.replace(/\s/g,''))info=null;}if(info&&!selectionRef.current)propsRef.current.onSelect?.();selectionRef.current=info;if(show)setToolbar(info);return info;
  }
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>;
    const changed=()=>{scheduleCaret();if(!dragRef.current&&!selecting.current&&!draftRef.current&&!composition.current){clearTimeout(timer);timer=setTimeout(()=>{capture();if(windowRef.current)windowRef.current.scrollLeft=0;},40);}};
    const move=(e:PointerEvent)=>{if(!selecting.current&&!dragRef.current)return;if(e.pointerId!==pointerId.current)return;if(e.buttons!==1){stopPointer();capture();scheduleCaret();return;}if(selecting.current){const win=windowRef.current!,b=win.getBoundingClientRect(),r=caretAtPoint(Math.max(b.left+1,Math.min(b.right-1,e.clientX)),Math.max(b.top+1,Math.min(b.bottom-1,e.clientY)));if(r&&flowRef.current?.contains(r.startContainer)){const a=selecting.current.start;getSelection()?.setBaseAndExtent(a.startContainer,a.startOffset,r.startContainer,r.startOffset);win.scrollLeft=0;}return;}const current=dragRef.current;if(!current)return;if(Math.hypot(e.clientX-current.startX,e.clientY-current.startY)>6)current.moved=true;if(current.moved){if(!current.preview&&e.clientX<Math.min(200,innerWidth*.16)){current.preview=true;lastAnchor.current=getAnchor();propsRef.current.onReading({anchor:lastAnchor.current});propsRef.current.onDragPreview(true);}setDrag({text:current.selection.text,x:e.clientX,y:e.clientY,left:current.preview});}};
    const up=(e:PointerEvent)=>{if(e.pointerId!==pointerId.current)return;if(selecting.current){stopPointer();capture();scheduleCaret();return;}const current=dragRef.current;if(!current)return;stopPointer();if(current.moved&&current.preview){propsRef.current.onExcerpt(current.selection,{x:e.clientX,y:e.clientY});clearSelection();}else if(!current.moved){const r=caretAtPoint(e.clientX,e.clientY);if(r&&flowRef.current?.contains(r.startContainer)){flowRef.current.focus({preventScroll:true});getSelection()?.removeAllRanges();getSelection()?.addRange(r);}}capture();scheduleCaret();};
    const cancel=()=>{if(!selecting.current&&!dragRef.current)return;const range=dragRef.current?.domRange;stopPointer();if(range)requestAnimationFrame(()=>{flowRef.current?.focus({preventScroll:true});getSelection()?.removeAllRanges();getSelection()?.addRange(range);capture();scheduleCaret();});else{selectionRef.current=null;setToolbar(null);getSelection()?.removeAllRanges();scheduleCaret();}};
    const blur=()=>{stopPointer();if(caretRef.current)caretRef.current.dataset.visible='false';};
    const visibility=()=>{if(document.hidden)blur();else scheduleCaret();};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&dragRef.current){e.preventDefault();e.stopPropagation();cancel();}};
    document.addEventListener('selectionchange',changed);document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',cancel);
    document.addEventListener('keydown',key,true);
    const flow=flowRef.current;flow?.addEventListener('lostpointercapture',cancel);window.addEventListener('blur',blur);window.addEventListener('focus',scheduleCaret);document.addEventListener('visibilitychange',visibility);
    return()=>{clearTimeout(timer);cancelAnimationFrame(caretFrame.current);leafAnimation.current?.cancel();flow?.removeEventListener('lostpointercapture',cancel);window.removeEventListener('blur',blur);window.removeEventListener('focus',scheduleCaret);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('selectionchange',changed);document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',cancel);document.removeEventListener('keydown',key,true);};
  },[]);
  function pointerDown(e:React.MouseEvent){
    if(e.button!==0||draftRef.current||e.detail>1||(e.target as HTMLElement).closest('button'))return;
    const flow=flowRef.current!,sel=getSelection();
    if (!e.shiftKey && sel?.rangeCount && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const hitSelection = flow.contains(range.commonAncestorContainer) &&
        [...range.getClientRects()].some(r => e.clientX >= r.left && e.clientX <= r.right &&
          e.clientY >= r.top && e.clientY <= r.bottom);
      const current = hitSelection ? capture(false) : null;
      if (current) {
        e.preventDefault();
        setToolbar(null);
        const preview = current.ranges.map(({blockId, start, end}, i) => {
          const block = findBlock(book, blockId)!;
          const lineBreak = i > 0 && current.ranges[i-1].blockId !== blockId ? '\n' : '';
          return lineBreak + textOf(block).slice(start, end);
        }).join('');
        dragRef.current = {
          selection: {...current, text: preview}, startX: e.clientX, startY: e.clientY,
          moved: false, preview: false, domRange: range.cloneRange(),
        };
        flow.setPointerCapture(pointerId.current);
        return;
      }
    }
    const hit=caretAtPoint(e.clientX,e.clientY);if(!hit||!flow.contains(hit.startContainer))return;
    const start=e.shiftKey&&sel?.anchorNode&&flow.contains(sel.anchorNode)?(()=>{const r=document.createRange();r.setStart(sel.anchorNode!,sel.anchorOffset);r.collapse(true);return r;})():hit.cloneRange();
    e.preventDefault();flow.focus({preventScroll:true});windowRef.current!.scrollLeft=0;sel?.setBaseAndExtent(start.startContainer,start.startOffset,hit.startContainer,hit.startOffset);selectionRef.current=null;setToolbar(null);selecting.current={start,x:e.clientX,y:e.clientY};flow.setPointerCapture(pointerId.current);updateCaret();
  }

  function commit(edit:Edit){lastAnchor.current=getAnchor();propsRef.current.onReading({anchor:lastAnchor.current});propsRef.current.onEdit(edit);clearSelection();}
  function removeSelected(keepCaret=false){const info=capture(false);if(!info)return;typing.current=null;const id=makeId(),point=info.ranges[0],block=findBlock(book,point.blockId);let cursor=0,containsOriginal=false;for(const run of block?activeRuns(block):[]){const end=cursor+run.text.length;if(end>point.start&&cursor<point.end&&run.kind!=='thought'&&run.kind!=='break')containsOriginal=true;cursor=end;}deleteText(book,info.ranges,id);pendingCaret.current=keepCaret?makeAnchor(book,reading.chapter,point.blockId,point.start):null;commit({id,type:'delete',blockId:point.blockId,label:containsOriginal?'删去原文':'删去想法',text:info.text,time:Date.now(),active:true,chapter:reading.chapter});if(!keepCaret)flowRef.current?.blur();}
  function restoreSelected(){const info=capture(false);if(!info)return;const restored=restoreText(book,info.ranges);if(!restored.length)return;pendingCaret.current=null;commit({id:makeId(),type:'restore',blockId:info.ranges[0].blockId,label:'恢复选中文字',text:info.text,time:Date.now(),active:true,chapter:reading.chapter,restored});flowRef.current?.blur();}
  function deleteAtCaret(direction:'backward'|'forward',unit='character'){
    if(capture(false)){removeSelected(true);return;}const flow=flowRef.current,sel=getSelection();if(!flow||!sel?.isCollapsed||!sel?.focusNode||!flow.contains(sel.focusNode))return;
    const anchor=caretAnchor(flow,book,reading.chapter);if(!anchor)return;
    // Faded source keeps its width, but repeated Delete should advance to live text.
    const block=findBlock(book,anchor.blockId);if(block){let at=0;const resolved=resolveAnchor(book,anchor);let offset=resolved.offset;const runs=activeRuns(block);const spans=runs.map(run=>{const item={run,start:at,end:at+run.text.length};at=item.end;return item;});
      if(direction==='forward'){for(const span of spans)if(span.end>offset){if(!span.run.deletedBy.length)break;offset=span.end;}}
      else for(const span of [...spans].reverse())if(span.start<offset){if(!span.run.deletedBy.length)break;offset=span.start;}
      if(offset!==resolved.offset)placeCaret(flow,book,makeAnchor(book,reading.chapter,anchor.blockId,offset));
    }
    (sel as Selection&{modify:(alter:string,direction:string,unit:string)=>void}).modify('extend',direction,unit);
    if(capture(false))removeSelected(true);
  }
  function writeAtCaret(text:string,kind='thought',point?:Anchor,selected?:SelectionInfo|null){
    if(!text)return;const flow=flowRef.current;if(!flow)return;const info=selected===undefined?capture(false):selected;
    const insertion=point||(info?makeAnchor(book,reading.chapter,info.ranges[0].blockId,info.ranges[0].start):caretAnchor(flow,book,reading.chapter));if(!insertion)return;
    const at=resolveAnchor(book,insertion);
    if(info){const id=makeId();deleteText(book,info.ranges,id);propsRef.current.onEdit({id,type:'delete',blockId:info.ranges[0].blockId,label:'替换时删去原文',text:info.text,time:Date.now(),active:true,chapter:reading.chapter});typing.current=null;}
    const previous=typing.current,now=Date.now();const continuing=kind==='thought'&&previous&&previous.edit.active&&previous.edit.blockId===at.blockId&&previous.next===at.offset&&now-previous.edit.time<1400;
    const edit:Edit=continuing?previous.edit:{id:makeId(),type:'insert',label:kind==='break'?'手动分段':'写入想法',text:'',blockId:at.blockId,time:now,active:true,chapter:reading.chapter};
    const sourceStart=continuing?previous.sourceEnd:0;
    insertText(book,at.blockId,at.offset,text,edit.id,kind,sourceStart);edit.text+=text;edit.time=now;
    typing.current=kind==='thought'?{edit,next:at.offset+text.length,sourceEnd:sourceStart+text.length}:null;
    pendingCaret.current=makeAnchor(book,reading.chapter,at.blockId,at.offset+text.length);commit(edit);
  }
  const beforeInputRef=useRef<(e:InputEvent)=>void>(()=>{});
  beforeInputRef.current=(e:InputEvent)=>{
    if(draftRef.current||composition.current||e.isComposing||e.inputType==='insertCompositionText')return;
    if(!e.cancelable)return;e.preventDefault();
    if(e.inputType==='insertText'){
      if(Date.now()-lastComposition.current.time<80&&e.data===lastComposition.current.text)return;
      writeAtCaret(e.data||'');
    }else if(e.inputType==='insertParagraph'||e.inputType==='insertLineBreak')writeAtCaret('\n\n','break');
    else if(e.inputType.startsWith('delete'))deleteAtCaret(e.inputType.includes('Forward')?'forward':'backward',e.inputType.includes('Word')?'word':e.inputType.includes('Line')?'lineboundary':'character');
    else if(e.inputType==='historyUndo'||e.inputType==='historyRedo')document.dispatchEvent(new CustomEvent('jianye-history',{detail:{redo:e.inputType==='historyRedo'}}));
  };
  useEffect(()=>{const node=flowRef.current;if(!node)return;const input=(e:Event)=>beforeInputRef.current(e as InputEvent);node.addEventListener('beforeinput',input);return()=>node.removeEventListener('beforeinput',input);},[domEpoch]);
  function keyDown(e:React.KeyboardEvent){
    if(draftRef.current||e.nativeEvent.isComposing||composition.current)return;
    if(e.key==='Escape'){e.preventDefault();clearSelection();flowRef.current?.blur();return;}
    if(e.key==='PageDown'||e.key==='PageUp'){e.preventDefault();turn(e.key==='PageDown'?1:-1);return;}
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();typing.current=null;document.dispatchEvent(new CustomEvent('jianye-history',{detail:{redo:e.shiftKey}}));return;}
    if(e.key==='Backspace'||e.key==='Delete'){e.preventDefault();deleteAtCaret(e.key==='Backspace'?'backward':'forward',e.metaKey?'lineboundary':e.altKey?'word':'character');}
  }
  function compositionStart(){const flow=flowRef.current;if(!flow||draftRef.current)return;const info=capture(false);const point=info?makeAnchor(book,reading.chapter,info.ranges[0].blockId,info.ranges[0].start):caretAnchor(flow,book,reading.chapter);if(point)composition.current={point,selection:info};setToolbar(null);}
  function compositionEnd(e:React.CompositionEvent){const pending=composition.current;if(!pending)return;composition.current=null;lastComposition.current={text:e.data,time:Date.now()};setDomEpoch(n=>n+1);if(e.data)writeAtCaret(e.data,'thought',pending.point,pending.selection);}
  function sendSelection(stay:boolean){
    const info=capture(false);
    if(!info||!info.text.trim())return false;
    props.onExcerpt(info,undefined,stay);
    clearSelection();
    flowRef.current?.blur();
    return true;
  }
  function manualSplit(){const part=selectionRef.current?.ranges[0];if(!part)return;const id=makeId();insertText(book,part.blockId,part.start,'\n\n',id,'break');commit({id,type:'insert',label:'手动分段',text:'在选中位置分段',blockId:part.blockId,time:Date.now(),active:true,chapter:reading.chapter});}
  function startThought(){const part=selectionRef.current?.ranges.at(-1);if(!part)return;lastAnchor.current=getAnchor();draftText.current='';setDraft({blockId:part.blockId,offset:part.end});setToolbar(null);getSelection()?.removeAllRanges();}
  function finishThought(cancel=false,restoreAfter=true){const current=draftRef.current;if(!current)return;draftRef.current=null;const text=editorRef.current?.innerText||draftText.current;setDraft(null);if(!cancel&&text.trim()){const id=makeId();insertText(book,current.blockId,current.offset,text,id);propsRef.current.onEdit({id,type:'insert',label:'写入想法',text,blockId:current.blockId,time:Date.now(),active:true,chapter:reading.chapter});}clearSelection();if(restoreAfter)requestAnimationFrame(()=>restore(lastAnchor.current));}

  function renderRun(run:Run,key:string){return <span key={key} className={`book-run ${run.kind==='thought'?'own-thought':''} ${run.kind==='break'?'manual-delimiter':''} ${run.deletedBy.length?'faded-text':''}`} data-source={run.source} style={run.deletedBy.length?undefined:{color:run.color}}>
    {run.kind==='image'?<><span className="image-marker">{'\ufffc'}</span><img className="inline-formula" src={bookImage(book,run.src)} alt={run.alt||''} onLoad={imageReady} onError={imageReady}/></>:run.text}
  </span>;}
  function content(block:Block,part:{start:number;end:number;runs:Run[]},last:boolean){
    const result:React.ReactNode[]=[];let at=part.start;let done=false;const draftHere=draft?.blockId===block.id&&draft.offset>=part.start&&(draft.offset<part.end||part.end===textOf(block).length);
    for(let i=0;i<part.runs.length;i++){const run=part.runs[i];const end=at+run.text.length;
      if(draftHere&&draft&&!done&&draft.offset>=at&&draft.offset<=end){const local=draft.offset-at;if(local)result.push(renderRun({...run,text:run.text.slice(0,local)},`${i}-a`));result.push(<span key="draft" ref={editorRef} contentEditable suppressContentEditableWarning className="inline-editor" data-draft="true" role="textbox" aria-label="自己的想法" onInput={e=>{draftText.current=e.currentTarget.innerText;}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();finishThought(true);}if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();finishThought();}}}/>);if(local<run.text.length)result.push(renderRun({...run,text:run.text.slice(local)},`${i}-b`));done=true;}
      else result.push(renderRun(run,String(i)));at=end;}
    if(last&&block.notes?.length)result.push(<button key="note" className="note-marker" aria-label="查看注释" onClick={()=>propsRef.current.onNotes(block.notes!)}>注</button>);
    return result;
  }

  // Page turns, selection handles, drag previews and transient save state must
  // not rebuild the chapter. Edits are tracked separately from navigation.
  const chapterContent=useMemo(()=>chapter.blocks.flatMap((block,bi)=>{
    if(block.type==='image')return [
      <figure key={block.id} className="reading-part book-figure" data-block={block.id} data-start="0" data-end="0">
        <img src={bookImage(book,block.src)} alt={block.alt||''} onLoad={imageReady} onError={imageReady}/>
        {block.alt&&block.alt.length<80?<figcaption>{block.alt}</figcaption>:null}
      </figure>
    ];
    const parts=paragraphParts(block,settings.layout==='comfortable');
    const Tag=block.type==='h1'||(block.type==='h2'&&bi===0)?'h1':block.type==='h2'?'h2':block.type==='quote'?'blockquote':'p';
    return parts.map((part,i)=>
      <Tag key={`${block.id}-${part.start}`} className={`reading-part ${block.type==='li'?'list-paragraph':''} ${bi===1&&block.type==='h2'?'chapter-subtitle':''}`}
        data-block={block.id} data-start={part.start} data-end={part.end}>
        {content(block,part,i===parts.length-1)}
      </Tag>
    );
  }),[chapter,contentRevision,settings.layout,draft,domEpoch]);

  const sameHeading = book.title.trim()===chapter.title.trim();
  const firstOpening = pagination.first===1;
  const leftHead = sameHeading ? book.author : book.title;
  const rightHead = firstOpening ? '' : chapter.title;
  return <section className={`reader-view ${drag?'dragging-excerpt':''}`} aria-label="书籍正文" onFocusCapture={scheduleCaret} onBlurCapture={scheduleCaret} onInput={scheduleCaret} onScrollCapture={e=>{const n=e.target as HTMLElement;if(n.classList.contains('text-window')||n.classList.contains('reading-plane'))n.scrollLeft=0;}}>
    <div className="reading-plane" data-pair={pagination.columns===2}>
      {props.framed && <>
        <Binding pair={pagination.columns===2}/>
        <div className="running-head" aria-hidden="true"><span>{pagination.columns===2?leftHead:rightHead}</span>{pagination.columns===2&&<span>{rightHead}</span>}</div>
        <div className="paper-corner" aria-hidden="true"/>
        <div className="silk-marker" aria-hidden="true"/>
      </>}
      <div className="page-surfaces" aria-label={bookPages?`全书共 ${bookPages.total} 页`:'正在计算全书页码'} data-numbering-ready={!!bookPages}>
        <div className="paper-page paper-page-left"><span className="page-number page-number-left" aria-label={`第 ${(bookPages?.offsets[reading.chapter]||0)+pagination.first} 页`}>{bookPages?(bookPages.offsets[reading.chapter]+pagination.first):''}</span></div>
        {pagination.columns===2?<div className="paper-page paper-page-right">{pagination.first+1<=pagination.total?<span className="page-number page-number-right" aria-label={`第 ${(bookPages?.offsets[reading.chapter]||0)+pagination.first+1} 页`}>{bookPages?(bookPages.offsets[reading.chapter]+pagination.first+1):''}</span>:null}</div>:null}
      </div>
      <div className="center-fold" aria-hidden="true"/>
      <div className="text-window" ref={windowRef}>
        <article key={domEpoch} className={`book-flow font-${settings.font}`} ref={flowRef} tabIndex={0} contentEditable={!draft} suppressContentEditableWarning spellCheck={false} role="textbox" aria-label="书页正文，点击定位光标，可选字删减和拖到画布" aria-multiline="true" style={{fontSize:settings.fontSize,outline:'none',transitionProperty:'none'}} onPointerDown={e=>{pointerId.current=e.pointerId;}} onMouseDown={pointerDown} onKeyDown={keyDown} onCompositionStart={compositionStart} onCompositionEnd={compositionEnd} onDragStart={e=>e.preventDefault()} onPaste={e=>{if(draftRef.current)return;e.preventDefault();writeAtCaret(e.clipboardData.getData('text/plain'));}} onCut={e=>{if(draftRef.current)return;const info=capture(false);if(info){e.preventDefault();e.clipboardData.setData('text/plain',info.text);removeSelected(true);}}}>
          {chapterContent}
        </article>
        <span ref={caretRef} className="reader-caret" data-visible="false" aria-hidden="true"/>
      </div>
    </div>
    <button className="turn-page turn-previous" aria-label="上一页" disabled={!!draft||reading.chapter===0&&pagination.first===1} onClick={()=>turn(-1)}><ChevronLeft size={20}/></button>
    <button className="turn-page turn-next" aria-label="下一页" disabled={!!draft||reading.chapter===book.chapters.length-1&&pagination.first+pagination.columns>pagination.total} onClick={()=>turn(1)}><ChevronRight size={20}/></button>
    {toolbar&&!draft?createPortal(<div className="text-actions" role="toolbar" aria-label="选中文字" style={{left:Math.max(165,Math.min(innerWidth-165,toolbar.rect.x+toolbar.rect.width/2)),top:Math.max(90,toolbar.rect.y-12)}} onPointerDown={e=>e.preventDefault()}>
      <button onClick={()=>selectionDeleted(book,toolbar)?restoreSelected():removeSelected()} title={selectionDeleted(book,toolbar)?'恢复选中的原文':'删去，保留原位'}>{selectionDeleted(book,toolbar)?<><Undo2 size={14}/>恢复</>:<><Scissors size={14}/>删去</>}</button><button onClick={startThought}><MessageSquarePlus size={14}/>写想法</button><button onClick={manualSplit}><WrapText size={14}/>分段</button><i/><button title="按住 ⌥ 点按，或按 ⌘E 摘录并留在书页" onClick={e=>sendSelection(e.altKey)}>放到画布</button>
    </div>,document.querySelector('.application')||document.body):null}
    {draft?createPortal(<div className="inline-editor-actions"><span>自己的想法</span><button onClick={()=>finishThought(true)} aria-label="取消想法"><X size={17}/></button><button onClick={()=>finishThought()} className="commit-thought" aria-label="保存想法"><Check size={17}/>完成</button><small>⌘ ↵</small></div>,document.querySelector('.application')||document.body):null}
    {drag?createPortal(<><div className={`canvas-drop-hint ${drag.left?'ready':''}`}><span>{drag.left?'松开放在这里':'拖入画布'}</span><CornerDownLeft size={19}/><small>esc 取消</small></div><ExcerptPreview text={drag.text} x={drag.x} y={drag.y}/><div className="drop-crosshair" style={{left:drag.x,top:drag.y}}/></>,document.querySelector('.application')||document.body):null}
  </section>;
});
