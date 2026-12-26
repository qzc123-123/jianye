import { cp, copyFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const out = 'website-dist';
const zip = 'Jianye-macOS.zip';
const sums = await readFile('release/SHA256SUMS', 'utf8');
const sum = createHash('sha256').update(await readFile('release/' + zip)).digest('hex');
if (sums.trim() !== sum + '  ' + zip) throw Error('安装包未通过 SHA-256 校验');
const { version } = JSON.parse(await readFile('package.json'));
if (!(await readFile('website/index.html', 'utf8')).includes('v' + version + '/')) throw Error('官网版本与安装包不一致');
await rm(out, {recursive:true, force:true});
await mkdir(join(out,'downloads'), {recursive:true});
await mkdir(join(out,'read'));
const copy = (source, target) => cp(source, join(out,target), {
  recursive:true, filter: path => !path.split('/').pop().startsWith('.')
});
for (const item of ['media','_headers','404.html','index.html','style.css','site.js']) await copy('website/'+item, item);
for (const item of ['assets','excalidraw','THIRD-PARTY-NOTICES.txt']) await copy('app-dist/'+item, item);
await copy('app-dist/index.html','read/index.html');
await copy('public/books/jianye-sample.epub','books/jianye-sample.epub');
await copy('licenses','licenses');
await copy('native/EXCALIDRAW-LICENSE.txt','licenses/EXCALIDRAW-LICENSE.txt');
for (const item of [zip,'SHA256SUMS']) await copyFile('release/'+item, join(out,'downloads',item));
for (const file of await readdir(out, { recursive:true })) {
  const path = join(out,file);
  if ((await stat(path)).size > 25*1024*1024) throw Error(file + ' 超出 Pages 的单文件限制');
  if (file.endsWith('.js') && (await readFile(path,'utf8')).includes('world-logic.epub')) throw Error('需要非个人版本的阅读器');
}
console.log('简页 '+version+' 静态站点已生成于 '+out);
