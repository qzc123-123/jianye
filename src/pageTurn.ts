/** Freeze one complete spread so text and folios retain their exact layout. */
export function spreadSnapshot(flow:HTMLElement,window:HTMLElement,offset:number,first:number,total:number){
  const spread=document.createElement('div');spread.className='spread-content';
  const clip=document.createElement('div');clip.className='leaf-text-clip';
  Object.assign(clip.style,{top:`${window.offsetTop}px`,height:`${window.clientHeight}px`,width:`${window.clientWidth}px`});
  const copy=flow.cloneNode(true) as HTMLElement;copy.className=flow.className.replace('book-flow','page-text-snapshot');copy.removeAttribute('contenteditable');copy.removeAttribute('role');copy.removeAttribute('tabindex');
  Object.assign(copy.style,{width:`${window.clientWidth}px`,height:`${window.clientHeight}px`,transform:`translate3d(${-offset}px,0,0)`});
  copy.querySelectorAll<HTMLElement>('*').forEach(node=>{node.removeAttribute('contenteditable');node.removeAttribute('data-block');node.removeAttribute('data-start');node.removeAttribute('data-end');node.classList.remove('reading-part');});
  clip.append(copy);spread.append(clip);
  for(const [number,right] of [[first,false],[first+1,true]] as const)if(number<=total){const folio=document.createElement('span');folio.className=`leaf-folio ${right?'folio-right':'folio-left'}`;folio.textContent=String(number);spread.append(folio);}
  return spread;
}

/** Flat, opaque spreads move without folding, rotating or blending glyphs. */
export function preparePageTurn(plane:HTMLElement,currentSpread:HTMLElement,direction:number){
  const width=plane.clientWidth;
  const layer=document.createElement('div');layer.className='turning-sheet flat-page-turn';layer.dataset.direction=String(direction);layer.inert=true;layer.setAttribute('aria-hidden','true');
  const track=document.createElement('div');track.className='spread-track';
  const current=document.createElement('div');current.className='slide-spread spread-current';current.append(currentSpread);
  const target=document.createElement('div');target.className='slide-spread spread-next';target.style.left=`${direction*100}%`;
  track.append(current,target);layer.append(track);plane.append(layer);
  let animation:Animation|null=null,finished=false;
  const stop=()=>{if(finished)return;finished=true;animation?.cancel();layer.remove();plane.classList.remove('page-turn-active');};
  return {start(nextSpread:HTMLElement){
    if(finished)return;target.append(nextSpread);plane.classList.add('page-turn-active');
    animation=track.animate([{transform:'translate3d(0,0,0)'},{transform:`translate3d(${-direction*width}px,0,0)`}],{duration:380,easing:'cubic-bezier(.22,.7,.22,1)',fill:'forwards'});
    animation.onfinish=stop;
  },cancel:stop,get active(){return !finished;}};
}
