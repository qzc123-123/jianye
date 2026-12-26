import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const mode = process.argv[2];
if (mode !== 'dev' && mode !== 'build') throw new Error('Use dev or build.');
const target = mode === 'dev' ? 'public' : process.argv[3] === 'website-dist' ? 'website-dist' : 'app-dist';
const fonts = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts';
const canvasFonts = join(target, 'excalidraw/fonts');
await mkdir(join(target, 'excalidraw'), { recursive: true });
await cp(fonts, canvasFonts, {
  recursive: true,
  filter: source => source !== join(fonts, 'Liberation'),
});
// Keep Excalidraw's expected asset URL while using the SIL OFL Arimo face.
await mkdir(join(canvasFonts, 'Liberation'), { recursive: true });
await cp('assets/Arimo-Regular.woff2', join(canvasFonts, 'Liberation/LiberationSans-Regular.woff2'));

if (mode === 'build') {
  await mkdir(join(target, 'books'), { recursive: true });
  await cp('public/books/jianye-sample.epub', join(target, 'books/jianye-sample.epub'));

  const { packages } = JSON.parse(await readFile('package-lock.json', 'utf8'));
  const notices = [];
  for (const [directory, info] of Object.entries(packages)) {
    if (!directory || info.dev) continue;
    const files = await readdir(directory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const file of files) {
      if (!file.isFile() || !/^(license|licence|notice|copying|copyright)([._-]|$)/i.test(file.name)) continue;
      const license = await readFile(join(directory, file.name), 'utf8');
      notices.push(`${directory} (${info.version}) — ${file.name}\n\n${license.trim()}`);
    }
  }
  await writeFile(join(target, 'THIRD-PARTY-NOTICES.txt'), notices.join('\n\n' + '-'.repeat(72) + '\n\n'));
}
