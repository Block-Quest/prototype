import {cp, readFile, readdir, rm, mkdir} from 'node:fs/promises';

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
const index = await readFile(new URL('index.html', output), 'utf8');
if (!index.includes('data-blockquest-mode="classroom"') || !index.includes('id="classroomJoin"')) {
  throw Error('Vercel must serve the Classroom landing page at /.');
}
