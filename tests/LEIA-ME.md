# Desenvolvimento e testes

## Organização do código

O app continua sendo só arquivos estáticos, sem build: o GitHub Pages serve exatamente o que está no repositório.

| Arquivo | O que tem |
| --- | --- |
| `index.html` | a página (HTML) |
| `css/app.css` | todo o estilo |
| `js/app.js` | o núcleo: abrir PDF e árvore de cifras, abas, playlist, visualizador, marcas e Roteiro da partitura, rolagem (`frame()`), modo estudo, boas-vindas |
| `js/util.js` | utilidades: `$`, `fmt`, `esc`, `store` (localStorage) |
| `js/nomes.js` | nomes de música/arquivo: normalizar, buscar e parear cifra ↔ música (funções puras) |
| `js/memoria.js` | memória por cifra (`ce_cifra:<nome do PDF>`): uma música por aba (só volta na aba aberta), velocidade, zoom, giro, trecho A–B; `esquecer` apaga também marcas, Roteiro e BPM (funções puras) |
| `js/youtube.js` | aba YouTube: player (IFrame API), busca (Data API), anúncios, volume |
| `js/spotify-premium.js` | aba Spotify Premium: login PKCE, Web Playback SDK, volume, busca |
| `js/spotify-link.js` | aba Link Spotify: player embutido (30 s sem login) |
| `js/audio.js` | aba Áudio (MP3): arquivo, BPM do áudio/Deezer, pasta de músicas |
| `js/drive.js` | Google Drive: login, escolher pasta, listar e baixar cifras |
| `js/partitura.js` | leitura da cifra: texto do PDF, OCR, pautas, compassos, fórmula e andamento escritos, ritornelos/casas/D.S. |
| `js/letra.js` | letra sincronizada (LRCLIB) e alinhamento com as linhas do PDF |
| `js/tempo.js` | mapa tempo → posição na cifra, BPM, fórmula de compasso, "Toque" |
| `js/roteiro-letra.js` | Roteiro das cifras com letra (linhas, repetições, pulos) |

Os módulos das abas exportam o que o resto do app usa e uma função `iniciar…()` com o que antes rodava
direto ao carregar a página; o `app.js` chama essas funções no mesmo ponto de antes, então a ordem de
inicialização não mudou. Um módulo não pode reatribuir uma variável importada: para isso o dono exporta
uma função (`setCurPath`, `setPlSkipFind`, `setPendingAuto`, `setGFolder`, `setFollow`, `setPopId`).

Importe sempre com aspas simples e caminho relativo (`import { x } from './nomes.js';`): na publicação, o
workflow acrescenta `?v=<commit>` a esses caminhos para o navegador não misturar arquivos de versões diferentes.
Por serem módulos, o app precisa de um servidor (`npm start`); abrir o `index.html` direto (file://) não funciona.

## Testes

Os testes de ponta a ponta usam o Playwright num Chromium. Os testes usam o Playwright num Chromium
e não acessam a internet: o pdf.js vem do pacote npm `pdfjs-dist` (mesma versão do app) e
YouTube, Spotify, Google, Deezer e LRCLIB são trocados por versões falsas ou bloqueados
(veja `fixtures.mjs`).

```sh
npm install
npx playwright install chromium   # só na primeira vez
npm test                          # unitários (Node) + ponta a ponta (computador e tablet)
npm run test:unit                 # só os unitários, em 1 segundo
npx playwright test rolagem       # só um arquivo
npx playwright test --ui          # modo visual, para depurar
npm start                         # abre o app em http://localhost:4173/
```

| Arquivo | O que cobre |
| --- | --- |
| `abrir.spec.mjs` | boas-vindas, cifra de exemplo, abrir PDF, zoom, pasta de cifras e busca |
| `pareamento.spec.mjs` | YouTube acha a música da cifra, pasta de músicas (MP3) ↔ cifra |
| `rolagem.spec.mjs` | rolagem automática, liga/desliga, BPM, “Toque”, Marcar |
| `roteiro.spec.mjs` | compassos numerados, ordem com ritornelos e casas, ajuste à mão |
| `estudo.spec.mjs` | modo estudo e atalhos de teclado do player |
| `memoria.spec.mjs` | a cifra reabre do jeito que ficou (velocidade, zoom, giro, A–B, vídeo do YouTube) e “Esquecer” |
| `unit/nomes.test.mjs` | pareamento por nome, busca sem acento, links e títulos do YouTube |
| `unit/memoria.test.mjs` | memória por cifra: guardar, esquecer, resumo do que está guardado |

No GitHub, o workflow `.github/workflows/testes-e-publicacao.yml` roda tudo a cada push e em cada PR.
Na `main`, o site só é publicado no GitHub Pages se os testes passarem.
