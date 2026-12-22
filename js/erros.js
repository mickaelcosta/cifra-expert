// Monitoramento de erros (Sentry): manda para o Sentry os erros de JavaScript e as falhas dos players e do Drive,
// com a versão publicada, para saber quando algo quebra na mão de quem usa o app.
// Carregado pelo index.html antes do app.js (e importado por ele): se o app.js quebrar ao carregar, o erro ainda é enviado.
import { store } from './util.js';

/* DSN do projeto no Sentry. Não é segredo (fica no site, como a chave do YouTube); vazio = monitoramento desligado.
   ce_sentry_dsn (localStorage) troca pelo de outro projeto: serve para testar no localhost. */
const APP_SENTRY_DSN = 'https://5abec64fdd73e64d5f2c497fba1d319f@o4512617483141120.ingest.us.sentry.io/4512617537404928';
/* só erros, sem gravação de tela nem medição de desempenho; o hash garante que o arquivo do CDN é o esperado */
const SDK = 'https://browser.sentry-cdn.com/11.27.0/bundle.min.js';
const SDK_HASH = 'sha384-XiZTam6We4YwWupp2e8dAT8iBJ20X7T61cRNZt+B+IWl+uNI8pWrSLb8oq/1ww+T';
/* um erro dentro do laço de rolagem se repete a cada quadro: no máximo LIMITE envios por página aberta,
   para não gastar a cota grátis do Sentry (5 mil erros por mês) com um erro só */
const LIMITE = 20;

const dsn = store.get('ce_sentry_dsn') || APP_SENTRY_DSN;
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
/* no localhost (desenvolvimento e testes) só com um DSN próprio, para erros de teste não irem para o projeto do app */
const ligado = !!dsn && (!local || !!store.get('ce_sentry_dsn'));
/* a publicação acrescenta ?v=<commit> ao endereço deste arquivo (ver o workflow): é a versão do app */
const versao = new URL(import.meta.url).searchParams.get('v') || 'local';

let sentry = null, enviados = 0;
/* erros que acontecem antes do Sentry carregar (ele vem do CDN) esperam aqui e são enviados quando ele chegar */
const fila = [];
const guardar = e => { if (!sentry && fila.length < LIMITE) fila.push([e.error || new Error(e.message || 'Erro de script')]); };
const guardarPromessa = e => { if (!sentry && fila.length < LIMITE) fila.push([e.reason]); };

/* tira dos endereços o que não deve sair do aparelho: o código do login do Spotify (?code=), a chave da API e
   qualquer token (o login do Google pela nuvem também devolve provider_token e provider_refresh_token) */
const limpar = s => typeof s === 'string' ? s.replace(/([?&#](?:code|key|\w*token)=)[^&#\s]+/gi, '$1…') : s;

if (ligado) {
  addEventListener('error', guardar);
  addEventListener('unhandledrejection', guardarPromessa);
  const s = document.createElement('script');
  s.src = SDK; s.integrity = SDK_HASH; s.crossOrigin = 'anonymous';
  s.onload = iniciar;
  s.onerror = () => { removeEventListener('error', guardar); removeEventListener('unhandledrejection', guardarPromessa); fila.length = 0; };
  document.head.append(s);
}

function iniciar() {
  const S = window.Sentry;
  if (!S?.init) return;
  S.init({
    dsn,
    release: 'cifra-expert@' + versao,
    environment: local ? 'local' : 'producao',
    sendDefaultPii: false,
    /* ruído conhecido: erros de outros sites sem detalhe ("Script error."), extensões do navegador e o aviso do ResizeObserver */
    ignoreErrors: [/^Script error\.?$/, /ResizeObserver loop/],
    denyUrls: [/^(chrome|moz|safari(-web)?)-extension:\/\//],
    beforeSend(ev) {
      if (++enviados > LIMITE) return null;
      if (ev.request?.url) ev.request.url = limpar(ev.request.url);
      return ev;
    },
    beforeBreadcrumb(b) {
      if (b.data?.url) b.data.url = limpar(b.data.url);
      if (b.data?.to) b.data.to = limpar(b.data.to);
      if (b.data?.from) b.data.from = limpar(b.data.from);
      return b;
    }
  });
  S.setTag('instalado', matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ? 'sim' : 'nao');
  sentry = S;
  removeEventListener('error', guardar);
  removeEventListener('unhandledrejection', guardarPromessa);
  for (const [err, onde, extra] of fila.splice(0)) enviar(err, onde, extra);
}

function enviar(err, onde, extra) {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : (err?.message || JSON.stringify(err)));
  sentry.withScope(sc => {
    if (onde) sc.setTag('onde', onde);
    if (extra) sc.setContext('detalhe', extra);
    sentry.captureException(e);
  });
}

/* Falha tratada pelo app (a pessoa já viu uma mensagem na tela), mas que queremos saber que aconteceu:
   player que não toca, Drive que não lista, PDF ou tab que não abre…
   onde: etiqueta curta da área (ex.: 'drive-listar'); extra: dados sem nada pessoal (nada de nome de arquivo, link ou token).
   Sem internet não envia: a falha é da conexão, não do app. */
export function avisarErro(onde, err, extra) {
  if (!ligado || navigator.onLine === false) return;
  if (sentry) enviar(err, onde, extra);
  else if (fila.length < LIMITE) fila.push([err, onde, extra]);
}
