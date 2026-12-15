// Service worker do Cifra Expert: deixa o app instalável e faz ele abrir rápido e sem internet.
// Fica na raiz do site porque só controla as páginas da própria pasta para baixo.

/* Trocar o nome apaga o cache antigo na próxima visita (use se mudar a forma de guardar). */
const CACHE = 'cifra-expert-1';
/* pdf.js: sem ele não dá para abrir PDF nenhum, nem os do aparelho. A versão está no endereço, então nunca muda. */
const PDFJS = ['https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'];
/* alphaTab (tabs do Guitar Pro/MusicXML, js/tab.js): programa, fonte das notas e som, guardados na primeira tab aberta.
   Também tem a versão no endereço, então o que está no cache vale para sempre. */
const ALPHATAB = 'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.9.0/dist/';
const INICIO = new URL('./', self.location).href;

self.addEventListener('install', e => {
  self.skipWaiting();
  /* pdf.js é opcional aqui: se a internet falhar, ele entra no cache na primeira cifra aberta */
  e.waitUntil(caches.open(CACHE).then(c => Promise.all([c.add(INICIO), ...PDFJS.map(u => c.add(u).catch(() => {}))])).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* A página manda a lista do que carregou (js, css, ícones) logo depois de abrir, para a primeira visita já
   deixar tudo guardado: nela o service worker ainda não estava no meio dos pedidos. */
self.addEventListener('message', e => {
  if (e.data?.tipo !== 'guardar') return;
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(e.data.urls.filter(meu).map(async u => {
    if (!(await c.match(u))) await guardar(u, await fetch(u)).catch(() => {});
  }))).catch(() => {}));
});

const meu = u => new URL(u).origin === self.location.origin;
/* js/css publicados levam ?v=<commit> (ver o workflow): o conteúdo de um endereço desses nunca muda */
const versionado = u => new URL(u).searchParams.has('v');

/* Guarda só respostas completas (o áudio pede pedaços, 206, que o cache recusa) e apaga as versões
   antigas do mesmo arquivo (outro ?v=), para o cache não crescer a cada publicação. */
async function guardar(chave, r) {
  if (!r || r.status !== 200 || r.redirected) return;
  const c = await caches.open(CACHE), url = new URL(chave);
  if (meu(chave)) for (const k of await c.keys()) {
    const ku = new URL(k.url);
    if (ku.pathname === url.pathname && ku.search !== url.search) await c.delete(k);
  }
  await c.put(chave, r);
}
/* busca na rede e guarda uma cópia sem atrasar a resposta */
const daRede = (e, q, chave) => fetch(q).then(r => { if (r.status === 200) e.waitUntil(guardar(chave, r.clone()).catch(() => {})); return r; });

self.addEventListener('fetch', e => {
  const q = e.request;
  /* Range = áudio/vídeo pedido em pedaços: vai direto para a rede */
  if (q.method !== 'GET' || q.headers.has('range')) return;
  const url = q.url;

  /* Abrir o app: sempre a página da rede, para quem abre ver a versão publicada mais nova.
     O cache só entra sem internet. Toda navegação (inclusive a volta do login do Spotify, com ?code=)
     guarda e usa a mesma cópia, a do endereço inicial. */
  if (q.mode === 'navigate') {
    const inicio = new URL(url).pathname.replace(/index\.html$/, '') === new URL(INICIO).pathname;
    e.respondWith((inicio ? daRede(e, q, INICIO) : fetch(q)).catch(async () => (await caches.match(INICIO)) || Response.error()));
    return;
  }

  /* pdf.js e arquivos com versão no endereço: do cache, se já tiver (mais rápido, e igual à rede).
     O pdf.js e o alphaTab são pedidos em modo CORS (o cdnjs e o jsDelivr permitem) para a resposta poder ser guardada. */
  const fora = PDFJS.includes(url) || url.startsWith(ALPHATAB);
  if (fora || meu(url) && versionado(url)) {
    e.respondWith(caches.match(url).then(hit => hit || daRede(e, fora ? url : q, url)));
    return;
  }

  /* Demais arquivos do site (sem versão: ícones, manifesto, cifra de exemplo, js/css ao rodar localmente):
     rede primeiro, cache sem internet. Serviços de fora (Spotify, YouTube, Google...) não passam por aqui. */
  if (meu(url)) e.respondWith(daRede(e, q, url).catch(async () => (await caches.match(url)) || Response.error()));
});
