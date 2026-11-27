import type { Book,Chapter,Settings } from './model';
import {paragraphParts,textOf} from './model';

export type BookPagination={offsets:number[];total:number};
const cache=new WeakMap<Chapter,{key:string;count:number}>();
/** Measure using the same columns and typography, without changing the visible book. */
export async function paginateBook(book:Book,settings:Settings,flow:HTMLElement,win:HTMLElement,imageURL:(path?:string)=>string,cancelled:()=>boolean):Promise<BookPagination|null>{
  await document.fonts.ready;if(cancelled())return null;
  const style=getComputedStyle(flow),width=win.clientWidth,height=win.clientHeight,pages=innerWidth<760?1:2,gap=parseFloat(style.columnGap),stride=(width+gap)/pages;
  const metrics=[width,height,settings.fontSize,settings.font,settings.layout,style.lineHeight,style.letterSpacing,gap,pages].join('|');
  const host=document.createElement('div');host.className='book-pagination-measure';Object.assign(host.style,{position:'fixed',left:'-100000px',top:'0',width:`${width}px`,height:`${height}px`,visibility:'hidden',pointerEvents:'none',overflow:'hidden'});host.inert=true;host.setAttribute('aria-hidden','true');document.body.append(host);
  const offsets:number[]=[];let total=0;
  try{for(let ci=0;ci<book.chapters.length;ci++){
    if(cancelled())return null;const chapter=book.chapters[ci];offsets.push(total);
    const key=metrics+JSON.stringify(chapter.blocks.map(b=>[b.type,b.src,b.alt,b.notes,textOf(b)]));let count=cache.get(chapter)?.key===key?cache.get(chapter)!.count:0;
    if(!count){
      const article=document.createElement('article');article.className=`page-text-snapshot font-${settings.font}`;Object.assign(article.style,{width:`${width}px`,height:`${height}px`,fontSize:`${settings.fontSize}px`});
      chapter.blocks.forEach((b,bi)=>{
        if(b.type==='image'){const figure=document.createElement('figure');figure.className='book-figure';const img=new Image();img.src=imageURL(b.src);figure.append(img);if(b.alt&&b.alt.length<80){const caption=document.createElement('figcaption');caption.textContent=b.alt;figure.append(caption);}article.append(figure);return;}
        const parts=paragraphParts(b,settings.layout==='comfortable');parts.forEach((part,i)=>{
          const tag=b.type==='h1'||b.type==='h2'&&bi===0?'h1':b.type==='h2'?'h2':b.type==='quote'?'blockquote':'p';const node=document.createElement(tag);if(b.type==='li')node.classList.add('list-paragraph');if(bi===1&&b.type==='h2')node.classList.add('chapter-subtitle');
          for(const r of part.runs){const span=document.createElement('span');span.className='book-run';if(r.kind==='image'){const marker=document.createElement('span');marker.className='image-marker';marker.textContent='\ufffc';const img=new Image();img.className='inline-formula';img.src=imageURL(r.src);span.append(marker,img);}else span.textContent=r.text;node.append(span);}
          if(i===parts.length-1&&b.notes?.length){const note=document.createElement('button');note.className='note-marker';note.textContent='注';node.append(note);}article.append(node);
        });
      });
      host.replaceChildren(article);await Promise.all([...article.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));if(cancelled())return null;
      count=Math.max(pages,Math.round((article.scrollWidth+gap)/stride));cache.set(chapter,{key,count});
      // Yield between chapters so typing and mouse selection stay responsive.
      await new Promise(r=>setTimeout(r,0));
    }
    total+=Math.ceil(count/pages)*pages;
  }return {offsets,total};}finally{host.remove();}
}
