const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const header = $('header');
const menu = $('.hamburger');
const features = $$('.choices button');
const plate = $('.plate');
const home = $('#home');
const sheet = $('#sheet');
const screen = $('#screen');
const reader = $('#reader');
const video = $('video');
const sound = $('#sound');
const rain = new Audio();
rain.loop = true;
rain.preload = 'none';
rain.src = '/media/rain.mp3';

function toggleMenu(open) {
  header.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.onclick = () => toggleMenu(!header.classList.contains('open'));
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') toggleMenu(false);
});
function sticky() { header.classList.toggle('scrolled', scrollY > 38); }
window.addEventListener('scroll', sticky, { passive: true });
sticky();

if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
  if (matchMedia('(pointer: fine)').matches) {
    home.onpointermove = e => {
      plate.style.setProperty('--px', (e.clientX / innerWidth - .5) * -11 + 'px');
      plate.style.setProperty('--py', (e.clientY / innerHeight - .5) * -7 + 'px');
    };
    home.onpointerleave = () => plate.removeAttribute('style');
  }
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.remove('pending');
        io.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px 4% 0px' });
  $$('.reveal').forEach(el => {
    if (el.getBoundingClientRect().top > innerHeight) el.classList.add('pending');
    io.observe(el);
  });
}

function setRain(on) {
  sound.setAttribute('aria-pressed', String(on));
  sound.lastElementChild.textContent = on ? '关闭雨声' : '聆听雨声';
  if (on) rain.play().catch(() => setRain(false));
  else rain.pause();
}
sound.onclick = () => setRain(rain.paused);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    rain.pause();
    video.pause();
  } else if (sound.getAttribute('aria-pressed') === 'true' && !screen.open) setRain(true);
});

function info(install) {
  $('#news').hidden = install;
  $('#install').hidden = !install;
  $('#sheet-title').textContent = install ? '下载已开始' : '更新日志';
  sheet.showModal();
  sheet.scrollTop = 0;
}
$$('[data-news]').forEach(el => el.onclick = () => info(false));
$$('[data-download]').forEach(el => el.onclick = () => setTimeout(() => info(true), 50));

const shots = $$('.preview img');
features.forEach((button, index) => {
  button.onclick = () => {
    features.forEach((el, i) => {
      el.setAttribute('aria-expanded', String(i === index));
      el.nextElementSibling.inert = i !== index;
      shots[i].hidden = i !== index;
    });
  };
});

function focusScreen(clip) {
  const full = $('#screen img');
  video.hidden = $('.film-dl').hidden = !clip;
  full.hidden = clip;
  if (!clip) {
    const current = shots.find(img => !img.hidden);
    full.src = current.src;
    full.alt = current.alt;
  } else {
    rain.pause();
    video.poster = video.dataset.poster;
    video.src = $('.film-dl').href;
    video.play().catch(() => {}); // Native controls remain available.
  }
  screen.showModal();
}
$('.watch').onclick = () => focusScreen(true);
$('.preview').onclick = () => focusScreen(false);
$('#screen img').onclick = () => screen.classList.toggle('zoomed');
screen.onclose = () => {
  screen.classList.remove('zoomed');
  if (!video.hidden) {
    video.pause();
    // Dropping the source cancels buffered network requests before the next activity.
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.load();
    if (sound.getAttribute('aria-pressed') === 'true') setRain(true);
  }
};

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
      const response = await fetch('/books/jianye-sample.epub');
      if (!response.ok) throw Error();
      file = new File([await response.blob()], '雨停以后.epub', {type:'application/epub+zip'});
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
$('#sample').onclick = () => openReader();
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
