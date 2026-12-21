import {cp, readFile, readdir, rm, mkdir, writeFile} from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const output = new URL('../vercel-static/', import.meta.url);
const entries = await readdir(dist, {withFileTypes: true});
await rm(output, {force: true, recursive: true});
await mkdir(output, {recursive: true});
for (const entry of entries) {
  if (entry.isFile() && /\.(html|css|js|jpg|png|ttf|woff2|txt)$/.test(entry.name)) {
    await cp(new URL(entry.name, dist), new URL(entry.name, output));
  }
}
const index = new URL('index.html', output);
const html = await readFile(index, 'utf8');
await writeFile(index, html.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="blockquest-classroom" content="enabled">'));
