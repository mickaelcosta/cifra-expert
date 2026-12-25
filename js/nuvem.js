// Conta e nuvem (Supabase): quem entra tem a memória das cifras, as preferências e as cifras enviadas
// (avulsas e pastas) guardadas na conta, e vê tudo igual em outro aparelho. Sem entrar, o app funciona como sempre, só neste navegador.
// Fala direto com a API do Supabase (Auth, banco pelo PostgREST e Storage) com fetch, sem biblioteca: o app não tem build.
// O banco e as regras de acesso estão em supabase/esquema.sql.
import { $, store, esc, observarStore } from './util.js';
import { lerAnotacoes, escreverAnotacoes, juntar } from './tracos.js';

/* Projeto Supabase do app. A chave "publishable"/anon é pública (feita para ficar no navegador): quem protege os
   dados são as regras de acesso por usuário do esquema.sql. `ce_supa` ({ url, key }) troca por outro projeto (testes). */
const APP_SUPA_URL = 'https://fwksnukhdmrjttdvqrzl.supabase.co';
const APP_SUPA_KEY = 'sb_publishable_aaaCLGnSpEGy0gHCUv3d-Q_fyY7GJzf';
export function config(st = store) {
  try { const c = JSON.parse(st.get('ce_supa') || 'null'); if (c?.url && c?.key) return { url: c.url.replace(/\/$/, ''), key: c.key }; } catch {}
  return APP_SUPA_URL && APP_SUPA_KEY ? { url: APP_SUPA_URL, key: APP_SUPA_KEY } : null;
}

/* ---------- O que vai para a nuvem ----------
   Memória por cifra (todas as chaves por cifra, menos a leitura OCR, que é só um atalho e pode ser grande) e as
   preferências que valem em qualquer aparelho. Tamanho de painel, volume e tokens dos serviços são de cada aparelho. */
const ANOT = 'ce_anot:';
const POR_CIFRA = ['ce_cifra:', 'ce_marks:', 'ce_score:', 'ce_lscore:', 'ce_bpm:', 'ce_sig:', 'ce_texto:', 'ce_tom:', ANOT, 'ce_pasta:'];
const PREFS = ['ce_ocultas', 'ce_afin', 'ce_acordes', 'ce_premium', 'ce_zoom2', 'ce_rate', 'ce_scroll', 'ce_entrada'];
export const vaiParaNuvem = k => PREFS.includes(k) || POR_CIFRA.some(p => k.startsWith(p) && k.length > p.length);
/* cifras enviadas ficam na tabela como `up:<nome>` (avulsa) ou `up:<Pasta/Sub/nome>` (veio numa pasta) → { h: nome do arquivo no Storage, at, tam } */
const UP = 'up:';
/* limite de arquivo do plano grátis do Supabase */
const MAX_ARQ = 50 * 1024 * 1024;

/* fila: chaves mudadas aqui e ainda não guardadas na nuvem. Fica no localStorage para não se perder ao fechar */
export const fila = {
  ler: (st = store) => { try { const a = JSON.parse(st.get('ce_nuvem_fila') || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } },
  por: (k, st = store) => { const a = fila.ler(st), n = [k].flat().filter(x => !a.includes(x)); if (n.length) st.set('ce_nuvem_fila', JSON.stringify(a.concat(n))); },
  tirar: (ks, st = store) => { const a = fila.ler(st).filter(k => !ks.includes(k)); st.set('ce_nuvem_fila', a.length ? JSON.stringify(a) : null); }
};

/* Junta o que veio da nuvem com o que está no aparelho. A nuvem vence, menos nas chaves que mudaram aqui e
   ainda estão na fila (essas vão subir e vencer lá). As anotações mudadas aqui e lá são juntadas: um desenho feito no
   tablet não pode sumir porque o computador mandou o dele depois. Devolve só o que precisa ser escrito no aparelho. */
export function aplicarLinhas(linhas, pendentes, ler) {
  const out = [];
  for (const { chave, valor } of linhas) {
    if (chave.startsWith(ANOT) && pendentes.includes(chave)) {
      const meu = ler(chave);
      if (meu == null || valor == null) continue; /* "Esquecer" de um lado: vale o que mudou aqui */
      const j = escreverAnotacoes(juntar(lerAnotacoes(meu), lerAnotacoes(valor)));
      if (j !== meu) out.push([chave, j]);
      continue;
    }
    if (chave.startsWith(UP) || !vaiParaNuvem(chave) || pendentes.includes(chave)) continue;
    if (ler(chave) !== valor) out.push([chave, valor]);
  }
  return out;
}

/* ---------- Sessão ----------
   ce_conta = { a: access token, r: refresh token, x: expira em (ms), email, id }. ce_nuvem_uid diz de qual conta são o
   cursor (ce_nuvem_at), o mapa dos arquivos na nuvem (ce_nuvem_up) e a fila: outra conta neste aparelho começa do zero. */
let cfg = null, deps = null, ocupado = null, tPush = 0, aplicando = false, estado = '', prog = null, renovando = null;
const conta = () => { try { return JSON.parse(store.get('ce_conta') || 'null'); } catch { return null; } };
export const logado = () => !!conta()?.r;

async function token() {
  const c = conta();
  if (!c?.r) return null;
  if (c.x > Date.now() + 60e3) return c.a;
  /* vários arquivos sobem ao mesmo tempo: uma renovação só, porque o refresh token vale uma vez */
  return renovando ||= renovar(c).finally(() => { renovando = null; });
}
async function renovar(c) {
  const r = await fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: cfg.key, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: c.r }) });
  /* refresh recusado (sessão apagada ou expirada no Supabase): sai da conta, mas sem apagar nada do aparelho */
  if (r.status === 400 || r.status === 401) { sair(true); deps.flash('Sua sessão na nuvem terminou. Entre de novo para continuar guardando.'); return null; }
  if (!r.ok) throw new Error('auth ' + r.status);
  const j = await r.json();
  guardarSessao(j);
  return j.access_token;
}
function guardarSessao(j) {
  const u = j.user || conta() || {};
  store.set('ce_conta', JSON.stringify({ a: j.access_token, r: j.refresh_token, x: Date.now() + (+j.expires_in || 3600) * 1000, email: u.email || '', id: u.id || conta()?.id }));
}
async function req(caminho, op = {}) {
  const a = await token();
  if (!a) throw new Error('sem sessão');
  const r = await fetch(cfg.url + caminho, { ...op, headers: { apikey: cfg.key, authorization: 'Bearer ' + a, ...op.headers } });
  if (!r.ok) throw Object.assign(new Error(caminho.split('?')[0].replace(/(\/cifras)\/.*/, '$1') + ' ' + r.status), { status: r.status });
  return r;
}
/* Quatro de cada vez: uma pasta tem centenas de cifras. Arquivo recusado (erro 4xx) não segura os outros; sem
   internet, servidor fora ou limite de pedidos (429) param tudo. O primeiro erro é devolvido no fim. */
async function emParalelo(lista, fn, rotulo) {
  let i = 0, parar = false, erro = null;
  prog = { rotulo, feitos: 0, total: lista.length };
  await Promise.all(Array.from({ length: Math.min(4, lista.length) }, async () => {
    while (i < lista.length && !parar) {
      const x = lista[i++];
      try { await fn(x); } catch (e) { erro ||= e; if (!(e.status >= 400 && e.status < 500) || e.status === 429) parar = true; }
      prog.feitos++; ui();
    }
  }));
  prog = null;
  return erro;
}

/* Volta do login (Google ou link do e-mail): o Supabase devolve a sessão no fim do endereço (#access_token=…).
   Vem antes de tudo e limpa o endereço, para o token não ficar no histórico. */
/* ce_entrando = { at, email }: o login foi pedido neste navegador, há menos de 1 h (validade do link do e-mail).
   Sem isso, um link com a sessão de OUTRA pessoa no # faria o app entrar na conta dela e mandar para lá as cifras
   deste aparelho. Link aberto em outro navegador (ou de outro e-mail) também cai aqui: o app mostra a conta e pergunta. */
const PEDIDO_VALE = 3600e3;
const pediuEntrar = email => store.set('ce_entrando', JSON.stringify({ at: Date.now(), email: email || '' }));
export function loginEsperado(pedido, email, agora = Date.now()) {
  let p; try { p = JSON.parse(pedido || 'null'); } catch { return false; }
  return !!p && agora - p.at >= 0 && agora - p.at < PEDIDO_VALE && (!p.email || p.email.toLowerCase() === String(email || '').toLowerCase());
}
function confirmarConta(email) {
  const d = $('contaPede');
  $('contaPedeEmail').textContent = email;
  d.returnValue = ''; d.showModal();
  return new Promise(ok => { d.onclose = () => ok(d.returnValue === 'ok'); });
}
async function voltaDoLogin() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('access_token') && !h.get('error_description')) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (h.get('error_description')) { deps.flash('Não deu para entrar: ' + h.get('error_description')); return false; }
  const j = { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: h.get('expires_in') };
  const r = await fetch(cfg.url + '/auth/v1/user', { headers: { apikey: cfg.key, authorization: 'Bearer ' + j.access_token } }).catch(() => null);
  if (!r?.ok) { deps.flash('Não deu para entrar: o login não foi confirmado.'); return false; }
  const user = await r.json(), pedido = store.get('ce_entrando');
  store.set('ce_entrando', null);
  if (!loginEsperado(pedido, user.email) && !await confirmarConta(user.email || 'conta sem e-mail')) { deps.flash('Você não entrou na conta. Nada foi enviado.'); return false; }
  guardarSessao({ ...j, user });
  deps.flash('Conta conectada: ' + conta().email + '. Guardando suas cifras na nuvem…');
  return true;
}

const ENDERECO = () => location.origin + location.pathname;
async function entrarGoogle() {
  /* o login troca de página: a árvore de cifras é guardada antes, como no login do Spotify */
  await deps.antesDeSair();
  pediuEntrar();
  location.href = cfg.url + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(ENDERECO());
}
async function entrarEmail(email) {
  const r = await fetch(cfg.url + '/auth/v1/otp?redirect_to=' + encodeURIComponent(ENDERECO()), {
    method: 'POST', headers: { apikey: cfg.key, 'content-type': 'application/json' }, body: JSON.stringify({ email, create_user: true })
  }).catch(() => null);
  if (r?.ok) { pediuEntrar(email); return ''; }
  if (r?.status === 429) return 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.';
  return 'Não deu para mandar o e-mail' + (r ? ' (erro ' + r.status + ').' : ': sem internet?');
}
/* sair não apaga nada do aparelho: as cifras e a memória continuam aqui, só param de ir para a nuvem */
function sair(semAviso) {
  const c = conta();
  if (c?.a && !semAviso) fetch(cfg.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: cfg.key, authorization: 'Bearer ' + c.a } }).catch(() => {});
  /* na próxima entrada a conta é juntada de novo com o aparelho (o que mudar aqui fora da conta também sobe) */
  for (const k of ['ce_conta', 'ce_nuvem_uid', 'ce_nuvem_at', 'ce_nuvem_up', 'ce_nuvem_fila', 'ce_nuvem_quando']) store.set(k, null);
  estado = '';
  ui();
}

/* ---------- Apagar a conta ----------
   A função apagar_conta (esquema.sql) recusa enquanto houver arquivo no Storage. Ela é chamada antes de apagar qualquer
   coisa: se não existir ou o servidor falhar, a conta fica inteira. Devolve '' ou o motivo da falha. */
const apagarNoServidor = () => req('/rest/v1/rpc/apagar_conta', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  .then(() => true, e => { if (e.status === 400) return false; throw e; }); /* 400 = ainda há arquivos */
async function apagarArquivos(uid) {
  const json = b => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  for (let antes = ''; ;) {
    const lista = await (await req('/storage/v1/object/list/cifras', { method: 'POST', ...json({ prefix: uid, limit: 1000, offset: 0 }) })).json();
    if (!lista.length) return;
    /* o servidor disse que apagou, mas o arquivo continua lá: para, em vez de repetir para sempre */
    if (lista[0].name === antes) throw new Error('arquivos não apagados');
    antes = lista[0].name;
    await req('/storage/v1/object/cifras', { method: 'DELETE', ...json({ prefixes: lista.map(a => uid + '/' + a.name) }) });
  }
}
async function apagarConta() {
  if (!navigator.onLine) return 'Sem internet. Conecte e tente de novo.';
  /* espera a sincronização terminar e ocupa o lugar dela, para nenhum arquivo subir no meio */
  while (ocupado) await ocupado;
  let fim; ocupado = new Promise(ok => { fim = ok; });
  clearTimeout(tPush);
  try {
    if (!await apagarNoServidor()) {
      await apagarArquivos(conta().id);
      if (!await apagarNoServidor()) throw new Error('apagar_conta 400');
    }
    sair(true);
    return '';
  } catch (e) {
    console.warn('Cifra Expert: apagar conta', e);
    if (!logado()) return 'Sua sessão terminou. Entre de novo para apagar a conta.';
    deps.avisarErro?.('nuvem-apagar-conta', e);
    return 'Não deu para apagar a conta agora. Tente de novo em alguns minutos.';
  } finally { ocupado = null; fim(); ui(); }
}

/* ---------- Sincronizar ----------
   1. puxa da tabela o que mudou desde o cursor (tudo, na primeira vez desta conta neste aparelho);
   2. na primeira vez, põe na fila o que só existe aqui (migração do que já estava guardado no navegador);
   3. baixa/apaga as cifras enviadas que mudaram em outro aparelho e sobe as daqui que a nuvem não tem. Só então o
      cursor avança: se parar no meio (app fechado, sem internet), o que faltou é puxado de novo na próxima vez;
   4. sobe a fila. */
export function sincronizar() {
  if (!cfg || !logado() || !navigator.onLine) { ui(); return Promise.resolve(); }
  return ocupado ||= (async () => {
    estado = 'indo'; ui();
    try {
      const c = conta(), primeira = store.get('ce_nuvem_uid') !== c.id;
      if (primeira) { for (const k of ['ce_nuvem_at', 'ce_nuvem_up']) store.set(k, null);
        /* na primeira vez a nuvem vence, mas as anotações deste aparelho entram na fila antes, para serem juntadas */
        fila.por(Object.keys(localStorage).filter(k => k.startsWith(ANOT)));
      }
      const { linhas, ate } = await puxar();
      const escrever = aplicarLinhas(linhas, fila.ler(), k => store.get(k));
      aplicando = true;
      try { for (const [k, v] of escrever) store.set(k, v); } finally { aplicando = false; }
      if (primeira) {
        const naNuvem = new Set(linhas.map(l => l.chave));
        /* a lista é tirada antes: a fila também mora no localStorage, e escrever nele no meio da contagem muda a ordem das chaves */
        fila.por(Object.keys(localStorage).filter(k => vaiParaNuvem(k) && !naNuvem.has(k)));
        /* só depois da migração: se ela parar antes, começa de novo na próxima vez */
        store.set('ce_nuvem_uid', c.id);
      }
      const e1 = await arquivos(linhas.filter(l => l.chave.startsWith(UP)));
      if (ate) store.set('ce_nuvem_at', ate);
      const erro = await subir() || e1;
      if (erro) throw erro;
      estado = 'ok'; store.set('ce_nuvem_quando', String(Date.now()));
      if (primeira) deps.flash('Pronto: suas cifras e o que o app lembra delas estão guardados na nuvem.');
    } catch (e) {
      console.warn('Cifra Expert: nuvem', e);
      /* a sessão terminou (ou a pessoa saiu) no meio: quem saiu já foi avisado, e não há o que tentar de novo */
      if (!logado()) { estado = ''; return; }
      estado = navigator.onLine ? 'erro' : '';
      /* a mensagem só tem o caminho da API e o status (ex.: "/rest/v1/dados 500"), nada de nome de cifra */
      if (navigator.onLine) deps.avisarErro?.('nuvem-sincronizar', e);
    } finally { ocupado = null; prog = null; ui(); }
  })();
}
async function puxar() {
  /* alguns segundos de folga no cursor: uma gravação que demorou a terminar no servidor não fica de fora */
  const desde = store.get('ce_nuvem_at'), out = [];
  const filtro = desde ? '&atualizado=gt.' + encodeURIComponent(new Date(Date.parse(desde) - 10e3).toISOString()) : '';
  for (let o = 0; ; o += 1000) {
    const r = await req('/rest/v1/dados?select=chave,valor,atualizado&order=atualizado.asc&limit=1000&offset=' + o + filtro);
    const pg = await r.json();
    out.push(...pg);
    if (pg.length < 1000) break;
  }
  return { linhas: out, ate: out.at(-1)?.atualizado };
}
const mapaUp = () => { try { return JSON.parse(store.get('ce_nuvem_up') || '{}') || {}; } catch { return {}; } };
const setMapaUp = m => store.set('ce_nuvem_up', JSON.stringify(m));
/* nome no Storage: um resumo do nome da cifra, porque o Storage recusa acentos e alguns símbolos no caminho */
async function hashNome(nome) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nome));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
}
async function arquivos(linhas) {
  const mapa = mapaUp(), pend = fila.ler(), uid = conta().id;
  const locais = new Map((await deps.upAll()).map(r => [r.name, r]));
  const baixar = [];
  for (const { chave, valor } of linhas) {
    const nome = chave.slice(UP.length);
    if (pend.includes(chave)) continue;
    if (valor == null) {
      delete mapa[nome];
      if (locais.has(nome)) { await deps.upDel(nome); locais.delete(nome); deps.aoSumir(nome); }
      continue;
    }
    let v; try { v = JSON.parse(valor); } catch { continue; }
    mapa[nome] = v.at;
    const l = locais.get(nome);
    if (l && l.at >= v.at) continue;
    baixar.push({ nome, v });
  }
  const erro = await emParalelo(baixar, async ({ nome, v }) => {
    const r = await req('/storage/v1/object/authenticated/cifras/' + uid + '/' + v.h).catch(e => {
      /* a linha existe, mas o arquivo não (o Storage responde 400 ou 404): pula, senão o app tentaria para sempre */
      if (e.status === 400 || e.status === 404) return null;
      throw e;
    });
    if (!r) return;
    const arq = nome.split('/').pop(), f = new File([await r.blob()], arq, { type: deps.tipoDe(arq) });
    /* excluída aqui enquanto baixava: não volta */
    if (fila.ler().includes(UP + nome)) return;
    if (!await deps.upSave(f, v.at, nome) && !semEspaco) { semEspaco = true; deps.flash('Este aparelho está sem espaço para guardar todas as cifras da sua conta.'); }
    locais.set(nome, { name: nome, blob: f, at: v.at });
    deps.aoChegar(f, nome);
  }, 'Baixando');
  if (erro) throw erro;
  setMapaUp(mapa);
  /* sobem as daqui que a nuvem não tem (ou tem mais velhas) */
  return emParalelo([...locais].filter(([nome, l]) => !(mapa[nome] >= l.at) && !pend.includes(UP + nome)), ([nome, l]) => enviar(nome, l.blob, l.at), 'Guardando');
}
let semEspaco = false;
const grandes = new Set(); /* já avisadas: a sincronização passa por elas de novo a cada minuto */
async function enviar(nome, blob, at) {
  if (blob.size > MAX_ARQ) { if (!grandes.has(nome)) deps.flash('“' + nome + '” passa de 50 MB e não foi para a nuvem.'); grandes.add(nome); return; }
  const h = await hashNome(nome), uid = conta().id;
  await req('/storage/v1/object/cifras/' + uid + '/' + h, { method: 'POST', headers: { 'x-upsert': 'true', 'content-type': blob.type || 'application/octet-stream' }, body: blob });
  await linhas([{ chave: UP + nome, valor: JSON.stringify({ h, at, tam: blob.size }) }]);
  const m = mapaUp(); m[nome] = at; setMapaUp(m);
}
const linhas = ls => req('/rest/v1/dados', {
  method: 'POST', headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
  body: JSON.stringify(ls.map(l => ({ user_id: conta().id, ...l })))
});
async function subir() {
  const ks = fila.ler(), uid = conta().id;
  const ch = ks.filter(k => !k.startsWith(UP)).map(k => ({ chave: k, valor: store.get(k) }));
  for (let i = 0; i < ch.length; i += 500) {
    const parte = ch.slice(i, i + 500);
    await linhas(parte);
    fila.tirar(parte.filter(l => store.get(l.chave) === l.valor).map(l => l.chave));
  }
  /* cada arquivo sai da fila assim que sobe: uma pasta grande interrompida continua de onde parou */
  return emParalelo(ks.filter(k => k.startsWith(UP)), async k => {
    const nome = k.slice(UP.length), l = await deps.upGet(nome);
    if (l) await enviar(nome, l.blob, l.at);
    else {
      /* arquivo apagado aqui: some do Storage e fica a linha `up:<nome>` vazia, que apaga nos outros aparelhos */
      await req('/storage/v1/object/cifras/' + uid + '/' + await hashNome(nome), { method: 'DELETE' }).catch(() => {});
      await linhas([{ chave: k, valor: null }]);
      const m = mapaUp(); delete m[nome]; setMapaUp(m);
    }
    /* mudou ou foi excluída enquanto subia: continua na fila para a próxima vez */
    if ((await deps.upGet(nome))?.at === l?.at) fila.tirar([k]);
  }, 'Guardando');
}
/* mudanças seguidas (ex.: arrastar o zoom) sobem juntas, 2 s depois da última */
function logo() { clearTimeout(tPush); tPush = setTimeout(sincronizar, 2000); }

/* chamado pelo app.js quando cifras enviadas entram, mudam ou são apagadas (chaves do store `up`) */
export function arquivosMudaram(nomes) { if (cfg && logado() && nomes.length) { fila.por(nomes.map(n => UP + n)); logo(); } }

/* ---------- Tela ---------- */
const NUVEM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 19a4.5 4.5 0 01-.9-8.9 6 6 0 0111.6-1.6A5 5 0 0117.5 19z"/></svg>';
function quando() {
  const t = +store.get('ce_nuvem_quando');
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60e3);
  return m < 1 ? 'agora há pouco' : m < 60 ? 'há ' + m + ' min' : 'às ' + new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function ui() {
  const b = $('contaBtn');
  if (!b) return;
  b.hidden = !cfg;
  const c = conta();
  b.classList.toggle('on', !!c);
  b.classList.toggle('erro', estado === 'erro');
  b.innerHTML = NUVEM + '<span>' + (c ? 'Nuvem' : 'Entrar') + '</span>';
  b.dataset.nome = c ? 'Conta e nuvem' : 'Entrar na conta';
  b.title = c ? 'Conta: ' + c.email + (estado === 'indo' ? ' · guardando…' : estado === 'erro' ? ' · não deu para guardar, tenta de novo sozinho' : '') : 'Entrar para guardar suas cifras na nuvem';
  $('contaFora').hidden = !!c; $('contaDentro').hidden = !c;
  if (c) {
    $('contaEmail').textContent = c.email;
    $('contaEstado').textContent = !navigator.onLine ? 'Sem internet: o que mudar aqui vai para a nuvem quando a conexão voltar.'
      : estado === 'indo' ? (prog?.total > 1 ? prog.rotulo + ' cifras: ' + prog.feitos + ' de ' + prog.total + '…' : 'Guardando…')
      : estado === 'erro' ? 'Não deu para falar com a nuvem agora. O app tenta de novo sozinho.'
      : 'Tudo guardado na nuvem' + (quando() ? ', ' + quando() : '') + '.';
  }
}
function abrir() {
  $('contaMsg').textContent = ''; $('contaMsg').classList.remove('err');
  ui(); $('conta').showModal();
}

export function iniciarNuvem(d) {
  deps = d; cfg = config();
  ui();
  if (!cfg) return;
  $('contaBtn').onclick = abrir;
  $('contaGoogle').onclick = e => { e.preventDefault(); entrarGoogle(); };
  $('contaForm').onsubmit = async e => {
    if (e.submitter?.value !== 'email') return;
    e.preventDefault();
    const email = $('contaEmailIn').value.trim(), msg = $('contaMsg');
    if (!/^\S+@\S+\.\S+$/.test(email)) { msg.textContent = 'Digite um e-mail válido.'; msg.classList.add('err'); return; }
    msg.classList.remove('err'); msg.textContent = 'Enviando…';
    const erro = await entrarEmail(email);
    msg.classList.toggle('err', !!erro);
    msg.innerHTML = erro ? esc(erro) : 'Pronto! Abra o e-mail enviado para <b>' + esc(email) + '</b> <b>neste aparelho</b> e toque no link para entrar.';
  };
  $('contaSync').onclick = e => { e.preventDefault(); sincronizar(); };
  $('contaSair').onclick = e => { e.preventDefault(); sair(); $('conta').close(); deps.flash('Você saiu da conta. Suas cifras continuam neste aparelho.'); };
  $('contaApagar').onclick = () => {
    const d = $('contaApagaPede'), msg = $('contaMsg');
    $('contaApagaEmail').textContent = conta()?.email || '';
    d.returnValue = '';
    d.onclose = async () => {
      if (d.returnValue !== 'ok') return;
      msg.classList.remove('err'); msg.textContent = 'Apagando a conta…';
      $('contaApagar').disabled = $('contaSair').disabled = true;
      const erro = await apagarConta();
      $('contaApagar').disabled = $('contaSair').disabled = false;
      msg.classList.toggle('err', !!erro); msg.textContent = erro;
      if (!erro) { $('conta').close(); deps.flash('Conta apagada. Suas cifras continuam neste aparelho.'); }
    };
    d.showModal();
  };
  observarStore((k, v) => { if (!aplicando && logado() && vaiParaNuvem(k)) { fila.por(k); logo(); } });
  addEventListener('online', sincronizar);
  addEventListener('offline', ui);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
  /* outros aparelhos: confere a cada minuto com o app aberto */
  setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 60e3);
  voltaDoLogin().then(() => { ui(); sincronizar(); });
}
