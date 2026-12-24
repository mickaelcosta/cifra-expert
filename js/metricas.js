// Métricas de uso sem identificar ninguém: soma 1 num total do dia no Supabase do app (função `contar` do esquema.sql).
// Vai só o nome do evento, nunca nome de cifra, de música ou da conta. O que é contado está em privacidade.html#metricas:
// evento novo entra lá, na lista da função `contar` e na DOCUMENTACAO.md.
import { store } from './util.js';
import { config } from './nuvem.js';
import { aceitou } from './termos.js';

const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

/* a pessoa desligou em privacidade.html, ou o navegador pede para não ser contado (Global Privacy Control) */
export const desligadas = () => store.get('ce_metricas') === 'off' || navigator.globalPrivacyControl === true;

/* Só conta depois que a pessoa viu os termos. No localhost, só com outro projeto em `ce_supa` (testes), para o
   desenvolvimento não entrar nos números. */
export function contar(evento, detalhe) {
  const cfg = config();
  if (!cfg || desligadas() || !aceitou() || navigator.onLine === false || local && !store.get('ce_supa')) return;
  /* de propósito sem a sessão da conta, mesmo com ela conectada: o servidor não tem como saber quem foi */
  fetch(cfg.url + '/rest/v1/rpc/contar', {
    method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { apikey: cfg.key, 'content-type': 'application/json' },
    body: JSON.stringify({ p_evento: evento, p_detalhe: detalhe })
  }).catch(() => {});
}

/* o mesmo corte de tamanho dos celulares do app.css; o iPad se apresenta como Mac, mas a tela de toque denuncia */
const aparelho = () => !matchMedia('(pointer: coarse)').matches ? 'computador' : Math.min(screen.width, screen.height) <= 520 ? 'celular' : 'tablet';

/* Um por aparelho por dia. Quem sabe disso é o próprio aparelho (ce_dia = data da última contagem), e não um código
   mandado ao servidor. */
export function contarAbertura() {
  const hoje = new Date().toLocaleDateString('sv'); /* sv = AAAA-MM-DD no fuso do aparelho */
  if (store.get('ce_dia') === hoje || desligadas() || !aceitou()) return;
  store.set('ce_dia', hoje);
  contar('app', aparelho());
}
