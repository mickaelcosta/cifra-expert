// Campo harmônico: o diálogo #campo (botão #chBtn no cabeçalho). Mostra os acordes do tom da cifra aberta, quais deles ela
// usa e o grau de cada acorde dela. As contas estão em js/campo.js (funções puras); a cifra em graus, em js/cifra-texto.js.
import { $, esc } from './util.js';
import { S } from './app.js';
import { analisar } from './campo.js';
import { arrumarAcorde } from './acordes.js';
import { cifraNoTom, escolherTom, verEmGraus } from './cifra-texto.js';
import { abrirDicionario } from './dicionario.js';

const MAIORES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], MENORES = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
let tipo = 'tetrade', livre = 'C'; /* `livre` = o tom escolhido sem cifra aberta: só para consultar, não fica guardado */

const opcoes = v => v.map(t => `<option>${esc(t)}</option>`).join('');
const vezes = n => n === 1 ? '1 vez' : n + ' vezes';
/* se não couber numa linha (celular estreito, outra letra), quebra antes do parêntese: bIII7M / (#5) */
const quebravel = t => esc(t).replace(/\(/g, '<wbr>(');
const cartao = (x, classe, nota) => `<button type="button" class="${classe}" data-ir="${esc(x.nome)}" title="Ver como se toca ${esc(x.nome)}"><i>${quebravel(x.grau)}</i><b>${quebravel(x.nome)}</b><small>${esc(nota)}</small></button>`;

function pintar() {
  const c = cifraNoTom(), tom = c ? c.tom || livre : livre, tem = !!c?.acordes.length;
  const { campo, lista } = analisar((c?.acordes || []).map(a => arrumarAcorde(a) || a), tom);
  /* um tom escrito de outro jeito na cifra (C#, D#m) também aparece na lista */
  $('chTom').innerHTML = ([...MAIORES, ...MENORES].includes(tom) ? '' : opcoes([tom])) + `<optgroup label="Maiores">${opcoes(MAIORES)}</optgroup><optgroup label="Menores">${opcoes(MENORES)}</optgroup>`;
  $('chTom').value = tom;
  for (const b of $('chTipo').children) b.setAttribute('aria-pressed', b.dataset.t === tipo);
  $('chDe').innerHTML = !c ? 'Com uma cifra aberta, aparece aqui o tom dela.' : c.escolhido ? 'Tom escolhido por você. <button type="button" data-auto>Voltar ao automático</button>' : c.lendo ? 'Lendo os acordes da cifra…'
    : !tem ? 'Não encontrei acordes escritos nesta cifra.' : c.calculado ? 'Tom calculado pelos acordes. Se não for esse, escolha o certo.' : 'Tom escrito na cifra ou na pasta dela.';
  $('chRes').innerHTML = campo.map(l => (l.titulo ? `<h3>${l.titulo}</h3>` : '') + '<div class="chCampo">' + l.acordes.map(x => cartao(x[tipo], x.vezes ? 'usa' : '', x.vezes ? vezes(x.vezes) : '')).join('') + '</div>').join('')
    + (tem ? `<p class="muted">Em destaque, os que esta cifra usa, com ou sem sétima.</p>
      <div class="chTit"><h3>Acordes desta cifra <small>${lista.length}</small></h3><button type="button" class="chVer" data-graus>Ver a cifra em graus</button></div>
      <div class="chCampo chLista">` + lista.map(x => cartao(x, x.fora ? 'fora' : 'usa', x.prepara ? 'prepara ' + x.prepara : x.fora ? 'fora do campo' : '')).join('') + '</div>' : '')
    + (lista.some(x => x.grau.includes('ª')) ? '<p class="muted">/3ª quer dizer terça no baixo; /5ª, quinta no baixo; /7ª, sétima no baixo.</p>' : '');
}
/* a leitura do PDF terminou com o diálogo aberto */
export function campoPronto() { if ($('campo').open) pintar(); }

export function iniciarCampo() {
  const d = $('campo');
  $('chBtn').onclick = () => { pintar(); d.showModal(); $('chRolar').scrollTop = 0; };
  $('chX').onclick = () => d.close();
  /* o Esc do diálogo é só dele: sem isto também sairia do modo estudo */
  d.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); });
  $('chTom').onchange = () => { livre = $('chTom').value; if (S) escolherTom(livre); pintar(); };
  $('chTipo').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { tipo = b.dataset.t; pintar(); } };
  d.addEventListener('click', e => {
    if (e.target === d) return d.close();
    const b = e.target.closest('[data-ir],[data-auto],[data-graus]'); if (!b) return;
    /* o dicionário abre por cima; ao fechar, volta para cá */
    if (b.dataset.ir) abrirDicionario(b.dataset.ir);
    else if ('auto' in b.dataset) { escolherTom(''); pintar(); $('chTom').focus(); }
    else { d.close(); verEmGraus(); }
  });
}
