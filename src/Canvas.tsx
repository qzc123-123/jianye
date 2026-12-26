import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Excalidraw, CaptureUpdateAction, convertToExcalidrawElements, newElementWith } from '@excalidraw/excalidraw';
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement, ExcalidrawTextElement } from '@excalidraw/excalidraw/element/types';
import { ArrowUpRight, Hand, MousePointer2, Type, Pencil, Minus, Plus, Undo2, Redo2, BookOpen, Trash2 } from 'lucide-react';
import '@excalidraw/excalidraw/index.css';
import { canvasAppState, makeId, wrapCanvasText } from './model';
import type { Anchor, Drawing, Settings } from './model';
import { canvasBackground,canvasColor,themeFor } from './themes';

export type ExcerptFragment={text:string;color:string;source:Anchor&{title:string};role?:'original'|'thought'|'faded';preserveColor?:boolean};
export type CanvasHandle={addExcerpt:(text:string,source:Anchor&{title:string},point?:{x:number;y:number},role?:'original'|'thought'|'faded',fragments?:ExcerptFragment[])=>void;getAPI:()=>ExcalidrawImperativeAPI|null;refresh:()=>void;};
type Props={drawing:Drawing;paper:Settings['paper'];active:boolean;onChange:(drawing:Drawing)=>void;onSource:(anchor:Anchor)=>void;onReady?:()=>void;};
const tools=[{type:'selection',Icon:MousePointer2,label:'选择 V'},{type:'hand',Icon:Hand,label:'移动 H'},{type:'text',Icon:Type,label:'文字 T'},{type:'arrow',Icon:ArrowUpRight,label:'连接 A'},{type:'freedraw',Icon:Pencil,label:'手写 P'}] as const;
const uiOptions={canvasActions:{changeViewBackgroundColor:false,clearCanvas:false,export:false,loadScene:false,saveToActiveFile:false,toggleTheme:false,saveAsImage:false},tools:{image:false},welcomeScreen:false} as const;

function applyPaper(api:ExcalidrawImperativeAPI,paper:Settings['paper']){
  const background=canvasBackground(paper),t=themeFor(paper);
  let changed=api.getAppState().viewBackgroundColor!==background;
  const elements=api.getSceneElementsIncludingDeleted().map(e=>{
    const role=e.customData?.readingColorRole,fixed=e.customData?.sourceColor;
    if(!fixed&&!role)return e;
    const color=canvasColor(fixed||(role==='thought'?t.accent:role==='faded'?t.faded:t.ink),paper);
    if(color===e.strokeColor)return e;
    changed=true;
    return newElementWith(e,{strokeColor:color});
  });
  if(changed)api.updateScene({elements,appState:{viewBackgroundColor:background},captureUpdate:CaptureUpdateAction.NEVER});
}

export const Canvas=memo(forwardRef<CanvasHandle,Props>(function Canvas({drawing,paper,active,onChange,onSource,onReady},ref){
  const apiRef=useRef<ExcalidrawImperativeAPI|null>(null);
  const initialized=useRef(false);
  const onReadyRef=useRef(onReady);onReadyRef.current=onReady;
  const paperRef=useRef(paper);paperRef.current=paper;
  const hostRef=useRef<HTMLDivElement>(null);
  const onChangeRef=useRef(onChange);onChangeRef.current=onChange;
  const onSourceRef=useRef(onSource);onSourceRef.current=onSource;
  const initialData=useRef({elements:drawing.elements,appState:{...drawing.appState,viewBackgroundColor:canvasBackground(paper),currentItemFontFamily:2,currentItemRoughness:0,currentItemFontSize:20},files:drawing.files});
  const pending=useRef<(()=>void)[]>([]);
  const wrapping=useRef(false);
  const [tool,setTool]=useState('selection'),[zoom,setZoom]=useState(100),[selection,setSelection]=useState<any[]>([]);
  const [empty,setEmpty]=useState(!drawing.elements.some(e=>!e.isDeleted));
  // Excalidraw can mutate elements in place. Keep the revision numbers and
  // order separately, ignoring hover, selection and other transient UI state.
  const lastScene=useRef<{versions:Pick<ExcalidrawElement,'id'|'version'|'versionNonce'>[];state:string;files:BinaryFiles}>();
  const record=useCallback((elements:readonly ExcalidrawElement[],appState:AppState,files:BinaryFiles)=>{
    const previous=lastScene.current,stored=canvasAppState(appState),state=JSON.stringify(stored);
    if(previous&&previous.files===files&&previous.state===state&&previous.versions.length===elements.length&&elements.every((e,i)=>{
      const prev=previous.versions[i];
      return e.id===prev.id&&e.version===prev.version&&e.versionNonce===prev.versionNonce;
    }))return;
    lastScene.current={versions:elements.map(({id,version,versionNonce})=>({id,version,versionNonce})),state,files};
    if(previous)onChangeRef.current({elements:[...elements],appState:stored,files});
  },[]);
  const callback=useCallback((elements:any,appState:any,files:any)=>{
    const api=apiRef.current;
    if(!api||appState.isLoading)return;
    record(elements,appState,files);
    // The API is delivered in the constructor. Only the first loaded scene
    // contains the restored elements and viewport needed to place a drop.
    if(!initialized.current){
      initialized.current=true;
      applyPaper(api,paperRef.current);
      for(const add of pending.current.splice(0))add();
      onReadyRef.current?.();
    }
    setEmpty(previous=>{const next=!elements.some((e:any)=>!e.isDeleted);return previous===next?previous:next;});
    setTool(previous=>previous===appState.activeTool.type?previous:appState.activeTool.type);
    setZoom(previous=>previous===Math.round(appState.zoom.value*100)?previous:Math.round(appState.zoom.value*100));
    const selected=elements.filter((element:any)=>!element.isDeleted&&appState.selectedElementIds[element.id]);
    setSelection(previous=>previous.map(e=>e.id+e.version).join()===selected.map((e:any)=>e.id+e.version).join()?previous:selected);
    if(!wrapping.current&&elements.some((e:any)=>e.type==='text'&&e.autoResize&&!e.isDeleted&&e.width>440)){
      wrapping.current=true;requestAnimationFrame(()=>{const api=apiRef.current;if(api){const next=api.getSceneElementsIncludingDeleted().map(e=>{if(e.type!=='text'||!e.autoResize||e.isDeleted||e.width<=440)return e;const text=wrapCanvasText(e.originalText,360,e.fontSize);return newElementWith(e,{autoResize:false,width:360,text,height:text.split('\n').length*e.fontSize*e.lineHeight});});api.updateScene({elements:next,captureUpdate:CaptureUpdateAction.NEVER});}wrapping.current=false;});
    }
  },[record]);
  const ready=useCallback((api:ExcalidrawImperativeAPI)=>{apiRef.current=api;},[]);
  useEffect(()=>{if(initialized.current&&apiRef.current)applyPaper(apiRef.current,paper);},[paper]);
  const openLink=useCallback((element:any,event:any)=>{const anchor=element.customData?.source;if(anchor){event.preventDefault();onSourceRef.current(anchor);}},[]);
  const addExcerpt=useCallback((text:string,source:Anchor&{title:string},point?:{x:number;y:number},role:'original'|'thought'|'faded'='original',fragments?:ExcerptFragment[])=>{
    const add=()=>{
      const api=apiRef.current!;const s=api.getAppState();const z=s.zoom.value;
      const bounds=hostRef.current!.closest('.work-area')!.getBoundingClientRect();
      let x=((point?.x??innerWidth*.30)-bounds.left)/z-s.scrollX,y=((point?.y??innerHeight*.30)-bounds.top)/z-s.scrollY;
      const existing=api.getSceneElementsIncludingDeleted();let attempts=0;
      if(!point)while(existing.some(e=>!e.isDeleted&&Math.abs(e.x-x)<260&&Math.abs(e.y-y)<130)&&attempts++<20){x+=35;y+=65;}
      const width=Math.min(360,Math.max(240,(innerWidth-100)/z));
      const pieces:ExcerptFragment[]=fragments?.length?fragments:[{text,source,color:themeFor(paperRef.current)[role==='thought'?'accent':role==='faded'?'faded':'ink'],role,preserveColor:role==='thought'}];
      const group=pieces.length>1?makeId():null;let nextY=y;
      const quotes=pieces.filter(p=>p.text.length).map(piece=>{
        const base=convertToExcalidrawElements([{type:'text',x,y:nextY,text:wrapCanvasText(piece.text,width),originalText:piece.text,autoResize:false,fontSize:20,fontFamily:2,lineHeight:1.6 as ExcalidrawTextElement['lineHeight'],strokeColor:canvasColor(piece.color,paperRef.current),roughness:0,customData:{source:piece.source,originalQuote:piece.text,readingColorRole:piece.role||role,...(piece.preserveColor?{sourceColor:piece.color}:{}),...(group?{excerptGroup:group}:{})}}])[0];
        const quote=newElementWith(base,{width,...(group?{groupIds:[group]}:{})});nextY+=quote.height;return quote;
      });
      api.updateScene({elements:[...existing,...quotes],appState:{selectedElementIds:Object.fromEntries(quotes.map(e=>[e.id,true]))},captureUpdate:CaptureUpdateAction.IMMEDIATELY});
      api.setActiveTool({type:'selection'});
      // A close or book switch can flush before React commits the next frame.
      record(api.getSceneElementsIncludingDeleted(),api.getAppState(),api.getFiles());
    };
    if(initialized.current)add();else pending.current.push(add);
  },[record]);
  useImperativeHandle(ref,()=>({addExcerpt,getAPI:()=>initialized.current?apiRef.current:null,refresh:()=>apiRef.current?.refresh()}),[addExcerpt]);
  function focusCanvas(){hostRef.current?.querySelector<HTMLElement>('.excalidraw')?.focus({preventScroll:true});}
  useEffect(()=>{if(active){requestAnimationFrame(()=>{apiRef.current?.refresh();focusCanvas();});const parent=hostRef.current?.closest('.drawing-space');const refresh=(e:Event)=>{if((e as TransitionEvent).propertyName==='transform')apiRef.current?.refresh();};parent?.addEventListener('transitionend',refresh);const timer=setTimeout(()=>apiRef.current?.refresh(),500);return()=>{clearTimeout(timer);parent?.removeEventListener('transitionend',refresh);};}else{const root=hostRef.current?.querySelector<HTMLElement>('.excalidraw');if(root?.contains(document.activeElement))root.blur();}},[active]);
  function changeTool(type:string){apiRef.current?.setActiveTool({type} as any);setTool(type);focusCanvas();}
  function undo(redo=false){const root=hostRef.current?.querySelector<HTMLElement>('.excalidraw');root?.dispatchEvent(new KeyboardEvent('keydown',{key:'z',code:'KeyZ',metaKey:true,shiftKey:redo,bubbles:true,cancelable:true}));}
  function zoomBy(factor:number){const api=apiRef.current;if(!api)return;const app=api.getAppState();const old=app.zoom.value,next=Math.min(2,Math.max(.25,old*factor));const width=app.width,height=app.height;api.updateScene({appState:{zoom:{value:next as any},scrollX:app.scrollX+width/next/2-width/old/2,scrollY:app.scrollY+height/next/2-height/old/2}});}
  function editSelected(patch:any){const api=apiRef.current;if(!api)return;const ids=api.getAppState().selectedElementIds;api.updateScene({elements:api.getSceneElementsIncludingDeleted().map(element=>ids[element.id]?newElementWith(element,{...patch,...(patch.strokeColor?{strokeColor:canvasColor(patch.strokeColor,paperRef.current),customData:{...element.customData,readingColorRole:null,sourceColor:patch.strokeColor}}:{})}):element),captureUpdate:CaptureUpdateAction.IMMEDIATELY});}
  const source=selection.find(element=>element.customData?.source)?.customData?.source;
  return <div ref={hostRef} className="canvas-host" data-engine="excalidraw" aria-label="自由画布" onPointerDownCapture={e=>{if(!(e.target as HTMLElement).closest('button,input,textarea,[contenteditable=true]'))focusCanvas();}}>
    <Excalidraw excalidrawAPI={ready} initialData={initialData.current}
      onChange={callback} zenModeEnabled gridModeEnabled={false} theme={paper==='dark'?'dark':'light'} langCode="zh-CN" handleKeyboardGlobally={false} autoFocus={false}
      UIOptions={uiOptions}
      onLinkOpen={openLink}
    />
    {active&&empty?<div className="canvas-empty-hint">从书里拖入一句话，或按 T 写下想法。</div>:null}
    {selection.length>0?<div className="canvas-context" role="toolbar" aria-label="选中内容">
      {source?<button onClick={()=>onSource(source)}><BookOpen size={15}/>回到原文</button>:null}
      <div className="ink-colors">{['#353535','#637b9e','#aa7653'].map(color=><button key={color} style={{background:color}} aria-label={`文字颜色 ${color}`} onClick={()=>editSelected({strokeColor:color})}/>)}</div>
      <button aria-label="删除选中内容" onClick={()=>editSelected({isDeleted:true})}><Trash2 size={15}/></button>
    </div>:null}
    <div className="drawing-tools" role="toolbar" aria-label="画布工具">
      {tools.map(({type,Icon,label})=><button key={type} data-tool={type} aria-label={label} title={label} className={tool===type?'selected':''} onClick={()=>changeTool(type)}><Icon size={19} strokeWidth={1.6}/></button>)}
    </div>
    <div className="drawing-navigation"><button title="缩小" aria-label="缩小画布" disabled={zoom<=25} onClick={()=>zoomBy(1/1.2)}><Minus size={15}/></button><button className="zoom-value" aria-label="显示全部画布内容" title="显示全部内容" onClick={()=>apiRef.current?.scrollToContent(undefined,{fitToContent:true,maxZoom:1})}>{zoom}%</button><button title="放大" aria-label="放大画布" disabled={zoom>=200} onClick={()=>zoomBy(1.2)}><Plus size={15}/></button><i/><button title="撤销" aria-label="撤销画布操作" onClick={()=>undo()}><Undo2 size={17}/></button><button title="重做" aria-label="重做画布操作" onClick={()=>undo(true)}><Redo2 size={17}/></button></div>
  </div>;
}));
