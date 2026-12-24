// Botão de privacidade.html que liga e desliga a contagem de uso neste navegador (ce_metricas).
import { $, store } from './util.js';

function ui() {
  const off = store.get('ce_metricas') === 'off', gpc = navigator.globalPrivacyControl === true;
  $('metEstado').textContent = gpc ? 'Seu navegador pede para não ser contado, e o app respeita: a contagem está desligada.'
    : off ? 'A contagem está desligada neste navegador.' : 'A contagem está ligada neste navegador.';
  $('metBtn').hidden = gpc;
  $('metBtn').textContent = off ? 'Ligar a contagem' : 'Desligar a contagem';
}
$('metBtn').onclick = () => { store.set('ce_metricas', store.get('ce_metricas') === 'off' ? null : 'off'); ui(); };
ui();
