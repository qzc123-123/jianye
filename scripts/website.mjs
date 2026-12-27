import { cp, copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { build } from 'vite';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const out = 'website-dist';
const base = process.argv[2] || '/';
if (!/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(base)) throw Error('站点路径应以 / 开头和结尾');
const zip = 'Jianye-macOS.zip';
const sums = await readFile('release/SHA256SUMS', 'utf8');
const sum = createHash('sha256').update(await readFile('release/' + zip)).digest('hex');
if (sums.trim() !== sum + '  ' + zip) throw Error('安装包未通过 SHA-256 校验');
const { version } = JSON.parse(await readFile('package.json'));
if (!(await readFile('website/index.html', 'utf8')).includes('v' + version + '/')) throw Error('官网版本与安装包不一致');
await rm(out, {recursive:true, force:true});
process.env.VITE_JIANYE_PERSONAL = 'false';
await build({ base, build: {outDir:out} });
execFileSync(process.execPath, ['scripts/prepare-web-assets.mjs','build',out]);
await mkdir(join(out,'downloads'), {recursive:true});
await mkdir(join(out,'read'));
const copy = (source, target) => cp(source, join(out,target), {
  recursive:true, filter: path => !path.split('/').pop().startsWith('.')
});
await rename(join(out,'index.html'),join(out,'read/index.html'));
await copy('website/media','media');
if (base === '/') await copy('website/_headers','_headers');
for (const name of ['index.html','404.html','site.js','style.css']) {
  let source = await readFile('website/'+name,'utf8');
  // Inline the small landing page stylesheet to avoid a render-blocking round trip.
  if (name === 'index.html') {
    const css = await readFile('website/style.css','utf8');
    source = source.replace(/<link rel="stylesheet" href="\/style\.css[^"]*">/, () => '<style>'+css+'</style>');
  }
  const content = source.replace(/(["'])\/(?!\/)/g, (_url, quote) => quote + base);
  await writeFile(join(out,name), content);
}
await copy('licenses','licenses');
await copy('native/EXCALIDRAW-LICENSE.txt','licenses/EXCALIDRAW-LICENSE.txt');
for (const item of [zip,'SHA256SUMS']) await copyFile('release/'+item, join(out,'downloads',item));
for (const file of await readdir(out, { recursive:true })) {
  const path = join(out,file);
  if ((await stat(path)).size > 25*1024*1024) throw Error(file + ' 超出网站的单文件预算');
  if (file.endsWith('.js') && (await readFile(path,'utf8')).includes('world-logic.epub')) throw Error('需要非个人版本的阅读器');
}
console.log('简页 '+version+' 静态站点已生成于 '+out);
