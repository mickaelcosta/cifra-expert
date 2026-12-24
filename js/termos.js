// Termos de uso e Política de privacidade: guarda qual versão a pessoa viu e avisa quando há uma nova (#termosAviso).
// O texto está em termos.html e privacidade.html. As regras do YouTube e do Spotify pedem o aceite antes do uso.
import { $, store } from './util.js';

/* data das páginas. Trocar (junto com a data delas) mostra o aviso de novo a todos: só em mudança importante */
export const VERSAO = '2026-12-24';
export const aceitou = () => store.get('ce_termos') === VERSAO;

let depois = () => {};
export function aceitar() {
  if (aceitou()) return;
  store.set('ce_termos', VERSAO);
  $('termosAviso').hidden = true;
  depois();
}
/* Quem chega pela primeira vez aceita nas boas-vindas; quem já usava o app vê o aviso. aoAceitar roda uma vez */
export function iniciarTermos(aoAceitar) {
  depois = aoAceitar;
  $('termosOk').onclick = aceitar;
  if (!aceitou() && !$('welcome').open) $('termosAviso').hidden = false;
}
