// App instalável (PWA): registra o service worker (sw.js), que guarda os arquivos do app no aparelho,
// e mostra no celular e no tablet o convite para instalar o app (#instalar).
// Fica fora do app.js de propósito: se algo no app quebrar, a instalação e a atualização continuam funcionando.
import { $, store } from './util.js';

if ('serviceWorker' in navigator) addEventListener('load', async () => {
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    /* na primeira visita os arquivos vieram antes do service worker existir: manda a lista para ele guardar */
    const urls = performance.getEntriesByType('resource').map(r => r.name).filter(u => u.startsWith(location.origin));
    (reg.active || navigator.serviceWorker.controller)?.postMessage({ tipo: 'guardar', urls });
  } catch (e) { console.warn('Cifra Expert: não foi possível ativar o modo app', e); }
});

/* ---------- Convite para instalar ----------
   Só em tela de toque (celular e tablet), fora do app já instalado, e não por cima das boas-vindas.
   "Agora não" guarda a data em ce_instalar e o convite volta depois de VOLTA dias; instalar guarda 'ok'. */
const VOLTA = 30 * 864e5;
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/* o iPad se apresenta como Mac; o toque denuncia */
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const COMPARTILHAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l4.5 4.5-1.4 1.4L13 5.8V15h-2V5.8L8.9 7.9 7.5 6.5zM5 10h3v2H6v8h12v-8h-2v-2h3a1 1 0 011 1v10a1 1 0 01-1 1H5a1 1 0 01-1-1V11a1 1 0 011-1z"/></svg>';
let pedido = null; /* evento do Chrome/Android que abre a janela de instalação de verdade */

function podeMostrar() {
  const v = store.get('ce_instalar');
  if (v === 'ok' || instalado() || !matchMedia('(pointer: coarse)').matches) return false;
  return !v || Date.now() - +v > VOLTA;
}
function mostrar() {
  if (!podeMostrar()) return;
  if ($('welcome')?.open) { $('welcome').addEventListener('close', () => setTimeout(mostrar, 1500), { once: true }); return; }
  /* um aviso de cada vez, no mesmo canto da tela: primeiro o dos termos */
  if ($('termosAviso')?.hidden === false) { $('termosOk').addEventListener('click', () => setTimeout(mostrar, 1500), { once: true }); return; }
  $('instPasso').innerHTML = ios
    ? `Toque em <b>Compartilhar</b> ${COMPARTILHAR} e depois em <b>Adicionar à Tela de Início</b>.`
    : pedido ? 'Toque em <b>Instalar</b>.'
      : 'No menu <b>⋮</b> do navegador, toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).';
  $('instSim').hidden = !pedido;
  $('instalar').hidden = false;
}
const fechar = v => { store.set('ce_instalar', v); $('instalar').hidden = true; };

addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); /* o convite do app substitui a faixa do navegador */
  pedido = e;
  if (!$('instalar').hidden) mostrar();
});
addEventListener('appinstalled', () => fechar('ok'));
$('instNao').onclick = () => fechar(String(Date.now()));
$('instSim').onclick = async () => {
  if (!pedido) return;
  pedido.prompt();
  const { outcome } = await pedido.userChoice;
  pedido = null;
  fechar(outcome === 'accepted' ? 'ok' : String(Date.now()));
};
/* espera um pouco: o primeiro instante é da cifra e das boas-vindas */
addEventListener('load', () => setTimeout(mostrar, 2500));
