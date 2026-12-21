import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {assetTypes, localAdventureIndex} from './site-runtime.mjs';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const serverDir = new URL('server/', dist);
const manifestDir = new URL('.openai/', dist);
const read = file => readFile(new URL(file, root), 'utf8');
const files = await readdir(dist, {withFileTypes: true});
const assets = {};
for (const file of files) {
  const suffix = file.name.split('.').pop();
  if (file.isFile() && Object.hasOwn(assetTypes, suffix)) {
    const bytes = await readFile(new URL(file.name, dist));
    assets[file.name] = file.name === 'index.html'
      ? Buffer.from(localAdventureIndex(bytes.toString('utf8'))).toString('base64')
      : bytes.toString('base64');
  }
}
const manifest = JSON.parse(await read('.openai/hosting.json'));
if (manifest.static) throw Error('Remove the static hosting declaration before building the Worker.');

const source = [
  await read('dist/game-config.js'),
  await read('dist/quest-model.js'),
  await read('backend/quest-endpoint.mjs'),
  await read('backend/site-runtime.mjs'),
  'const assets = ' + JSON.stringify(assets) + ';',
  'const systemPrompt = ' + JSON.stringify(await read('backend/game-parser.system.md')) + ';',
  'const schema = ' + JSON.stringify(JSON.parse(await read('backend/game-config.schema.json'))) + ';',
  `const generate = createQuestEndpoint({
    systemPrompt, schema, validateConfig: globalThis.BQConfig.validate,
    validCategory: globalThis.BQModel.validCategory, languages: globalThis.BQModel.LANGUAGES,
  });
  const serveAsset = filename => Object.hasOwn(assets, filename) ? Uint8Array.from(atob(assets[filename]), c => c.charCodeAt(0)) : null;
  export default {fetch: createSiteHandler(generate, serveAsset)};`,
].join('\n');
await mkdir(serverDir, {recursive: true});
await mkdir(manifestDir, {recursive: true});
await writeFile(new URL('index.js', serverDir), source);
await writeFile(new URL('hosting.json', manifestDir), JSON.stringify(manifest, null, 2) + '\n');
console.log('Built BlockQuest Worker and hosting manifest.');
