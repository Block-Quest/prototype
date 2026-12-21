export const assetTypes = Object.freeze({
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  jpg: 'image/jpeg',
  png: 'image/png',
  ttf: 'font/ttf',
  txt: 'text/plain; charset=utf-8',
});

export function localAdventureIndex(html) {
  return html.replace('data-blockquest-mode="classroom"', 'data-blockquest-mode="local"');
}

export function createSiteHandler(generateQuest, serveAsset) {
  return async (request, env) => {
    const path = new URL(request.url).pathname;
    if (path === '/api/quests/generate') return generateQuest(request, env);
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response('Method not allowed', {status: 405, headers: {allow: 'GET, HEAD'}});
    }
    const filename = path === '/' ? 'index.html' : path.slice(1);
    if (!/^[\w.-]+\.(?:html|css|js|jpg|png|ttf|txt)$/.test(filename)) {
      return new Response('Not found', {status: 404});
    }
    const asset = await serveAsset(filename);
    if (asset == null) return new Response('Not found', {status: 404});
    return new Response(request.method === 'HEAD' ? null : asset, {
      headers: {
        'content-type': assetTypes[filename.split('.').pop()],
        'x-content-type-options': 'nosniff',
      },
    });
  };
}
