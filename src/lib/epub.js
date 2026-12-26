/* Local EPUB parsing and export. No book content is sent to a server. */
(() => {
  'use strict';
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const xml = value => String(value ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
  const basename = p => p.slice(p.lastIndexOf('/') + 1);
  const resolve = (href, base) => {
    try {
      const u = new URL(href, `https://epub.local/${base}`);
      if (u.origin !== 'https://epub.local') return null;
      return decodeURIComponent(u.pathname.slice(1));
    } catch { return null; }
  };
  const elements = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];
  function b64(bytes) {
    if (bytes.toBase64) return bytes.toBase64();
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  }
  function unb64(s) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
    const raw=atob(s), bytes=new Uint8Array(raw.length);
    for (let i=0; i<raw.length; i++) bytes[i]=raw.charCodeAt(i);
    return bytes;
  }

  class ZipReader {
    constructor(buffer) {
      this.bytes = new Uint8Array(buffer);
      this.view = new DataView(buffer);
      this.entries = new Map();
      let end = -1;
      for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
        if (this.view.getUint32(i, true) === 0x06054b50) { end = i; break; }
      }
      if (end < 0) throw new Error('这不是完整的 EPUB 文件，请重新选择原文件。');
      let offset = this.view.getUint32(end + 16, true);
      const count = this.view.getUint16(end + 10, true);
      if (count > 10000) throw new Error('这本书的文件数量过多，暂时无法打开。');
      let total = 0;
      for (let i = 0; i < count; i++) {
        if (offset + 46 > buffer.byteLength || this.view.getUint32(offset, true) !== 0x02014b50) throw new Error('电子书目录已损坏。');
        const flags = this.view.getUint16(offset + 8, true);
        const method = this.view.getUint16(offset + 10, true);
        const crc = this.view.getUint32(offset + 16, true);
        const size = this.view.getUint32(offset + 20, true);
        const unpacked = this.view.getUint32(offset + 24, true);
        const nameLength = this.view.getUint16(offset + 28, true);
        const extra = this.view.getUint16(offset + 30, true);
        const comment = this.view.getUint16(offset + 32, true);
        const local = this.view.getUint32(offset + 42, true);
        const name = decoder.decode(this.bytes.subarray(offset + 46, offset + 46 + nameLength));
        total += unpacked;
        if (total > 256 * 1024 * 1024 || unpacked > 64 * 1024 * 1024) throw new Error('这本书解压后过大，暂时无法打开。');
        if(offset+46+nameLength+extra+comment>buffer.byteLength)throw new Error('电子书目录已损坏。');
        this.entries.set(name, { flags, method, crc, size, unpacked, local });
        offset += 46 + nameLength + extra + comment;
      }
    }
    async read(name) {
      const e = this.entries.get(name);
      if (!e) throw new Error(`电子书缺少文件：${name}`);
      if (e.flags & 1) throw new Error('这本 EPUB 已加密，需要无 DRM 的原文件。');
      if (e.local + 30 > this.bytes.length || this.view.getUint32(e.local, true) !== 0x04034b50) throw new Error('电子书中的文件已损坏。');
      const start = e.local + 30 + this.view.getUint16(e.local + 26, true) + this.view.getUint16(e.local + 28, true);
      if(start+e.size>this.bytes.length)throw new Error('电子书中的文件不完整，请重新下载原书。');
      const compressed = this.bytes.subarray(start, start + e.size);
      if (e.method === 0) {if(compressed.length!==e.unpacked||crc32(compressed)!==e.crc)throw new Error('电子书中的文件已损坏，请重新下载原书。');return compressed;}
      if (e.method !== 8) throw new Error('暂不支持这本书使用的压缩格式。');
      let stream;
      try { stream = new DecompressionStream('deflate-raw'); }
      catch { throw new Error('当前浏览器不支持 EPUB 解压，请使用较新的 Safari 或 Chrome。'); }
      let result;try{result = new Uint8Array(await new Response(new Blob([compressed]).stream().pipeThrough(stream)).arrayBuffer());}catch{throw new Error('电子书中的文件解压失败，请重新下载原书。');}
      if (result.length !== e.unpacked||crc32(result)!==e.crc) throw new Error('电子书中的文件解压不完整或已损坏。');
      return result;
    }
    async text(name) { return decoder.decode(await this.read(name)); }
  }

  function parseBlocks(html, path, chapterId) {
    const template=document.createElement('template');template.innerHTML=html;
    const doc=template.content;
    doc.querySelectorAll('script,style,iframe,object,embed,form,nav,noscript,title,meta,link,base').forEach(n => n.remove());
    const blocks = [];
    let n = 0;
    const add = (type, text, extra = {}) => {
      const id = `${chapterId}-b${n++}`;
      if (!text.trim() && type !== 'image') return;
      const assets=extra.inlineAssets || [];delete extra.inlineAssets;
      const runs=[];let start=0,asset=0;
      for(let i=0;i<text.length;i++)if(text[i]==='\ufffc' && assets[asset]){
        if(i>start)runs.push({source:id,start,text:text.slice(start,i),kind:'original',deletedBy:[]});
        runs.push({source:id,start:i,text:'\ufffc',kind:'image',...assets[asset++],deletedBy:[]});start=i+1;
      }
      if(start<text.length || !runs.length)runs.push({source:id,start,text:text.slice(start),kind:'original',deletedBy:[]});
      blocks.push({ id, type, runs, ...extra });
    };
    const text = el => {
      const copy = el.cloneNode(true);
      copy.querySelectorAll('br').forEach(b => b.replaceWith('\ue000'));
      copy.querySelectorAll('img').forEach(b => b.replaceWith(b.classList.contains('epub-footnote') ? '' : '\ufffc'));
      copy.querySelectorAll('svg').forEach(b => b.remove());
      return (copy.textContent || '').replace(/[\t\r\n]+/g, '').replace(/\ue000/g,'\n').trim();
    };
    const image = el => {
      const href = el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('xlink:href');
      const src = href && resolve(href, path);
      if (src) add('image', '', { src, alt: el.getAttribute('alt') || '' });
    };
    function walk(el) {
      const tag = el.tagName?.toLowerCase();
      if (tag === 'img' || tag === 'image') { image(el); return; }
      if (/^h[1-6]$/.test(tag)) { add(tag === 'h1' ? 'h1' : 'h2', text(el)); return; }
      if (['p','li','blockquote','figcaption','pre'].includes(tag)) {
        const value = text(el);
        const cls = el.className || '';
        const boldText=[...el.querySelectorAll('b,strong')].filter(n=>!n.parentElement.closest('b,strong')).map(n=>text(n)).join('');
        const isHeading=tag==='p'&&value.length<80&&((boldText===value&&value.length>0)||/(?:^|\s)(?:title|chapter|h[1-3])(?:\d|\s|$)/i.test(cls));
        const type = isHeading ? 'h2' : tag === 'blockquote' ? 'quote' : tag === 'li' ? 'li' : 'p';
        const imgs=[...el.querySelectorAll('img,image')].filter(i=>!i.classList.contains('epub-footnote'));
        if(value.replace(/\ufffc/g,'').trim()) {
          const inlineAssets=imgs.map(i=>({src:resolve(i.getAttribute('src')||i.getAttribute('href')||i.getAttribute('xlink:href'),path),alt:i.getAttribute('alt')||''}));
          const notes=[...el.querySelectorAll('.epub-footnote')].map(i=>i.getAttribute('zy-footnote')||i.getAttribute('alt')).filter(Boolean);
          add(type,value,{inlineAssets,notes});
        } else imgs.forEach(image);
        return;
      }
      if (el.children.length === 0 && (el.textContent || '').trim()) { add('p', text(el)); return; }
      for (const child of el.childNodes) {
        if (child.nodeType === 1) walk(child);
        else if (child.nodeType === 3 && child.textContent.trim()) add('p', child.textContent.trim());
      }
    }
    walk(doc);
    return blocks;
  }

  async function importEPUB(file, progress = () => {}) {
    if (file.size > 100 * 1024 * 1024) throw new Error('请使用小于 100 MB 的文字版 EPUB。');
    const buffer = await file.arrayBuffer();
    const zip = new ZipReader(buffer);
    if (!zip.entries.has('META-INF/container.xml')) throw new Error('找不到 EPUB 的书籍目录。');
    const container = new DOMParser().parseFromString(await zip.text('META-INF/container.xml'), 'application/xml');
    const opfPath = elements(container, 'rootfile')[0]?.getAttribute('full-path');
    if (!opfPath) throw new Error('这本 EPUB 缺少书籍信息。');
    const opf = new DOMParser().parseFromString(await zip.text(opfPath), 'application/xml');
    if (opf.querySelector('parsererror')) throw new Error('书籍信息无法读取。');
    if (elements(opf, 'meta').some(m => m.getAttribute('property') === 'rendition:layout' && m.textContent.includes('pre-paginated'))) throw new Error('这本书是固定版式 EPUB，简页目前支持可重排的文字版。');
    if (zip.entries.has('META-INF/encryption.xml')) {
      const enc = await zip.text('META-INF/encryption.xml');
      if (/\.x?html/i.test(enc)) throw new Error('这本 EPUB 的正文受 DRM 保护，需要无 DRM 版本。');
    }
    const items = new Map(elements(opf, 'item').map(el => [el.getAttribute('id'), {
      path: resolve(el.getAttribute('href'), opfPath), type: el.getAttribute('media-type'), properties: el.getAttribute('properties') || '',
    }]));
    const title = elements(opf, 'title')[0]?.textContent?.trim() || file.name.replace(/\.epub$/i, '');
    const author = elements(opf, 'creator')[0]?.textContent?.trim() || '';
    const coverId = elements(opf,'meta').find(m => m.getAttribute('name') === 'cover')?.getAttribute('content');
    const coverPath = ([...items.values()].find(i => i.properties.split(/\s+/).includes('cover-image')) || items.get(coverId))?.path;
    const resources = {};
    const images = [...items.values()].filter(i => i.path && i.type?.startsWith('image/'));
    for (let index = 0; index < images.length; index++) {
      const item = images[index];
      if (!zip.entries.has(item.path)) continue;
      let bytes = await zip.read(item.path);
      if (item.type === 'image/svg+xml') {
        const svg = new DOMParser().parseFromString(decoder.decode(bytes), 'image/svg+xml');
        svg.querySelectorAll('script,foreignObject').forEach(n => n.remove());
        for (const el of svg.querySelectorAll('*')) for (const attr of [...el.attributes]) {
          if (/^on/i.test(attr.name) || (/href$/i.test(attr.name) && !attr.value.startsWith('#'))) el.removeAttribute(attr.name);
        }
        bytes = encoder.encode(new XMLSerializer().serializeToString(svg));
      }
      resources[item.path] = { type: item.type, data: b64(bytes) };
      if (index % 25 === 0) { progress(`正在保留插图 ${index + 1} / ${images.length}`); await new Promise(r => setTimeout(r, 0)); }
    }
    const tocTitles=new Map();
    const navItem=[...items.values()].find(i=>i.properties.split(/\s+/).includes('nav'));
    if(navItem?.path && zip.entries.has(navItem.path)){
      const nav=new DOMParser().parseFromString(await zip.text(navItem.path),'text/html');
      nav.querySelectorAll('a[href]').forEach(a=>{const path=resolve(a.getAttribute('href'),navItem.path);if(path&&!tocTitles.has(path))tocTitles.set(path,a.textContent.trim());});
    } else {
      const ncx=[...items.values()].find(i=>i.type==='application/x-dtbncx+xml');
      if(ncx?.path && zip.entries.has(ncx.path)){
        const nav=new DOMParser().parseFromString(await zip.text(ncx.path),'application/xml');
        elements(nav,'navPoint').forEach(n=>{const content=elements(n,'content')[0],label=elements(n,'navLabel')[0];const path=content&&resolve(content.getAttribute('src'),ncx.path);if(path&&label&&!tocTitles.has(path))tocTitles.set(path,label.textContent.trim());});
      }
    }
    const chapters = [];
    for (const ref of elements(opf, 'itemref')) {
      if (ref.getAttribute('linear') === 'no') continue;
      const item = items.get(ref.getAttribute('idref'));
      if (!item?.path || !zip.entries.has(item.path) || !/html|xml/.test(item.type)) continue;
      const id = `c${chapters.length}`;
      const blocks = parseBlocks(await zip.text(item.path), item.path, id);
      if (!blocks.length) continue;
      const heading = blocks.find(b => b.type === 'h1' || b.type === 'h2');
      chapters.push({ id, title:tocTitles.get(item.path)||(heading ? heading.runs.map(r => r.text).join('').slice(0, 65) : `第 ${chapters.length + 1} 节`), blocks });
    }
    if (!chapters.length) throw new Error('没有找到可阅读的正文。扫描图片书暂不适合文字编辑。');
    if(!chapters.some(c=>c.blocks.some(b=>b.type!=='image'&&b.runs.some(r=>r.kind==='original'&&r.text.replace(/\ufffc/g,'').trim()))))throw new Error('这本书只有图片，没有可编辑的正文。请选择文字版 EPUB。');
    let hash;
    if (globalThis.crypto?.subtle) hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(v => v.toString(16).padStart(2, '0')).join('');
    else { let h = 2166136261; for (const b of new Uint8Array(buffer)) h = Math.imul(h ^ b, 16777619); hash = `${buffer.byteLength}-${h >>> 0}`; }
    return { id: `epub-${hash}`, title, author, chapters, resources, coverPath, demo: false, formatRevision:2 };
  }

  const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k=0;k<8;k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  function crc32(bytes) { let crc = -1; for (const b of bytes) crc = table[(crc ^ b) & 255] ^ (crc >>> 8); return (crc ^ -1) >>> 0; }
  function makeZip(files) {
    const parts = [], central = [];
    let offset = 0, directoryLength = 0;
    for (const [name, value] of files) {
      const data = typeof value === 'string' ? encoder.encode(value) : value;
      const filename = encoder.encode(name);
      const header = new Uint8Array(30 + filename.length), v = new DataView(header.buffer), crc = crc32(data);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4,20,true); v.setUint16(6,0x800,true);
      v.setUint32(14,crc,true); v.setUint32(18,data.length,true); v.setUint32(22,data.length,true); v.setUint16(26,filename.length,true); header.set(filename,30);
      parts.push(header,data);
      const entry = new Uint8Array(46 + filename.length), d = new DataView(entry.buffer);
      d.setUint32(0,0x02014b50,true); d.setUint16(4,20,true); d.setUint16(6,20,true); d.setUint16(8,0x800,true);
      d.setUint32(16,crc,true); d.setUint32(20,data.length,true); d.setUint32(24,data.length,true); d.setUint16(28,filename.length,true); d.setUint32(42,offset,true); entry.set(filename,46);
      central.push(entry); directoryLength += entry.length; offset += header.length + data.length;
    }
    const end = new Uint8Array(22), v = new DataView(end.buffer);
    v.setUint32(0,0x06054b50,true); v.setUint16(8,files.length,true); v.setUint16(10,files.length,true); v.setUint32(12,directoryLength,true); v.setUint32(16,offset,true);
    return new Blob([...parts,...central,end], { type:'application/epub+zip' });
  }
  function exportEPUB(book) {
    const files = [['mimetype','application/epub+zip'],['META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>']];
    const imagePaths = new Map(); let count = 0;
    let imageManifest = '';
    for (const [path, resource] of Object.entries(book.resources || {})) {
      const ext = basename(path).match(/\.[a-z0-9]+$/i)?.[0] || '.png';
      const out = `images/i${count}${ext}`;
      imagePaths.set(path,out); files.push([`EPUB/${out}`,unb64(resource.data)]);
      imageManifest += `<item id="img${count}" href="${xml(out)}" media-type="${xml(resource.type)}"${book.coverPath===path?' properties="cover-image"':''}/>`; count++;
    }
    let manifest = '', spine = '', toc = '';
    book.chapters.forEach((chapter, i) => {
      const href = `text/ch-${i}.xhtml`;
      manifest += `<item id="ch${i}" href="${href}" media-type="application/xhtml+xml"/>`;
      spine += `<itemref idref="ch${i}"/>`; toc += `<li><a href="${href}">${xml(chapter.title)}</a></li>`;
      let body = '';
      for (const block of chapter.blocks) {
        if (block.type === 'image') { const src = imagePaths.get(block.src); if (src) body += `<figure><img src="../${xml(src)}" alt="${xml(block.alt)}"/></figure>`; continue; }
        const tag = ['h1','h2','h3'].includes(block.type) ? block.type : block.type === 'quote' ? 'blockquote' : 'p';
        const contents = block.runs.filter(r => !r.suppressed && !r.deletedBy?.length).map(r => r.kind==='image' ? (imagePaths.has(r.src)?`<img class="inline-image" src="../${xml(imagePaths.get(r.src))}" alt="${xml(r.alt)}"/>`:xml(r.alt||'')) : r.kind === 'thought' ? `<span class="thought">${xml(r.text)}</span>` : xml(r.text)).join('').replace(/\n/g,'<br/>');
        body += `<${tag}>${contents}</${tag}>`;
        for(const note of block.notes||[])body+=`<p class="note">注：${xml(note)}</p>`;
      }
      files.push([`EPUB/${href}`,`<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN"><head><title>${xml(chapter.title)}</title><style>body{line-height:1.9}p{margin:0 0 1em}img{max-width:100%;max-height:90vh}.inline-image{max-height:1.5em;vertical-align:middle}.note{font-size:.85em;color:#777}figure{text-align:center;margin:1em 0}.thought{color:#526c91}</style></head><body>${body}</body></html>`]);
    });
    files.push(['EPUB/nav.xhtml',`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>目录</title></head><body><nav epub:type="toc"><h1>目录</h1><ol>${toc}</ol></nav></body></html>`]);
    files.push(['EPUB/package.opf',`<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${xml(book.id)}-edited</dc:identifier><dc:title>${xml(book.title)}（编辑版）</dc:title><dc:creator>${xml(book.author)}</dc:creator><dc:language>zh-CN</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/,'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${manifest}${imageManifest}</manifest><spine>${spine}</spine></package>`]);
    return makeZip(files);
  }
  window.JianyeEPUB = { importEPUB, exportEPUB, parseBlocks, ZipReader };
})();

export const { importEPUB, exportEPUB, parseBlocks, ZipReader } = window.JianyeEPUB;
