import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, PanelLeft, Search, Type, History, MoreHorizontal, Upload, Download, Check, X, LayoutGrid, Info, Loader2, WrapText, CircleHelp } from 'lucide-react';
import { Canvas, type CanvasHandle, type ExcerptFragment } from './Canvas';
import { Reader, bookImage, releaseBookImages, type ReaderHandle } from './Reader';
import { importEPUB, exportEPUB } from './lib/epub.js';
import { checkpointDocument, lastDocument, readDocument, recoverDocument, writeDocument } from './storage';
import { activeRuns,findBlock,initialDocument, makeAnchor, searchBook, toggleEdit } from './model';
import { validateDocument } from './documentValidation';
import type { Anchor, Book, DocumentData, Drawing, Edit, Reading, SelectionInfo, Settings } from './model';
import { readingThemes, themeVariables, themeFor } from './themes';

type Panel='contents'|'search'|'history'|'notes'|'help'|null;
function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}

export function App(){
  const [doc,setDoc]=useState<DocumentData|null>(null),docRef=useRef<DocumentData|null>(null);docRef.current=doc;
  const [revision,setRevision]=useState(0),[loading,setLoading]=useState('正在打开简页'),[error,setError]=useState('');
  const [documentEpoch,setDocumentEpoch]=useState(0),documentEpochRef=useRef(0);
  const [panel,setPanel]=useState<Panel>(null),[popover,setPopover]=useState<'settings'|'more'|null>(null),[notes,setNotes]=useState<string[]>([]),[query,setQuery]=useState('');
  const [pages,setPages]=useState({first:1,total:2}),[saveState,setSaveState]=useState('已保存'),[toast,setToast]=useState('');
  const [dragPreview,setDragPreview]=useState(false),[chromeVisible,setChromeVisible]=useState(true);
  const chromeTimer=useRef<ReturnType<typeof setTimeout>>();
  const redoStack=useRef<Edit[]>([]);
  const readerRef=useRef<ReaderHandle>(null),canvasRef=useRef<CanvasHandle>(null),inputRef=useRef<HTMLInputElement>(null),backupRef=useRef<HTMLInputElement>(null);
  const saveTimer=useRef<ReturnType<typeof setTimeout>>(),toastTimer=useRef<ReturnType<typeof setTimeout>>(),chain=useRef(Promise.resolve());
  const startup=useRef(Promise.resolve()),opening=useRef(false);
  const saveSequence=useRef(0);
  const notify=useCallback((message:string)=>{setToast(message);clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),3200);},[]);
  const save=useCallback((immediate=false)=>{
    clearTimeout(saveTimer.current);if(!docRef.current)return;
    const sequence=++saveSequence.current;setSaveState('正在保存');
    const run=()=>{const current=docRef.current;if(!current)return;chain.current=chain.current.catch(()=>{}).then(()=>writeDocument(current)).then(()=>{if(sequence===saveSequence.current)setSaveState('已保存');}).catch(()=>{if(sequence===saveSequence.current){setSaveState('请保存副本');notify('本机存储暂不可用，请在更多中保存阅读副本。');}});};
    if(immediate)run();else saveTimer.current=setTimeout(run,550);
  },[notify]);
  const repaint=useCallback(()=>{setRevision(n=>n+1);save();},[save]);
  const flush=useCallback(async()=>{
    readerRef.current?.commitDraft();(document.activeElement as HTMLElement)?.blur();
    await new Promise(resolve=>setTimeout(resolve,45));clearTimeout(saveTimer.current);const sequence=++saveSequence.current;await chain.current.catch(()=>{});
    if(docRef.current){await writeDocument(docRef.current);if(sequence===saveSequence.current)setSaveState('已保存');}
  },[]);
  const updateReading=useCallback((patch:Partial<Reading>)=>{if(!docRef.current)return;docRef.current.reading={...docRef.current.reading,...patch};if('chapter'in patch||'mode'in patch)setRevision(n=>n+1);save();},[save]);
  const changeMode=useCallback((mode:'book'|'canvas')=>{
    const current=docRef.current;if(!current)return;
    readerRef.current?.commitDraft();
    if(current.reading.mode==='book')current.reading.anchor=readerRef.current?.getAnchor()||current.reading.anchor;
    readerRef.current?.clearSelection();current.reading.mode=mode;setPopover(null);setPanel(null);setRevision(n=>n+1);save();
    if(mode==='book')requestAnimationFrame(()=>readerRef.current?.restore(current.reading.anchor));
    else requestAnimationFrame(()=>canvasRef.current?.refresh());
  },[save]);
  const goTo=useCallback((anchor:Anchor)=>{const current=docRef.current;if(!current)return;const stable=anchor.source?anchor:makeAnchor(current.book,anchor.chapter,anchor.blockId,anchor.offset);readerRef.current?.commitDraft();current.reading={chapter:stable.chapter,spread:0,anchor:stable,mode:'book'};setPanel(null);setPopover(null);setRevision(n=>n+1);save();requestAnimationFrame(()=>readerRef.current?.restore(stable));},[save]);
  const onEdit=useCallback((edit:Edit)=>{const history=docRef.current!.history,index=history.findIndex(e=>e.id===edit.id);if(index<0)history.push(edit);else history[index]=edit;redoStack.current=[];repaint();},[repaint]);
  const onPages=useCallback((first:number,total:number)=>setPages(p=>p.first===first&&p.total===total?p:{first,total}),[]);
  const onDrawing=useCallback((drawing:Drawing)=>{if(docRef.current){docRef.current.drawing=drawing;save();}},[save]);
  const onCurrentDrawing=useCallback((drawing:Drawing)=>{if(documentEpoch===documentEpochRef.current)onDrawing(drawing);},[documentEpoch,onDrawing]);
  const excerpt=useCallback((selection:SelectionInfo,point?:{x:number;y:number})=>{
    const current=docRef.current;if(!current)return;
    const start=selection.ranges[0],source={...makeAnchor(current.book,current.reading.chapter,start.blockId,start.start),title:current.book.chapters[current.reading.chapter].title};
    const kinds:string[]=[],fragments:ExcerptFragment[]=[],theme=themeFor(current.settings.paper);
    for(const p of selection.ranges){let offset=0;for(const r of activeRuns(findBlock(current.book,p.blockId)!)){const start=offset;offset+=r.text.length;if(offset<=p.start||start>=p.end)continue;const from=Math.max(start,p.start),text=r.text.slice(from-start,Math.min(offset,p.end)-start);const kind=r.deletedBy.length?'faded':r.kind==='thought'?'thought':'original';if(text.trim())kinds.push(kind);const color=r.deletedBy.length?theme.faded:r.color||(r.kind==='thought'?theme.accent:theme.ink),preserveColor=!r.deletedBy.length&&(!!r.color||r.kind==='thought');const previous=fragments.at(-1);if(previous?.color===color&&previous.preserveColor===preserveColor&&previous.role===kind)previous.text+=text;else fragments.push({text,color,preserveColor,role:kind,source:{...makeAnchor(current.book,current.reading.chapter,p.blockId,from),title:source.title}});}}
    const role=kinds.length&&kinds.every(k=>k==='thought')?'thought':kinds.length&&kinds.every(k=>k==='faded')?'faded':'original';
    if(fragments.length){fragments[0].text=fragments[0].text.trimStart();fragments[fragments.length-1].text=fragments.at(-1)!.text.trimEnd();}
    changeMode('canvas');canvasRef.current?.addExcerpt(selection.text.trim(),source,point,role,fragments.filter(p=>p.text.length));
  },[changeMode]);
  const updateSettings=(patch:Partial<Settings>)=>{if(!doc)return;readerRef.current?.commitDraft();doc.reading.anchor=readerRef.current?.getAnchor()||doc.reading.anchor;doc.settings={...doc.settings,...patch};repaint();};
  useEffect(()=>{const book=doc?.book;return()=>{if(book)releaseBookImages(book);};},[doc?.book]);
  useEffect(()=>{document.title=doc?.book.title?`${doc.book.title} · 简页`:'简页';},[doc?.book.title]);
  useEffect(()=>{const paper=doc?.settings.paper||'white';(window as any).webkit?.messageHandlers?.appearance?.postMessage({dark:paper==='dark',background:themeFor(paper).paper});},[doc?.settings.paper]);
  useEffect(()=>{const history=(e:Event)=>{const current=docRef.current;if(!current||current.reading.mode!=='book')return;const redo=(e as CustomEvent).detail?.redo;const edit=redo?redoStack.current.pop():[...current.history].reverse().find(e=>e.active);if(edit){toggleEdit(current.book,edit,!!redo);if(!redo)redoStack.current.push(edit);repaint();}};document.addEventListener('jianye-history',history);return()=>document.removeEventListener('jianye-history',history);},[repaint]);
  useEffect(()=>{const move=(e:PointerEvent)=>{clearTimeout(chromeTimer.current);if(e.clientY<62)setChromeVisible(true);else chromeTimer.current=setTimeout(()=>setChromeVisible(false),1300);};document.addEventListener('pointermove',move);chromeTimer.current=setTimeout(()=>setChromeVisible(false),2200);return()=>{clearTimeout(chromeTimer.current);document.removeEventListener('pointermove',move);};},[]);

  useEffect(()=>{
    let mounted=true;
    startup.current=(async()=>{
      try {
        let saved:DocumentData|undefined;
        try{saved=await lastDocument();}catch{}
        if(saved){
          const recovered=recoverDocument(saved);if(recovered!==saved){validateDocument(recovered);saved=recovered;try{await writeDocument(saved);}catch{setSaveState('请保存副本');notify('本机保存尚未完成，请用 ⌘S 保存阅读副本。');}}
          validateDocument(saved);
          if(import.meta.env.DEV&&saved.book.formatRevision!==2&&saved.book.title==='世界的逻辑'){
            try{const response=await fetch('/books/world-logic.epub');const source=await importEPUB(new File([await response.blob()],'世界的逻辑.epub')) as Book;
              if(source.id===saved.book.id){if(saved.history.length===0)saved.book=source;else {const types=new Map(source.chapters.flatMap(c=>c.blocks).map(b=>[b.id,b.type]));for(const c of saved.book.chapters)for(const b of c.blocks)if(types.has(b.id))b.type=types.get(b.id)!;saved.book.formatRevision=2;}await writeDocument(saved);}
            }catch{}
          }
          if(mounted){docRef.current=saved;setDoc(saved);setLoading('');}return;
        }
        if(!import.meta.env.DEV){if(mounted)setLoading('');return;}
        const response=await fetch('/books/world-logic.epub');
        if(!response.ok||response.headers.get('Content-Type')?.includes('text/html')){if(mounted)setLoading('');return;}
        const file=new File([await response.blob()],'世界的逻辑.epub',{type:'application/epub+zip'});
        const book=await importEPUB(file,(text:string)=>mounted&&setLoading(text)) as Book;
        const data=validateDocument(recoverDocument(initialDocument(book)));try{await writeDocument(data);}catch{setSaveState('请保存副本');notify('本机存储暂不可用。可以继续阅读，请用 ⌘S 保存阅读副本。');}
        if(mounted){docRef.current=data;setDoc(data);setLoading('');}
      } catch(e){if(mounted){setError(e instanceof Error?e.message:String(e));setLoading('');}}
    })();
    return()=>{mounted=false;};
  },[]);
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{
      const editable=(e.target as HTMLElement)?.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes((e.target as HTMLElement)?.tagName);
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='o'){e.preventDefault();inputRef.current?.click();return;}
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();backup();return;}
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'&&docRef.current){e.preventDefault();setPanel('search');requestAnimationFrame(()=>document.getElementById('book-search')?.focus());return;}
      const current=docRef.current;
      if(e.key==='Escape'&&(panel||popover)){e.preventDefault();setPopover(null);setPanel(null);return;}
      if(editable||loading)return;
      if(e.key==='Escape'&&current?.reading.mode==='book')readerRef.current?.clearSelection();
      if(current?.reading.mode==='book'&&!panel&&!popover){if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();readerRef.current?.turn(1);}if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();readerRef.current?.turn(-1);}
        if((e.key==='Backspace'||e.key==='Delete')&&!getSelection()?.isCollapsed&&document.querySelector('.book-flow')?.contains(getSelection()?.anchorNode||null)){e.preventDefault();readerRef.current?.deleteSelected();}
        if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();document.dispatchEvent(new CustomEvent('jianye-history',{detail:{redo:e.shiftKey}}));}
      }
    };
    const leave=()=>{readerRef.current?.commitDraft();if(docRef.current)checkpointDocument(docRef.current);save(true);};
    const hide=()=>{if(document.visibilityState==='hidden')leave();};
    window.addEventListener('keydown',down);document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',leave);window.addEventListener('beforeunload',leave);
    return()=>{window.removeEventListener('keydown',down);document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',leave);window.removeEventListener('beforeunload',leave);};
  },[panel,popover,loading,changeMode,repaint,save]);

  useLayoutEffect(()=>{
    const book=document.querySelector<HTMLElement>('.book-space'),canvas=document.querySelector<HTMLElement>('.drawing-space'),work=document.querySelector<HTMLElement>('.work-area');
    // Keep the book interactive during a drag preview so its pointer capture
    // survives until release. Hidden workspaces never receive Tab or typing.
    if(book)book.inert=doc?.reading.mode==='canvas'&&!dragPreview;
    if(canvas)canvas.inert=doc?.reading.mode!=='canvas'&&!dragPreview;
    if(work)work.inert=!!panel||!!popover||!!loading;
  },[doc?.reading.mode,dragPreview,panel,popover,loading,documentEpoch]);
  useLayoutEffect(()=>{
    const scope=document.querySelector<HTMLElement>('.navigation-panel,.settings-popover,.more-popover');if(!scope)return;
    const previous=document.activeElement as HTMLElement|null;
    const focusables=()=>[...scope.querySelectorAll<HTMLElement>('button:not(:disabled),input,[tabindex="0"]')];
    (scope.querySelector<HTMLElement>('input')||focusables()[0]||scope).focus({preventScroll:true});
    const trap=(e:KeyboardEvent)=>{if(e.key!=='Tab')return;const nodes=focusables();if(!nodes.length)return;e.preventDefault();const current=nodes.indexOf(document.activeElement as HTMLElement),next=(current+(e.shiftKey?-1:1)+nodes.length)%nodes.length;nodes[next].focus({preventScroll:true});};
    document.addEventListener('keydown',trap,true);return()=>{document.removeEventListener('keydown',trap,true);if(previous?.isConnected&&!previous.closest('[inert]'))previous.focus({preventScroll:true});};
  },[panel,popover]);
  useEffect(()=>{const help=()=>{setPanel('help');setPopover(null);};document.addEventListener('jianye-help',help);return()=>document.removeEventListener('jianye-help',help);},[]);

  async function backup(){await flush().catch(()=>{});const current=docRef.current;if(!current)return;download(new Blob([JSON.stringify({format:'jianye-application',version:2,document:current})],{type:'application/json'}),`${current.book.title}.jianye.json`);setPopover(null);notify('阅读副本已生成，包含全文、修改和画布。');}
  async function exportBook(){if(!doc)return;readerRef.current?.commitDraft();setPopover(null);setLoading('正在导出编辑后的 EPUB');try{await new Promise(r=>setTimeout(r,25));download(exportEPUB(doc.book),`${doc.book.title}（编辑版）.epub`);}catch(e){notify(e instanceof Error?e.message:String(e));}finally{setLoading('');}}
  async function openFile(file:File|undefined){if(!file)return;if(opening.current){notify('正在打开书籍，请稍候再试。');return;}opening.current=true;setPopover(null);setLoading('正在打开书籍');try{
    await startup.current;await flush();
    let next:DocumentData;
    if(/\.json$/i.test(file.name)){if(file.size>150*1024*1024)throw new Error('阅读副本超过 150 MB，请选择较小的副本。');let data;try{data=JSON.parse(await file.text());}catch{throw new Error('阅读副本无法读取，请重新选择完整的 .jianye.json 文件。');}if(data?.format!=='jianye-application'||data.version!==2)throw new Error('请选择新版简页阅读副本。');next=validateDocument(data.document);}
    else {if(!/\.epub$/i.test(file.name))throw new Error('请打开可重排的文字版 EPUB，或简页阅读副本（.jianye.json）。');const book=await importEPUB(file,(message:string)=>setLoading(message)) as Book;next=validateDocument(recoverDocument((await readDocument(book.id))||initialDocument(book)));}
    await writeDocument(next);documentEpochRef.current++;setDocumentEpoch(documentEpochRef.current);docRef.current=next;redoStack.current=[];setDoc(next);setRevision(n=>n+1);setPanel(null);setError('');
  }catch(e){notify(e instanceof Error?e.message:String(e));}finally{opening.current=false;setLoading('');if(inputRef.current)inputRef.current.value='';if(backupRef.current)backupRef.current.value='';}}

  async function openSample(){
    setLoading('正在打开试读');
    try{
      const response=await fetch('/books/jianye-sample.epub');
      if(!response.ok||response.headers.get('Content-Type')?.includes('text/html'))throw new Error('暂时无法打开试读。你可以选择自己的 EPUB。');
      await openFile(new File([await response.blob()],'简页试读.epub',{type:'application/epub+zip'}));
    }catch(e){notify(e instanceof Error?e.message:String(e));setLoading('');}
  }

  useEffect(()=>{
    window.jianye={get document(){return docRef.current;},get canvas(){return canvasRef.current?.getAPI();},get reader(){return readerRef.current;},save:()=>save(true),flush,goTo,changeMode,openFile};
  },[doc,save,flush,goTo,changeMode]);

  const isCanvas=doc?.reading.mode==='canvas'||dragPreview;const chapter=doc?.book.chapters[doc.reading.chapter];
  const search=useMemo(()=>doc?searchBook(doc.book,query):{results:[],more:false},[doc,query,revision]);const results=search.results;
  const native=new URLSearchParams(location.search).has('native');
  return <div className={`application ${native?'native-shell':''} ${isCanvas?'show-canvas':''} ${chromeVisible||panel||popover||isCanvas?'chrome-visible':'immersed'} ${dragPreview?'excerpt-in-flight':''}`} data-paper={doc?.settings.paper||'white'} style={themeVariables(doc?.settings.paper||'white')} onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}} onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();openFile(e.dataTransfer.files[0]);}}}>
    {doc?<header className="window-toolbar">
      <div className="toolbar-leading"><button aria-label="目录" title="目录" className={panel==='contents'?'active':''} onClick={()=>{setPanel(panel==='contents'?null:'contents');setPopover(null);}}><PanelLeft size={20} strokeWidth={1.6}/></button><button aria-label="打开 EPUB" title="打开 EPUB · ⌘O" onClick={()=>inputRef.current?.click()}><Upload size={18} strokeWidth={1.6}/></button></div>
      <button className="document-title" onClick={()=>setPanel(panel==='contents'?null:'contents')}>{doc?.book.title||'简页'}</button>
      <div className="toolbar-trailing"><span className="save-indicator" title={saveState}>{saveState==='已保存'?<Check size={13}/>:saveState==='正在保存'?<span/>:saveState}</span><button aria-label="搜索书籍" title="搜索 · ⌘F" onClick={()=>{setPanel(panel==='search'?null:'search');setPopover(null);}}><Search size={19} strokeWidth={1.5}/></button>{!isCanvas?<button aria-label="排版设置" title="排版设置" className={popover==='settings'?'active':''} onClick={()=>{setPopover(popover==='settings'?null:'settings');setPanel(null);}}><Type size={20} strokeWidth={1.5}/></button>:null}<button aria-label="编辑记录" title="编辑记录" onClick={()=>{setPanel(panel==='history'?null:'history');setPopover(null);}}><History size={19} strokeWidth={1.5}/></button><button aria-label="更多" title="更多" onClick={()=>{setPopover(popover==='more'?null:'more');setPanel(null);}}><MoreHorizontal size={21}/></button></div>
    </header>:null}
    {doc?<>
      <main className="work-area">
        <div className="book-space" aria-hidden={!!isCanvas}>
          <Reader key={`${doc.book.id}-${documentEpoch}`} ref={readerRef} book={doc.book} reading={doc.reading} settings={doc.settings} revision={revision} onEdit={onEdit} onReading={updateReading} onPages={onPages} onExcerpt={excerpt} onDragPreview={setDragPreview} onNotes={values=>{setNotes(values);setPanel('notes');}}/>
          <button className="canvas-tab" aria-label="打开画布" title="画布" onClick={()=>changeMode('canvas')}><LayoutGrid size={18} strokeWidth={1.3}/><span>画布</span></button>
        </div>
        <div className="drawing-space" aria-hidden={!isCanvas}>
          <Canvas key={`${doc.book.id}-${documentEpoch}`} ref={canvasRef} drawing={doc.drawing} paper={doc.settings.paper} active={!!isCanvas} onChange={onCurrentDrawing} onSource={goTo}/>
          <button className="return-book-tab" aria-label="回到阅读" title="回到阅读" onClick={()=>changeMode('book')}><div className="page-edge"/><BookOpen size={18} strokeWidth={1.3}/><span>回到阅读</span></button>
        </div>
      </main>
      {panel?<><button className="panel-backdrop" aria-label="关闭侧栏" tabIndex={-1} onClick={()=>setPanel(null)}/><aside className="navigation-panel" role="dialog" aria-modal="true" aria-label={panel==='contents'?'目录':panel==='history'?'编辑记录':panel==='search'?'搜索':panel==='help'?'使用方法':'注释'}>
        <header><h2>{panel==='contents'?'目录':panel==='history'?'编辑记录':panel==='search'?'搜索':panel==='help'?'使用方法':'注释'}</h2><button aria-label="关闭侧栏" onClick={()=>setPanel(null)}><X size={18}/></button></header>
        <div className="panel-body">
          {panel==='contents'?<><div className="current-book"><div className="cover-thumb"><img src={bookImage(doc.book,doc.book.chapters.flatMap(c=>c.blocks).find(b=>b.type==='image')?.src)} alt="书籍封面"/></div><div><strong>{doc.book.title}</strong><span>{doc.book.author}</span><small>{doc.book.chapters.length} 个章节</small></div></div><nav>{doc.book.chapters.map((c,i)=><button key={c.id} className={`chapter-row ${i===doc.reading.chapter?'current':''}`} onClick={()=>goTo({chapter:i,blockId:c.blocks[0].id,offset:0})}><span>{c.title}</span>{i===doc.reading.chapter?<Check size={14}/>:null}</button>)}</nav></>:null}
          {panel==='search'?<><div className="search-field"><Search size={16}/><input id="book-search" aria-label="搜索正文" autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索这本书"/></div>{query.trim()?<p className="result-count" role="status">{results.length?(search.more?'显示前 60 处结果':`${results.length} 处结果`):'没有找到相关内容'}</p>:<p className="empty-panel">找回刚才读到的那句话。</p>}{results.map((r,i)=><button className="search-result" key={i} onClick={()=>goTo(r)}><small>{r.title}</small><p>{r.text}</p></button>)}</>:null}
          {panel==='history'?(doc.history.length?[...doc.history].reverse().map(edit=><div key={edit.id} className={`history-row ${edit.active?'':'restored'}`}><div><strong>{edit.label}</strong><time>{new Date(edit.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</time></div><p>{edit.text}</p><button onClick={()=>{doc.reading.anchor=readerRef.current?.getAnchor()||doc.reading.anchor;toggleEdit(doc.book,edit,!edit.active);repaint();}}>{edit.active?(edit.type==='delete'?(edit.label==='删去想法'?'恢复文字':'恢复原文'):'撤销这次修改'):'重新应用'}</button></div>):<p className="empty-panel">删减、分段和自己的想法，会保存在这里。</p>):null}
          {panel==='notes'?notes.map((note,i)=><p className="book-note" key={i}>{note}</p>):null}
          {panel==='help'?<div className="reading-help"><p>把书读成自己的样子。</p><dl><dt>翻页</dt><dd>点两侧边缘，或用触控板横向滑动。点击正文后方向键移动光标；Page Up / Down 仍可翻页。</dd><dt>删改与分段</dt><dd>点击正文直接输入，按 Delete 删除，按 Return 分段。原文删后变浅保位，自己的文字删后收拢。</dd><dt>带到画布</dt><dd>选中文字，按住选区向左拖。画布展开后松手放置；按 Escape 取消。双击画布文字可编辑，拖动左右边缘可调整行宽。</dd><dt>回到书里</dt><dd>点画布右侧的书页窄入口。选中摘录后可点“回到原文”，找回它的出处。</dd><dt>保存与恢复</dt><dd>修改自动保存在本机。⌘S 保存包含全文、修改和画布的阅读副本；可从“更多”恢复。导出的 EPUB 是移除删痕的阅读版。</dd></dl></div>:null}
        </div>
      </aside></>:null}
      {popover?<><button className="popover-backdrop" tabIndex={-1} aria-label="关闭菜单" onClick={()=>setPopover(null)}/>{popover==='settings'?<section className="settings-popover" role="dialog" aria-modal="true" aria-label="排版设置"><h2>排版</h2><div className="font-size-control"><button aria-label="减小字号" onClick={()=>updateSettings({fontSize:Math.max(17,doc.settings.fontSize-1)})}>A</button><span>{doc.settings.fontSize}</span><button aria-label="增大字号" onClick={()=>updateSettings({fontSize:Math.min(27,doc.settings.fontSize+1)})}>A</button></div><div className="font-switch"><button className={doc.settings.font==='serif'?'chosen':''} onClick={()=>updateSettings({font:'serif'})}>宋体</button><button className={doc.settings.font==='sans'?'chosen':''} onClick={()=>updateSettings({font:'sans'})}>黑体</button></div><div className="paper-switch" role="group" aria-label="阅读配色">{readingThemes.map(t=><button key={t.id} data-color={t.id} className={doc.settings.paper===t.id?'chosen':''} aria-label={`${t.label}纸张`} aria-pressed={doc.settings.paper===t.id} style={{background:t.paper,color:t.ink}} onClick={()=>updateSettings({paper:t.id})}><span>Aa</span><small>{t.label}</small></button>)}</div><div className="format-setting"><div><strong>自动舒展段落</strong><span>按句子停顿展开长段落，原文不变。</span></div><button role="switch" aria-checked={doc.settings.layout==='comfortable'} aria-label="自动舒展段落" className={`native-switch ${doc.settings.layout==='comfortable'?'on':''}`} onClick={()=>updateSettings({layout:doc.settings.layout==='comfortable'?'original':'comfortable'})}><span/></button></div><button className="manual-split-menu" title="先选中要分段的位置" onClick={()=>{setPopover(null);readerRef.current?.splitSelected();}}><WrapText size={16}/>在选中位置分段</button></section>:<section className="more-popover" role="dialog" aria-modal="true" aria-label="更多操作"><button onClick={()=>{setPopover(null);inputRef.current?.click();}}><Upload size={16}/>打开电子书<span>⌘O</span></button><button onClick={backup}><Download size={16}/>保存阅读副本<span>⌘S</span></button><button onClick={()=>{setPopover(null);backupRef.current?.click();}}>恢复阅读副本</button><hr/><button onClick={exportBook}>导出编辑后的 EPUB</button><hr/><button onClick={()=>{setPopover(null);setPanel('help');}}><CircleHelp size={16}/>使用方法</button><small>书籍与修改保存在本机</small></section>}</>:null}
    </>:null}
    {!doc&&!loading&&!error?<main className="reader-welcome" aria-labelledby="welcome-title">
      <BookOpen size={44} strokeWidth={1.1} aria-hidden="true"/>
      <h1 id="welcome-title">简页</h1>
      <p>把 EPUB 拖到这里，开始阅读。</p>
      <div className="welcome-actions">
        <button className="welcome-primary" onClick={()=>inputRef.current?.click()}>打开 EPUB</button>
        <button onClick={openSample}>试读一本</button>
      </div>
      <button className="welcome-restore" onClick={()=>backupRef.current?.click()}>恢复阅读副本</button>
    </main>:null}
    <input ref={inputRef} type="file" accept=".epub" aria-label="导入 EPUB" className="file-input" onChange={e=>openFile(e.target.files?.[0])}/><input ref={backupRef} type="file" accept=".json" aria-label="恢复阅读副本" className="file-input" onChange={e=>openFile(e.target.files?.[0])}/>
    {loading?<div className="loading-screen" role="status" aria-live="polite"><BookOpen size={30} strokeWidth={1}/><span>{loading}</span><Loader2 size={15} className="loading-spin"/></div>:null}
    {error?<div className="load-error" role="alert"><h1>暂时没能打开书籍</h1><p>{error}</p><button onClick={()=>inputRef.current?.click()}>选择 EPUB</button></div>:null}
    {toast?<div className="application-toast" role="status"><Info size={16}/>{toast}</div>:null}
  </div>;
}
