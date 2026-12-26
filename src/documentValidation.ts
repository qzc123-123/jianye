import type { DocumentData } from './model';

const object=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const strings=(v:unknown)=>Array.isArray(v)&&v.every(x=>typeof x==='string');
function requireValue(ok:unknown,section:string):asserts ok {
  if(!ok)throw new Error(`阅读副本的${section}不完整，请选择其他副本。当前书籍没有被替换。`);
}

/** Check before either persisting or rendering an imported reading copy. */
export function validateDocument(value:unknown):DocumentData {
  requireValue(object(value),'内容');const d=value;
  requireValue(d.version===2&&typeof d.id==='string'&&d.id.length>0,'版本');
  const b=d.book;requireValue(object(b)&&b.id===d.id&&typeof b.title==='string'&&typeof b.author==='string'&&Array.isArray(b.chapters)&&b.chapters.length>0&&object(b.resources),'书籍信息');
  const blockIds=new Set<string>(),chapterIds=new Set<string>();
  for(const c of b.chapters){
    requireValue(object(c)&&typeof c.id==='string'&&!chapterIds.has(c.id)&&typeof c.title==='string'&&Array.isArray(c.blocks)&&c.blocks.length>0,'章节');chapterIds.add(c.id);
    for(const block of c.blocks){
      requireValue(object(block)&&typeof block.id==='string'&&!blockIds.has(block.id)&&typeof block.type==='string'&&Array.isArray(block.runs),'正文');blockIds.add(block.id);
      requireValue(block.notes===undefined||strings(block.notes),'注释');
      for(const run of block.runs)requireValue(object(run)&&typeof run.source==='string'&&finite(run.start)&&run.start>=0&&typeof run.text==='string'&&typeof run.kind==='string'&&strings(run.deletedBy)&&(run.restoredDeletes===undefined||strings(run.restoredDeletes))&&(run.suppressed===undefined||typeof run.suppressed==='boolean'),'正文修改');
    }
  }
  for(const resource of Object.values(b.resources))requireValue(object(resource)&&typeof resource.type==='string'&&resource.type.startsWith('image/')&&typeof resource.data==='string'&&/^[A-Za-z0-9+/]*={0,2}$/.test(resource.data)&&resource.data.length%4===0,'插图');
  const r=d.reading,s=d.settings;
  requireValue(object(r)&&Number.isInteger(r.chapter)&&r.chapter>=0&&r.chapter<b.chapters.length&&Number.isInteger(r.spread)&&r.spread>=0&&['book','canvas'].includes(r.mode),'阅读位置');
  if(r.anchor!==null){const a=r.anchor;requireValue(object(a)&&Number.isInteger(a.chapter)&&a.chapter===r.chapter&&typeof a.blockId==='string'&&b.chapters[r.chapter].blocks.some((x:any)=>x.id===a.blockId)&&finite(a.offset)&&a.offset>=0,'阅读定位');}
  requireValue(object(s)&&finite(s.fontSize)&&s.fontSize>=12&&s.fontSize<=48&&['serif','sans'].includes(s.font)&&['comfortable','original'].includes(s.layout)&&['white','warm','sage','slate','dark'].includes(s.paper),'排版设置');
  requireValue((s.columns===undefined||['auto','single','double'].includes(s.columns))&&(s.spacing===undefined||['regular','compact','relaxed'].includes(s.spacing)),'页面设置');
  if(r.bookmarks!==undefined){
    requireValue(Array.isArray(r.bookmarks),'书签');
    const bookmarkIds=new Set<string>();
    for(const item of r.bookmarks){
      requireValue(object(item)&&typeof item.id==='string'&&!bookmarkIds.has(item.id)&&typeof item.text==='string','书签');
      const a=item.anchor;
      requireValue(object(a)&&Number.isInteger(a.chapter)&&a.chapter>=0&&a.chapter<b.chapters.length&&typeof a.blockId==='string'&&b.chapters[a.chapter].blocks.some((x:any)=>x.id===a.blockId)&&finite(a.offset)&&a.offset>=0,'书签位置');
      bookmarkIds.add(item.id);
    }
  }
  requireValue(Array.isArray(d.history),'编辑记录');
  const editIds=new Set<string>();
  for(const e of d.history){requireValue(object(e)&&typeof e.id==='string'&&!editIds.has(e.id)&&['insert','delete','restore'].includes(e.type)&&typeof e.label==='string'&&typeof e.text==='string'&&finite(e.time)&&typeof e.active==='boolean'&&Number.isInteger(e.chapter)&&e.chapter>=0&&e.chapter<b.chapters.length,'编辑记录');if(e.type==='restore')requireValue(Array.isArray(e.restored)&&e.restored.every((r:any)=>object(r)&&typeof r.source==='string'&&finite(r.start)&&finite(r.end)&&r.end>=r.start&&strings(r.deleteIds)),'恢复记录');editIds.add(e.id);}
  const drawing=d.drawing;requireValue(object(drawing)&&Array.isArray(drawing.elements)&&object(drawing.appState)&&object(drawing.files),'画布');
  const elementIds=new Set<string>();
  for(const e of drawing.elements){requireValue(object(e)&&typeof e.id==='string'&&!elementIds.has(e.id)&&['text','arrow','line','freedraw','rectangle','diamond','ellipse','image','frame','magicframe','embeddable','iframe'].includes(e.type)&&['x','y','width','height','angle','version'].every(k=>finite(e[k]))&&(e.type!=='text'||typeof e.text==='string')&&(!['arrow','line','freedraw'].includes(e.type)||Array.isArray(e.points)&&e.points.every((p:any)=>Array.isArray(p)&&p.length===2&&p.every(finite))),'画布元素');elementIds.add(e.id);}
  requireValue(drawing.appState.zoom===undefined||object(drawing.appState.zoom)&&finite(drawing.appState.zoom.value)&&drawing.appState.zoom.value>0,'画布缩放');
  return d as DocumentData;
}
