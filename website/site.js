const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const header = $('header');
const menu = $('.hamburger');
const sheet = $('#sheet');
const screen = $('#screen');
const reader = $('#reader');
const video = $('video');
const stage = $('.stage');
const chapters = $$('.scenes article');
const links = $$('nav a');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width: 760px)');

function toggleMenu(open) {
  header.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.onclick = () => toggleMenu(!header.classList.contains('open'));
document.addEventListener('click', e => {
  if (!menu.contains(e.target)) toggleMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') toggleMenu(false);
});

const quote = $('.quotation');
const mark = $('.bookmark');
const board = $('.clippings');
const caption = $('#scene-caption');
let chapter = -1, toastTimer, changing = false;

function notify(message) {
  const toast = $('.notice');
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.toggle('on', Boolean(message));
  if (message) toastTimer = setTimeout(() => toast.classList.remove('on'), 1900);
}
function flip(showBoard) {
  board.hidden = !showBoard;
  $('.folio').inert = showBoard;
  $('#switch span').textContent = showBoard ? '回到原文' : '看看摘录画布';
  caption.textContent = '交互演示 · ' + (showBoard ? '整理摘录' : ['原页摘录','写想法与书签','夜读'][chapter]);
}
function changeChapter(i) {
  const advance = chapter === 0 && i === 1 && stage.classList.contains('current-view');
  chapter = i;
  stage.dataset.active = i;
  chapters.forEach((a, j) => a.classList.toggle('current', i === j));
  $$('.indicator i').forEach((el, j) => el.classList.toggle('current', i === j));
  notify('');
  flip(i === 2);
  if (advance && !stage.classList.contains('saved') && !document.querySelector('dialog[open]')) saveQuote();
}
function flash(element) {
  if (!reduced.matches) element.animate([{backgroundColor:'#f4ab5799'},{backgroundColor:'transparent'}],{duration:1650});
}
function saveQuote() {
  flip(false);
  if (changing) return;
  const from = quote.getBoundingClientRect(), to = $('#canvas-toggle').getBoundingClientRect();
  stage.classList.add('saved');
  function landed() {
    changing = false;
    flash($('.next-line'));
    if (board.hidden) notify('已摘到画布');
  }
  if (reduced.matches) return landed();
  changing = true;
  const flying = document.createElement('span');
  flying.className = 'flying';
  flying.textContent = quote.textContent;
  Object.assign(flying.style, {left:from.left+'px',top:from.top+'px',font:getComputedStyle(quote).font});
  document.body.append(flying);
  const dx = to.x + to.width/2 - from.x - from.width/2;
  const dy = to.y + to.height/2 - from.y - from.height/2;
  const flight = flying.animate([
    {transform:'none',opacity:.95},
    {transform:'translate(6px,-28px) rotate(-3deg)',opacity:1,offset:.28},
    {transform:'translate('+dx+'px,'+dy+'px) scale(.06) rotate(-14deg)',opacity:0}
  ], {duration:820, easing:'cubic-bezier(.32,.02,.26,.98)'});
  flight.finished.then(() => { flying.remove(); landed(); });
}
quote.onclick = $('#clip').onclick = saveQuote;
function bookmark() {
  flip(false);
  const enabled = mark.getAttribute('aria-pressed') !== 'true';
  mark.setAttribute('aria-pressed', String(enabled));
  mark.setAttribute('aria-label', enabled ? '移除本页书签' : '添加本页书签');
  $('#mark span').textContent = enabled ? '移除这一页的书签' : '给这一页加书签';
  notify(enabled ? '已添加书签，可在目录中查看' : '已移除书签');
}
mark.onclick = $('#mark').onclick = bookmark;
$('#canvas-toggle').onclick = () => flip(true);
function returnToPage() {
  flip(false);
  stage.classList.add('saved');
  flash(quote);
}
$('#switch').onclick = () => board.hidden ? flip(true) : returnToPage();
$('.source').onclick = returnToPage;
document.addEventListener('keydown', e => {
  if (e.repeat || !(e.metaKey || e.ctrlKey) || document.querySelector('dialog[open]')) return;
  const rect = stage.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > innerHeight || !board.hidden) return;
  const key = e.key.toLowerCase();
  if (key === 'e' || key === 'd') {
    e.preventDefault();
    key === 'e' ? saveQuote() : bookmark();
  }
});

const progress = $('.progress');
const sections = links.map(el => $(el.hash));
let scheduled = false;
function paintScroll() {
  scheduled = false;
  const h = innerHeight;
  const cursor = h * (mobile.matches ? .76 : .51);
  const active = chapters.reduce((index, article, i) => article.getBoundingClientRect().top < cursor ? i : index,0);
  if (active !== chapter) changeChapter(active);
  const current = sections.findLastIndex(el => el.getBoundingClientRect().top <= h * .35);
  links.forEach((a,i) => {
    if (i === current) a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  });
  header.classList.toggle('scrolled', scrollY > 32);
  progress.style.transform = 'scaleX('+ Math.max(0,scrollY/(document.documentElement.scrollHeight-h)) +')';
}
function schedulePaint() {
  if (!scheduled) requestAnimationFrame(paintScroll);
  scheduled = true;
}
addEventListener('scroll', schedulePaint, {passive:true});
addEventListener('resize', schedulePaint);
paintScroll();
const io = new IntersectionObserver(entries => {
  for (const {isIntersecting,target} of entries) {
    if (target === stage) {
      stage.classList.toggle('current-view', isIntersecting);
    } else if (isIntersecting) {
      target.classList.remove('pending');
      io.unobserve(target);
    }
  }
}, { threshold: .1 });
io.observe(stage);
$$('.reveal').forEach(el => {
  if (el.getBoundingClientRect().top > innerHeight) el.classList.add('pending');
  io.observe(el);
});

// Small glints across the water. Draw only while this section is visible.
const sea = $('.seascape canvas');
const ctx = sea.getContext('2d');
if (ctx) {
  const sparkles = Array.from({length:72},(_,i) => {
    const x = .219 + .43 * Math.random();
    const top = .562 + Math.random()*.043;
    const bottom = .71 + Math.random()*.082;
    const y = i<46 ? top : bottom;
    return {x,y,phase:Math.random()*Math.PI*2,rate:1+Math.random()*1.8,r:i<46?2+Math.random()*3:3+Math.random()*6};
  }).filter(({x,y}) => y < .67 || (x>.31 && x<.55));
  sea.width=1672; sea.height=941;
  let handle = 0, fresh = 0, visible = false;
  function glint(time) {
    if (time-fresh > 42) {
      ctx.clearRect(0,0,1672,941);
      fresh = time;
      for (const {x,y,phase,rate,r} of sparkles) {
        const k = Math.max(0,Math.sin(phase+time/1000*rate))**6;
        if(k<.025) continue;
        ctx.fillStyle = 'rgba(255,255,245,'+k*.93+')';
        const pos = x*1672+Math.sin(time/1100+phase)*4;
        ctx.fillRect(pos-k*r,y*941,r*2*k,1.7);
        if(k>.78) ctx.fillRect(pos,y*941-r*.5,1.3,r);
      }
    }
    handle=requestAnimationFrame(glint);
  }
  function refresh() {
    cancelAnimationFrame(handle);
    ctx.clearRect(0,0,1672,941);
    if (visible && !document.hidden && !reduced.matches && !document.querySelector('dialog[open]')) handle=requestAnimationFrame(glint);
  }
  new IntersectionObserver(([entry]) => {visible=entry.isIntersecting;refresh()}).observe(sea);
  reduced.addEventListener('change',refresh);
  document.addEventListener('visibilitychange', refresh);
  $$('dialog').forEach(d => new MutationObserver(refresh).observe(d,{attributes:true,attributeFilter:['open']}));
}

$$('[data-download]').forEach(el => el.onclick = () => setTimeout(() => {
  if(!sheet.open){ sheet.showModal(); sheet.scrollTop = 0; }
}, 80));
const full = $('#screen img');
function focusScreen(button) {
  video.hidden = $('.film-dl').hidden = Boolean(button);
  full.hidden = !button;
  if (button) {
    full.src = '/media/'+button.dataset.art+'.webp';
    full.alt = button.querySelector('strong').textContent + '实际界面';
  } else {
    video.poster = video.dataset.poster;
    video.src = $('.film-dl').href;
    video.play().catch(() => {});
  }
  screen.showModal();
}
$$('.watch').forEach(button => button.onclick = () => focusScreen());
$$('.update').forEach(button => button.onclick = () => focusScreen(button));
full.onclick = () => screen.classList.toggle('zoomed');
screen.onclose = () => {
  screen.classList.remove('zoomed');
  if (!video.hidden) {
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.load();
  }
  full.removeAttribute('src');
};
document.addEventListener('visibilitychange', () => { if (document.hidden) video.pause() });
const wide = $('#wide');
if (!document.fullscreenEnabled) wide.hidden = true;
wide.onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  wide.textContent = document.fullscreenElement ? '退出全屏' : '全屏阅读';
});

const input = $('#upload input');
const status = $('#status');
const drop = $('#upload');
let closing = false;
async function closeReader() {
  if (closing) return;
  closing = true;
  const frame = $('#reader iframe');
  try {
    await frame?.contentWindow.jianye?.flush();
    if (document.fullscreenElement) await document.exitFullscreen();
    frame?.remove();
    reader.close();
  } catch {
    $('#reader>div span').textContent = '保存失败，请先保存副本';
  } finally {
    closing = false;
  }
}
reader.oncancel = e => { e.preventDefault(); closeReader(); };

async function openReader(file) {
  if (reader.open) return;
  if (file && !/\.epub$/i.test(file.name)) {
    status.textContent = '请选择 .epub 格式的电子书。';
    return;
  }
  status.textContent = '只在当前浏览器打开，书和笔记不会上传。';
  const frame = document.createElement('iframe');
  frame.title = '简页阅读器';
  frame.src = '/read/';
  frame.style.visibility = 'hidden';
  $('#reader p').textContent = '正在翻开书页…';
  $('#reader>div span').textContent = '在线试读';
  reader.append(frame);
  reader.showModal();
  try {
    if (!file) {
      const response = await fetch('/media/coast.epub');
      if (!response.ok) throw Error();
      file = new File([await response.blob()], '靠海的那一边.epub', {type:'application/epub+zip'});
    }
    const deadline = performance.now() + 30000;
    while (frame.isConnected && !frame.contentWindow.jianye) {
      if (performance.now() > deadline) throw Error();
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (!frame.isConnected) return;
    const api = frame.contentWindow.jianye;
    await api.openFile(file);
    if (!frame.isConnected) return;
    $('#reader p').textContent = '';
    frame.style.visibility = 'visible';
    frame.focus();
  } catch {
    if (frame.isConnected) $('#reader p').textContent = '书页未能载入，请检查网络后重试。';
  }
}
$$('.sample').forEach(button => button.onclick = () => openReader());
$('#pick').onclick = () => input.click();
input.onchange = () => {
  if (input.files[0]) openReader(input.files[0]);
  input.value = '';
};
window.addEventListener('dragover', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  if (!document.querySelector('dialog[open]')) drop.classList.add('drag');
});
window.addEventListener('dragleave', e => {
  if (!e.relatedTarget) drop.classList.remove('drag');
});
window.addEventListener('drop', e => {
  e.preventDefault();
  drop.classList.remove('drag');
  if (!e.dataTransfer.files.length || document.querySelector('dialog[open]')) return;
  if (!/\.epub$/i.test(e.dataTransfer.files[0].name)) drop.scrollIntoView();
  openReader(e.dataTransfer.files[0]);
});

$$('dialog').forEach(dialog => {
  const close = dialog === reader ? closeReader : () => dialog.close();
  dialog.querySelector('.close').onclick = close;
  dialog.onclick = e => {
    if (e.target !== dialog || dialog === reader) return;
    const rect = dialog.getBoundingClientRect();
    if (dialog === screen || e.clientX < rect.left || e.clientX > rect.right ||
        e.clientY < rect.top || e.clientY > rect.bottom) close();
  };
});
