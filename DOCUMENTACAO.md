# Cifra Expert: documentação do código

Este é o mapa do código para quem vai ler, corrigir ou acrescentar algo no app.
Ele explica **como as partes se encaixam**; o detalhe de cada função está nos comentários do próprio código.

> **Mantenha este arquivo atualizado.** Todo PR que cria, muda ou remove uma função visível, um módulo,
> uma chave guardada no navegador ou um serviço externo atualiza a seção correspondente aqui
> (veja [Como manter esta documentação](#como-manter-esta-documentação)).

Sumário

1. [O que é o app](#o-que-é-o-app)
2. [Como rodar](#como-rodar)
3. [Arquivos do repositório](#arquivos-do-repositório)
4. [Módulos JavaScript](#módulos-javascript)
5. [Estado compartilhado](#estado-compartilhado)
6. [Fluxos principais](#fluxos-principais)
7. [Rolagem automática: tempo → posição na cifra](#rolagem-automática-tempo--posição-na-cifra)
8. [Leitura da cifra e da partitura](#leitura-da-cifra-e-da-partitura)
9. [O que fica guardado no navegador](#o-que-fica-guardado-no-navegador)
10. [Serviços externos](#serviços-externos)
11. [Testes e publicação](#testes-e-publicação)
12. [Convenções do código](#convenções-do-código)
13. [Como manter esta documentação](#como-manter-esta-documentação)

---

## O que é o app

O Cifra Expert roda no navegador e serve para estudar cifras e partituras com a música tocando junto:
você abre o PDF da cifra (ou uma tab do Guitar Pro/MusicXML, que o app desenha e toca), o app acha a música (YouTube, Spotify ou um MP3 seu) e a cifra rola sozinha no
ritmo da gravação. Por cima disso há loop A–B, velocidade reduzida, marcas de sincronia, Roteiro
(ordem de execução com ritornelos e repetições), modo estudo, playlist do Spotify que abre a cifra de cada
música, uma memória por cifra que reabre tudo do jeito que você deixou, um afinador pelo microfone, anotações desenhadas e escritas por cima da cifra, um dicionário de acordes, o campo harmônico do tom, com a cifra em graus, e um metrônomo com contagem de entrada.

Não há servidor nem build: são arquivos estáticos (HTML, CSS e módulos ES) publicados no GitHub Pages
em https://mickaelcosta.github.io/cifra-expert/. Tudo o que o usuário faz fica no próprio navegador
(localStorage, sessionStorage e IndexedDB).

## Como rodar

```sh
npm install
npx playwright install chromium   # só na primeira vez, para os testes
npm start                         # abre o app em http://localhost:4173/
npm test                          # unitários (Node) + ponta a ponta (Playwright)
```

Os módulos ES precisam de um servidor: abrir o `index.html` direto (file://) não funciona.
Os logins do Spotify e do Google só aceitam os endereços cadastrados nos apps deles
(o site publicado; localhost só se você cadastrar no seu próprio app, em "Usar meu próprio…").

## Arquivos do repositório

| Caminho | O que é |
| --- | --- |
| `index.html` | a página inteira: cabeçalho, coluna da cifra, barra lateral, coluna da música (abas), diálogos (boas-vindas, Google Drive, "Esquecer") |
| `privacidade.html`, `termos.html`, `sobre.html` | páginas de texto, com estilo próprio (`css/paginas.css`); ver [Privacidade, termos e Sobre](#privacidade-termos-e-sobre) |
| `css/app.css` | todo o estilo, incluindo o modo estudo (`html.estudo`) e o layout de celular/tablet |
| `js/*.js` | o app, em módulos ES (ver abaixo) |
| `manifest.webmanifest` | manifesto do app instalável (PWA): nome, ícones, cores, abre em tela cheia (`standalone`) |
| `sw.js` | service worker do app instalável: guarda os arquivos do app no aparelho (ver [App instalável](#app-instalável-pwa)) |
| `icones/` | ícones do app instalável e do navegador (PNG e SVG) e o script que os gera (`node icones/gerar.mjs icones`) |
| `demo/` | a cifra de exemplo das boas-vindas ("Chorinho de Boas-Vindas", CC0) e o script que a gera; ver `demo/LEIA-ME.md` |
| `supabase/esquema.sql` | banco e regras de acesso da conta na nuvem (rodar uma vez no SQL Editor do Supabase); não vai para o site |
| `tests/` | testes de ponta a ponta (Playwright) e unitários (Node); ver `tests/LEIA-ME.md` |
| `.github/workflows/testes-e-publicacao.yml` | roda os testes em todo push/PR e publica no Pages a partir da `main` |
| `package.json` | só ferramentas de teste (`@playwright/test`, `pdfjs-dist`, `@coderline/alphatab`); o app não tem dependências npm (pdf.js e alphaTab vêm de CDN) |
| `tests/sem-canvas/` | pacote vazio que entra no lugar do `canvas` (opcional do `pdfjs-dist`, para desenhar no Node, que os testes não usam): o de verdade traz o `tar`, com alertas de segurança |
| `DOCUMENTACAO.md` | este arquivo |
| `README.md`, `CLAUDE.md` | apresentação do repositório; regras para quem (pessoa ou Claude) muda o código |
| `.github/pull_request_template.md` | checklist do PR, inclusive atualizar esta documentação |

## Módulos JavaScript

O `index.html` carrega `js/erros.js` (monitoramento de erros, primeiro para pegar até erro ao carregar o app),
`js/app.js` (`type="module"`), que importa os outros, e `js/instalar.js`, que só
registra o service worker (fica separado para a instalação e as atualizações não dependerem do resto do app).

| Arquivo | Responsabilidade |
| --- | --- |
| `js/app.js` | o núcleo: abrir PDF, árvore de cifras (pasta, Drive, cifras enviadas), abas, playlist do Spotify, busca automática da música, velocidade, loop A–B, visualizador (zoom, giro, páginas, miniaturas), marcas, Roteiro da partitura, atalhos de teclado, modo estudo, tela acesa enquanto toca, ajuda no canto, laço de rolagem `frame()`, colunas ajustáveis, boas-vindas e volta do login do Spotify |
| `js/erros.js` | monitoramento de erros com o Sentry (ver [Monitoramento de erros](#monitoramento-de-erros-sentry)); exporta `avisarErro(onde, err, extra)` para as falhas que o app trata e mostra na tela |
| `js/metricas.js` | métricas de uso (ver [Métricas de uso](#métricas-de-uso-jsmetricasjs)): `contar(evento, detalhe)` e `contarAbertura()` |
| `js/termos.js` | aceite dos termos: a versão em vigor (`VERSAO`), `aceitou()`, `aceitar()` e o aviso `#termosAviso` para quem já usava o app |
| `js/privacidade.js` | só na `privacidade.html`: botão que liga e desliga a contagem de uso |
| `js/instalar.js` | registra o `sw.js` (e manda para ele a lista dos arquivos já carregados, para a primeira visita já ficar guardada) e mostra o convite para instalar no celular/tablet (`#instalar`) |
| `js/util.js` | utilidades sem estado: `$` (getElementById), `fmt` (ms → m:ss), `esc` (HTML), `store` (localStorage que não quebra em modo privado), `stem`, `byName`, `trackId` |
| `js/nomes.js` | funções puras sobre nomes: tipos de arquivo da árvore (`isPdf`, `isTab`, `isCifra`, `tipoDe`, `semExt`), tom no fim do nome (`separaTom`) ou da pasta (`tomDaPasta`), busca sem acento da árvore (`fold`, `hiName`), limpeza de nomes de arquivo (`tidyName`, `clean`), pareamento cifra ↔ música (`nameScore`, `bestMatch`, `findSheetIn`), YouTube (`ytIdOf`, `ytParse`, `isoMs`) |
| `js/tab.js` | tabs do Guitar Pro (3 a 8) e MusicXML: carrega o alphaTab, desenha tab e partitura no `#view`, barra `#tabbar` (tocar/parar, tempo, faixa, volume das trilhas e geral, trilhas silenciadas, zoom, som do arquivo ou "Com a música", velocidade, metrônomo, trecho repetido, marcas de sincronia, baixar), atalhos de teclado da tab, memória por cifra; estado próprio `T` |
| `js/afinador.js` | afinador pelo microfone (`#afin`, botão `#afBtn` no cabeçalho): microfone, laço de leitura, agulha, cordas, preferências em `ce_afin` |
| `js/afinacao.js` | funções puras do afinador: afinações dos instrumentos (`AFINACOES`), nome da nota e cents (`notaDe`), corda mais perto (`cordaPerto`), detecção da frequência (`detectar`, método de McLeod) |
| `js/dicionario.js` | dicionário de acordes (ver [Dicionário de acordes](#dicionário-de-acordes-jsdicionariojs)): diálogo `#acor` (botão `#acBtn`), janelinha `#acPop` que abre em cima de um acorde da cifra, desenho do diagrama em SVG, instrumento em `ce_acordes` |
| `js/acordes-na-pagina.js` | acha onde cada acorde está escrito na página do PDF (`S.acordes`) e põe por cima as áreas `.acs [data-ac]`, que abrem a janelinha |
| `js/diagramas.js` | funções puras do dicionário: notas de um acorde (`notasDoAcorde`, `graus`), posições no braço de cada instrumento (`posicoes`) e os dedos (`dedilhar`) |
| `js/campo-harmonico.js` | campo harmônico (ver [Campo harmônico e graus](#campo-harmônico-e-graus-jscampo-harmonicojs)): diálogo `#campo` (botão `#chBtn`), escolha do tom, acordes da cifra com o grau de cada um |
| `js/campo.js` | funções puras: grau de um acorde (`grauDoAcorde`), campo de um tom (`campoHarmonico`) e o que a cifra usa dele (`analisar`) |
| `js/nuvem.js` | conta e nuvem (Supabase, só com `fetch`): login com Google ou link por e-mail, sincronização da memória por cifra, de algumas preferências e das cifras enviadas (avulsas e pastas); botão `#contaBtn` e diálogo `#conta`. Funções puras exportadas para os testes: `vaiParaNuvem`, `aplicarLinhas`, `fila`, `config`, `loginEsperado` |
| `js/memoria.js` | funções puras da memória por cifra (`lembrar`, `guardar`, `guardarMusica`, `musicaDaAba`, `esquecer`, `resumo`) |
| `js/youtube.js` | aba YouTube: IFrame Player API, busca pela Data API (com cache), detecção de anúncio, volume |
| `js/spotify-premium.js` | aba Spotify Premium: login PKCE, renovação do token, Web Playback SDK, volume, busca de faixas |
| `js/spotify-link.js` | aba Link Spotify: o player embutido do próprio Spotify, inteiro e sempre à vista (iFrame API, prévia de 30 s sem login); o oEmbed dá só o nome da faixa, para a busca da letra; avisos da aba em `#eMsg` (`linkAviso`) |
| `js/audio.js` | aba Áudio (MP3): arquivo de áudio, medição de BPM do áudio, BPM público do Deezer, pasta de músicas pareada com as cifras |
| `js/drive.js` | Google Drive: login (Google Identity Services), escolher pasta, listar PDFs e tabs recursivamente, baixar a cifra |
| `js/partitura.js` | leitura do PDF: linhas de texto, OCR de páginas escaneadas (Tesseract), pautas e barras de compasso lidas da imagem, fórmula de compasso e andamento escritos, modelo da partitura com ritornelos/casas/D.C./D.S./Coda/Fine |
| `js/cifra-texto.js` | cifra em texto (ver [Cifra em texto](#cifra-em-texto-jscifra-textojs)): junta o que foi lido do PDF, chama o conversor e mostra o painel `.cxPainel` (ver, editar, mudar o tom, ver em graus, baixar, desfazer correções); botão `#txtBtn` |
| `js/conversor.js` | funções puras: textos com posição + compassos → cifra em texto (`converter`), para cifra com letra e para partitura/grade |
| `js/linhas-de-diagrama.js` | função pura: acha os textos do PDF que são só desenhos de acordes (`itensDeDiagrama`: nome, dedos e casa), para não contarem como música |
| `js/guia-texto.js` | funções puras: ligam cada compasso ou altura do PDF ao item da cifra em texto (rolagem com a música) |
| `js/chordpro.js` | funções puras do formato ChordPro: o modelo da cifra em texto (descrito no começo do arquivo), ler, escrever e o HTML da tela |
| `js/acordes.js` | funções puras: reconhecer um acorde, arrumar a grafia e separar nota, tipo e baixo (`lerAcorde`, a base para transpor) |
| `js/transpor.js` | funções puras: muda o tom da cifra em texto (`transpor`), escolhe # ou b pelo tom de destino e descobre o tom quando ele não está escrito (`tomDaCifra`, `estimarTom`) |
| `js/leitor.js`, `js/leitor-modelos.js` | funções puras: lê os acordes das grades que são só imagem, comparando a tinta de cada compasso com modelos de letras |
| `js/desenhos.js` | funções puras: #, b, ° e % que alguns PDFs de partitura desenham como figurinhas em vez de texto, e o # e o b da fonte de música do LilyPond |
| `js/letra.js` | letra sincronizada (LRCLIB) e alinhamento das linhas da letra com as linhas do PDF |
| `js/tempo.js` | mapas tempo → posição (`timeMap`, `scoreMap`), BPM e fórmula de compasso (digitados, escritos, medidos ou do Deezer), botão "Toque" |
| `js/anotacoes.js` | anotações por cima do PDF (ver [Anotações na cifra](#anotações-na-cifra-jsanotacoesjs)): barra `#anotBar` (botões `#anotBtn` e `#zAnot`), gestos do mouse, do dedo e da caneta, campo de texto, desfazer |
| `js/tracos.js` | funções puras das anotações: o formato guardado (ler, escrever, `trocar`, `juntar` as de dois aparelhos), simplificar o traço, borracha, página girada, quebra do texto |
| `js/metronomo.js` | metrônomo das cifras em PDF (ver [Metrônomo](#metrônomo-jsmetronomojs)); as tabs usam o metrônomo do alphaTab |
| `js/contagem.js` | contagem de entrada das tabs (`contarEntrada`, `pararContagem`, `contando`): os cliques e o número na tela. Quem calcula o compasso e o andamento é o `tocarContando()` do `tab.js` |
| `js/clique.js` | o som do clique (`AudioContext`), usado pelo metrônomo e pela contagem |
| `js/batidas.js` | funções puras do metrônomo e da contagem: cliques e tempo forte de cada fórmula (`cliquesDe`, `forca`) |
| `js/roteiro-letra.js` | Roteiro das cifras com letra (sem compassos): linhas, pulos, a barra `#rotBar` (Marcar e repetições A, B, C…) e o mapa tempo → linha (`lineMap`) |
| `js/mover.js` | mover cifra de pasta na árvore: arrastar com o mouse ou o dedo e o diálogo `#mvDlg` (ver [Árvore de cifras](#árvore-de-cifras)) |
| `js/pastas.js` | funções puras das cifras movidas: chave `ce_pasta:`, caminho que vale na árvore (`aplicarPastas`), lista de pastas e tom pela pasta |
| `js/repeticoes.js` | funções puras das repetições do Roteiro da letra, guardadas em árvore: criar, mudar, mover e apagar, ordem tocada (`ordemTocada`), tempo das voltas que a letra sincronizada não tem (`darTempo`), letras e a passagem do formato antigo (`migrar`) |

### Como os módulos conversam

- **Imports circulares de propósito.** Os módulos importam estado e funções do `app.js`, e o `app.js`
  importa deles. Funciona porque nada é usado no momento do import: cada módulo de aba exporta uma função
  `iniciar…()` com o código que roda ao carregar a página, e o `app.js` a chama no mesmo ponto em que esse
  código ficava antes (ordem de inicialização: `iniciarDrive` → `iniciarTab` → abas → `iniciarSpotifyLink` →
  `iniciarSpotifyPremium` → `iniciarAudio` → `iniciarYouTube` → `iniciarTempo` → `iniciarMetronomo` → `iniciarAfinador` → `iniciarDicionario` → `iniciarCampo` → `iniciarRoteiroLetra` → `iniciarCifraTexto` → `iniciarAnotacoes`; `iniciarNuvem` fica no fim, junto do início da página, porque pode chamar `flash`
  logo ao abrir). O `nuvem.js` não importa o `app.js`: recebe dele as funções das cifras enviadas em `iniciarNuvem({ … })`.
- **Observar o localStorage.** `observarStore(fn)` (`util.js`) avisa toda escrita feita por `store.set`; é assim que a nuvem
  sabe o que mudou sem cada módulo chamar a nuvem.
- **Escrita em variável de outro módulo.** Um `import` não pode ser reatribuído, então o dono exporta um
  setter: `setCurPath`, `setPlSkipFind`, `setFollow`, `setPopId` (app.js), `setPendingAuto`
  (spotify-premium.js), `setGFolder` (drive.js).
- **Funções puras** (`nomes.js`, `memoria.js`, `afinacao.js`, `diagramas.js`, `campo.js`, `batidas.js`, `conversor.js`, `guia-texto.js`, `chordpro.js`, `acordes.js`, `transpor.js`, `leitor.js`, `desenhos.js`, `tracos.js`) não tocam no DOM e recebem o `store` como parâmetro
  opcional, para os testes unitários passarem um armazenamento falso.

## Estado compartilhado

### `S`: a cifra aberta (`app.js`)

`S` é `null` sem cifra e é recriado a cada `showDoc()`. Os campos principais:

| Campo | O que guarda |
| --- | --- |
| `doc`, `name`, `tok` | documento do pdf.js, nome do arquivo (chave de tudo que é guardado por cifra) e o número da abertura (`openTok`); trabalho assíncrono de uma cifra antiga compara `tok` e desiste |
| `el`, `box`, `cursor`, `mbox`, `mbar` | elementos da cifra: área com rolagem, contêiner das páginas, linha-cursor (cifra com letra) e quadro do compasso atual (partitura) |
| `pages[]` | `{ page, el, w, h, staves, canvas }` por página; `staves` vem de `findStaves()`; `lidos` guarda a leitura da imagem (cifra escaneada), para não refazê-la |
| `acordes` | onde cada acorde está escrito, por página (`acordes-na-pagina.js`): as áreas do dicionário saem daqui |
| `texto` | a cifra convertida em ChordPro na mesma leitura (`''` = sem acordes); o Campo harmônico tira daqui o tom e os acordes |
| `rows[]`, `items[]`, `lyric[]` | linhas de texto do PDF (`{ pf, fx, text, diagrama }`), palavras soltas e as linhas que parecem letra (`readRows()`) |
| `lyr`, `lyrLines`, `lyrKey`, `lyrState` | letra sincronizada alinhada (`[{ t, pf }]`) e o estado da busca (`busca`, `ok`, `nao-casou`, `sem-letra`) |
| `marks[]` | marcas de sincronia do usuário: `{ t, pf }` (cifra), `{ t, li }` (linha do Roteiro da letra) ou `{ t, mi }` (compasso) |
| `edits`, `ledits` | ajustes à mão do Roteiro da partitura (por id de compasso) e da letra (por id de linha, mais `reps`, a árvore de repetições); `comRoteiro` diz se `ledits` tem algum ajuste |
| `bpm`, `sig` | BPM e fórmula de compasso digitados pelo usuário (0/'' = automático) |
| `ver` | contador de versão: sobe sempre que algo que muda os modelos muda (texto lido, pautas, marcas, edições, letra) |
| `score`/`scoreVer`, `line`/`lineVer` | cache de `scoreModel()` e `lineModel()`; são recalculados só quando `ver` muda |

Com uma **tab** aberta (Guitar Pro/MusicXML), `S` fica `null`: tudo o que lê o PDF (páginas, marcas, Roteiro,
rolagem, modo estudo) não vale para ela. A tab tem o seu próprio estado, `T` em `js/tab.js`
(`{ name, file, api, score, el, faixa, som, sinc, marcando, rate, metro, mudas }`). O `app.js` pergunta a ela por
`tabTocando()` (modo estudo, tela acesa) e usa `tabPlayPause()`/`tabZoom()` no menu do modo estudo; a tab usa do
`app.js` `cur()`, `musicaTocar(on)`, `musicaDaTab(file, g)` e `teclasNaMusica()` (para não disputar as teclas com o player).

**Posição na cifra (`pf`)**: número da página (0, 1, …) mais a fração da altura dela. Não muda com zoom
nem com a largura da tela; `pxOf(pf)` converte para pixels.

### A fonte de música ativa: `cur()` (`app.js`)

As quatro abas expõem a mesma interface em `SRC[curTab]`, e o resto do app só usa `cur()`:

```js
cur().pos()      // posição atual em ms (interpolada entre os eventos do player)
cur().dur()      // duração em ms (0 = nada carregado)
cur().playing()  // tocando agora?
cur().seek(ms)
cur().meta()     // { title, artist } da música
```

`curTab` é `'yt'`, `'prem'`, `'link'` ou `'file'`; `tab(qual)` troca de aba e pausa as outras.

## Fluxos principais

### Abrir uma cifra (`openPdf` → `showDoc`)

1. `openPdf(file)` cria um novo `openTok`, zera o loop A–B e decide de onde vem a música, nesta ordem:
   - a cifra foi aberta **por causa** de uma música (playlist, YouTube, pasta de MP3): `plSkipFind` evita uma nova busca;
   - a **memória por cifra** tem uma música para a aba aberta (`musicaDaAba` → `musicaVolta`);
   - um **MP3 com o mesmo nome** na pasta da cifra, ou na pasta de músicas do modo Áudio (`audioForSheet`);
   - senão, a **busca automática** (`autoFind`): adivinha título e artista pelo nome do arquivo ou pelas
     primeiras linhas do PDF (`guess`) e procura na aba certa (YouTube, Spotify Premium, ou mostra o link
     de busca no Link Spotify, na linha de aviso `#eMsg`, sem apagar a música que já estava carregada).
2. `showDoc()` monta as páginas, aplica a memória da cifra (giro, zoom, velocidade, trecho A–B), cria `S`,
   começa a leitura do texto (`readRows`) e desenha as páginas (`renderPages`, que também roda
   `findStaves` numa imagem de 1400 px de largura).
   Se o PDF não abrir, `soltarPdf()` fecha a cifra anterior com as barras dela antes de mostrar o motivo (`ERRO_PDF`: estragado ou com senha). O zoom é o
   guardado para a cifra ou, sem ele, o último escolhido (`ce_zoom2`).
3. A música que toca 5 s com a cifra aberta vira a música dela naquela aba (`guardarMusica`). A que **já tocava
   antes** de a cifra ser aberta à mão (`musAntes`) não conta, porque é da cifra anterior: só passa a valer se for
   pausada e tocada de novo.
4. **Trocando de aba com a cifra aberta** (clique na aba, `abaClicada`), a nova aba também recebe a música da
   cifra, uma vez por cifra (`musicaNaAba`): a que está guardada para essa aba ou, se não houver, uma busca
   nova (YouTube, Spotify Premium, link de busca no Link Spotify, ou o MP3 de mesmo nome). As trocas de aba
   que o próprio app faz (`tab()`) não disparam isso, porque já cuidam da música.
5. **Busca que demora**: `ytAuto` e `runAuto` guardam a cifra (`cifraArq`) e a vez da busca (`yVez`, `pVez`) e
   conferem quando a resposta chega. Se a pessoa já abriu outra cifra ou escolheu outra música, a resposta é ignorada.

### Árvore de cifras

- Tipos: PDF e tabs (`.gp`, `.gp3`, `.gp4`, `.gp5`, `.gpx`, `.musicxml`, `.mxl`, `.xml`), decididos pelo nome
  (`isCifra`/`isTab` em `nomes.js`). Cada linha tem um ícone: folha para PDF, linhas de tablatura em azul para tab
  (`button.f.tab`). Busca, lixeira, "Enviadas pelo app" e o salvamento para o login do Spotify valem igual para os dois;
  ao recriar um arquivo guardado, o tipo vem de `tipoDe(nome)`.
- Origem: Google Drive (`drive.js`) ou cifras enviadas, guardadas no IndexedDB (store `up`): avulsas (pasta virtual
  "Enviadas pelo app") e pastas do aparelho (`#dirInput` ou arrastar; várias pastas e arquivos podem ser soltos juntos, e um
  tipo que o app não abre ganha um aviso). As enviadas aparecem junto da pasta do Drive aberta.
- **Pasta enviada** (`abrirPasta`): aparece na hora e é gravada no store `up` com o caminho como chave
  (`Samba/G/Espelho.pdf`; a chave sem barra é de avulsa). Várias pastas convivem, cada uma com o nome dela na árvore.
  Reenviar a mesma pasta acrescenta as cifras novas e troca as que mudaram (comparadas byte a byte, para as iguais não
  subirem de novo para a nuvem); nunca apaga as que saíram da pasta. Os MP3 dela também ficam no store `up`, só para o
  pareamento pelo nome, e não vão para a nuvem. Se não couber no navegador, a pasta fica aberta só até recarregar, com aviso.
  `juntarEnviadas()` monta a parte das enviadas em `treeItems` a partir de `upItems`.
- **PDF ou tab avulsa** (solta na tela, aberta por "Abrir arquivo" ou enviada pelo convite da
  playlist) passa por `guardarNaArvore(file)`: entra em "Enviadas pelo app", fica guardado no store `up` e
  continua na árvore depois de recarregar ou fechar o app, junto de qualquer pasta aberta. Um PDF com o
  mesmo nome substitui o anterior (não duplica). A pasta da cifra aberta (`curPath`) já aparece aberta.
- Soltar **vários arquivos** de uma vez guarda todas as cifras em "Enviadas pelo app" e abre a primeira.
- **No celular** (até 520 px de largura, ou deitado, até 500 px de altura) a lista cobre a cifra em vez de espremê-la
  e fecha sozinha ao abrir uma cifra (`telaPequena()` em `app.js`, com a mesma medida no `app.css`).
- Do Drive, a "/" no nome de um arquivo ou pasta vira "-", porque o caminho da árvore é separado por barras.
- `buildTree(items)` separa PDFs e áudios (os áudios viram `audioByName`, para parear pelo nome) e
  `renderTree()` desenha e filtra (busca sem acento, palavras em qualquer ordem).
- **Sobrevive ao login do Spotify**, que troca de página: `treeSave(jump)` guarda a árvore no IndexedDB
  (store `tree`, chave `cur`). Do Drive guarda só nomes e ids (sempre). As enviadas já estão no store `up`: aqui vai
  só qual estava aberta. A pasta que não coube no `up` tem os PDFs guardados na hora de sair para o login, e eles voltam
  uma única vez em até 15 min (`treeRestore`).
  **Qualquer estado novo que precise sobreviver ao login do Spotify precisa do mesmo tratamento.**
- **Tom na lista**: `separaTom()` (`nomes.js`) tira o tom do fim do nome ("Espelho - G") e a lista mostra ele como
  etiqueta à direita. Sem tom no nome, vale o da pasta (`tomDaPasta()`: "Tonalidade de A", "Tom de F#m", "Dm"). A busca continua usando o nome inteiro.
- Em tela pequena ou de toque a lixeira vira um ⋮ que abre o menu `#fxPop` ("Mover para outra pasta…" e "Excluir da
  lista"), para o dedo não apagar ao rolar. No computador o mesmo menu abre com o clique direito.
- **Mover uma cifra de pasta** (`moverPara` em `app.js`, `mover.js`, `pastas.js`): arrastar a linha até a pasta (ou até uma
  cifra dela); com o dedo, segurar 0,4 s e arrastar (segurar e soltar abre o menu); ou o menu, que abre o diálogo `#mvDlg`
  com todas as pastas, mais a original mesmo se ela ficou vazia. Parar numa pasta fechada abre ela, perto da borda a lista
  rola sozinha e Esc cancela. Muda **só a árvore do app**: o arquivo no aparelho ou no Drive não sai do lugar.
  - Cada item tem `orig` (o caminho de onde veio, usado para guardar e ocultar) e `path` (onde aparece, usado em todo o
    resto, inclusive `curPath`). `juntarEnviadas()` chama `aplicarPastas()`, que calcula o `path` a partir de `ce_pasta:`.
  - A chave da cifra no store `up` não muda: reenviar a pasta não duplica a movida, e a nuvem não sobe o arquivo de novo.
  - Duas cifras de mesmo nome não ficam na mesma pasta: o app avisa e não move. Se a outra chegar depois, a movida volta
    para a pasta original.
  - O tom escrito só no nome da pasta de origem continua valendo se a pasta nova não disser outro (`tomPelaPasta`).
  - Excluir uma pasta enviada apaga as enviadas que **aparecem** nela: a que foi movida para fora fica.
- **Excluir uma cifra** (`excluirPedir` → diálogo `#delConfirm`): lixeira na linha (`button.fx`; no
  computador aparece ao passar o mouse; em tela de toque é o ⋮), o menu do clique direito
  ou tecla Delete na linha. Sempre pergunta, com
  Cancelar como padrão. Cifra enviada (avulsa ou de uma pasta) é apagada do store `up` e da conta de verdade; a pasta
  enviada inteira também (lixeira na linha da pasta, `excluirPastaPedir`), sem tocar nos arquivos originais. Cifra do
  Drive não pode ser apagada pelo app: ela fica **oculta** (caminho em
  `ce_ocultas`, separada em `hidItems` por `buildTree`), e "N cifras ocultas · Mostrar" (`#treeHid`)
  embaixo da busca traz todas de volta. As ocultas também vão no `treeSave`. Se a cifra tem algo
  guardado, o diálogo oferece "Também esquecer…" (`esquecer()`): vem marcado só para as avulsas
  e quando nenhuma outra cifra da árvore tem o mesmo nome (a memória é pelo nome).
  Se a cifra excluída é a que está aberta, `fecharCifra()` para a música dela, sai do modo estudo e
  volta o `#view` para a tela inicial ("Solte aqui o PDF da cifra", guardada em `VIEW0`).

### Tabs do Guitar Pro e MusicXML (`js/tab.js`)

1. `openPdf(file)` vê que é tab (`isTab`) e chama `abrirTabAqui`: solta o PDF que estava aberto (`soltarPdf`),
   sobe o `openTok` e chama `abrirTab(file, tok, atual)`. Abrir uma tab não busca música sozinho: isso só
   acontece no som "Com a música" (passo 4).
2. `abrirTab` carrega o alphaTab do jsDelivr (uma vez), lê o arquivo com `ScoreLoader.loadScoreFromBytes`
   (arquivo estragado vira o aviso "Não deu para abrir a tablatura"), cria o `AlphaTabApi` dentro de
   `.tabsheet > .tabarea` (não use a classe `at`: o alphaTab usa nos desenhos dele) e desenha só a faixa
   escolhida, com cursor nas notas, compasso destacado e clique na nota para pular até ela.
3. **Som do arquivo** (padrão): o sintetizador do alphaTab (soundfont `sonivox.sf2`). Velocidade (`#tabRate`,
   50% a 120%, sem mudar o tom), metrônomo (`#tabMetro`) e "Repetir" (`#tabLoop`): arrastar sobre as notas marca
   o trecho (`playbackRange`, em ticks); sem trecho, repete a música inteira.
   **Trilhas silenciadas** (`#tabMix`, lista `#tabMixPop`): uma caixa por trilha; desmarcar silencia a trilha no
   som do arquivo (`api.changeTrackMute`), sem mudar a faixa mostrada. O sintetizador só aceita o mudo depois de
   pronto, por isso `aplicarMudas()` roda no `playerReady` e ao voltar de "Com a música" (onde o botão some).
   Na primeira vez valem as trilhas que o próprio arquivo já traz mudas; a bolinha vermelha no ícone avisa que
   há trilha silenciada.
   **Volumes** (na mesma lista): um controle por trilha (`T.vols`, guardado com a tab) e, embaixo da última, o
   **volume geral** (`#tabVol`, `ce_tabvol`, um só para todas as tabs), que as teclas ↑ e ↓ mudam em 5%. 100% é o
   volume que o arquivo pede. `aplicarVolumes()` usa `api.changeTrackVolume` e `api.masterVolume` e, no
   `playerReady`, roda um instante depois (`queueMicrotask`), porque o próprio alphaTab mexe no volume da faixa
   mostrada logo após esse aviso.
4. **Com a música** (`#tabSom`): o alphaTab passa para `PlayerMode.EnabledExternalMedia` e não toca nada; a cada
   quadro recebe `cur().pos()` (`updatePosition`) e manda tocar, pausar e pular pela música da aba aberta
   (`musicaTocar`, `cur().seek`). A música vem de `musicaDaTab` no `app.js`, igual a uma cifra: a guardada para a
   aba, o MP3 de mesmo nome da pasta (abre a aba Áudio) ou a busca automática pelo título e artista escritos no
   arquivo. Velocidade e loop são os da coluna da música.
   **Rolagem** (`rolarComMusica`): neste modo o alphaTab não rola a tela, porque para ele a tab está sempre parada
   (quem toca é a música). A cada quadro o app vê em que linha está o compasso que toca, na ordem com as
   repetições; quando ela muda, para a frente ou de volta num ritornelo, a linha vai para o topo, como no som do
   arquivo. Rolar à mão vale até a próxima troca de linha ou até tocar de novo.
   **Fim da tab**: se a tab (ou o trecho marcado) termina antes da gravação, a música continua e o cursor espera
   no fim. O alphaTab pararia a música e voltaria ao começo; `setSom` desliga isso trocando o `checkForFinish` do
   tocador dele, um método interno: confira ao trocar a versão do alphaTab (há teste).
   **Marcar** (`#tabMark`): com a música tocando, clicar na nota que soa agora grava uma marca de sincronia
   (`{ barIndex, barPosition, barOccurence: 0, millisecondOffset }`, `score.applyFlatSyncPoints` +
   `api.updateSyncPoints`); o alphaTab ajusta o andamento entre as marcas. Sem marca, a tab anda no andamento
   escrito, começando junto com a música. Numa parte com repetição, a marca vale para a primeira vez.
5. **Modo estudo**: igual ao das cifras (`zSet` aceita `S` ou `T`); os botões `#tabMid` e `#tabCtl` vão para o
   menu flutuante e o `#zPlay` (o botão azul) toca a tab; o `#tabPlay` fica escondido no menu
   (`.zbar #tabMid #tabPlay`). Entra sozinho quando a tab começa a tocar.
6. **Cifra e tab da mesma música** (`parDe` em `nomes.js`): se a árvore tem um PDF e uma tab com o mesmo nome,
   aparece "Ver a tab" (`#pdfPar`) na barra do PDF e "Ver a cifra" (`#tabPar`) na da tab (`parUi`, `abrirItem`).
7. Memória por cifra (`ce_cifra:`): faixa, zoom, velocidade, metrônomo, trecho, trilhas silenciadas, volume de cada trilha, som e marcas de sincronia
   voltam ao abrir a tab de novo; com som "Com a música", a música tocada 5 s também fica guardada para a aba.
8. Abrir outra cifra, ou excluir a tab aberta, chama `fecharTab()`, que para o som e destrói o alphaTab.
9. **Atalhos com a tab aberta** (`iniciarTab`): Espaço toca/para, → vai para o começo do compasso seguinte e
   ← para o do anterior (`tabCompasso`, pelos compassos na ordem em que tocam, com as repetições; com "Com a
   música" a música vai junto). ↑ e ↓ mudam o volume geral em 5% (só no som do arquivo; com "Com a música" elas
   rolam a tab). Valem em qualquer lugar da tela, menos escrevendo, na lista de cifras e depois de
   um clique na coluna da música, onde as teclas são do player (ver abaixo). No modo estudo da tab, um clique no
   menu flutuante deixa as teclas com a tab.
10. **Contagem de entrada** (`#tabConta`, `ce_entrada`, uma escolha só para todas as tabs, desligada no começo): o botão de
   tocar da tab, o do modo estudo e o espaço passam por `tocarContando()`, que volta para o começo do compasso, conta um
   compasso com o número grande na tela (`#entrada`, `contagem.js`) e só então toca. Tocar de novo, parar, desligar ou, em "Com a música", voltar 10 s desiste.
   - No som do arquivo vale o andamento escrito vezes a velocidade. Em "Com a música" valem o começo e o andamento do
     compasso na gravação, pelas marcas de sincronia; fora da tab (introdução ou final só da gravação) a música sai de onde está.
   - O sintetizador do alphaTab demora perto de 0,1 s para soar: o app manda tocar esse tanto antes e acerta o valor a cada
     entrada (`demora`, `medirEntrada`).
   - Compasso incompleto no começo (anacruse) ou trecho marcado que começa no meio do compasso: a conta segue até lá
     ("1, 2, 3, 1, 2" e a nota no 3).
   - **Limites**: os botões da coluna da música tocam na hora, sem contar. YouTube e Spotify demoram um pouco para começar
     depois do comando, e a entrada pode atrasar. As voltas do "Repetir" não contam.

### Playlist do Spotify

Com o Premium conectado, "Escolher playlist" toca uma playlist sua; a cada troca de faixa
(`plTrack`) o app procura a cifra na árvore (`findSheet`) e abre. Música sem cifra mostra o convite
"Faça o upload da cifra" (`plNeed`); o PDF enviado é renomeado para "Música - Artista.pdf" se o nome não
lembrar a música, e fica guardado no IndexedDB. O convite fecha a cifra ou a tab que estava aberta, com as barras dela.
Na aba Áudio, a lista de músicas (`aItems`) só passa para a próxima quando a que acabou é dela (`aCur`): um áudio
carregado por outro caminho, como o MP3 da pasta da cifra, zera o `aCur`.
O mesmo botão vira "Esconder lista" enquanto a lista está aberta e a esconde de novo.

### Memória por cifra

Ver `js/memoria.js`. Cada cifra (pelo nome do arquivo) guarda em `ce_cifra:<nome>` uma música por aba,
velocidade, zoom, giro e trecho A–B; marcas, Roteiro e BPM ficam em chaves próprias (tabela abaixo).
O botão do relógio mostra o resumo, e "Esquecer" (com confirmação) apaga tudo e reabre a cifra.

### Conta e nuvem (`js/nuvem.js`)

Projeto Supabase do app: `APP_SUPA_URL`/`APP_SUPA_KEY` no `nuvem.js` ("Cifra Expert", região São Paulo, plano grátis;
`ce_supa` troca por outro, como nos testes). Sem entrar, nada muda: tudo fica só no navegador.

1. **Entrar**: botão `#contaBtn` (nuvem no cabeçalho) → "Entrar com Google" troca de página (a árvore é guardada antes
   com `treeSaveJump`, como no login do Spotify) ou "Receber link" manda um e-mail. Nos dois casos o Supabase volta
   ao app com a sessão no `#access_token=…`; `voltaDoLogin()` guarda em `ce_conta` e limpa o endereço.
   Se o login não foi pedido neste navegador (`ce_entrando`, conferido por `loginEsperado`), o diálogo `#contaPede` mostra a
   conta e pergunta antes: um link com a sessão de outra pessoa mandaria as cifras deste aparelho para a conta dela.
2. **O que sobe** (`vaiParaNuvem`): as chaves por cifra (`ce_cifra:`, `ce_marks:`, `ce_score:`, `ce_lscore:`, `ce_bpm:`,
   `ce_sig:`, `ce_texto:`, `ce_tom:`, `ce_anot:`, `ce_pasta:`; o OCR não) e as preferências `ce_ocultas`, `ce_afin`, `ce_acordes`, `ce_premium`, `ce_zoom2`, `ce_rate`, `ce_scroll`, `ce_entrada`.
   Tokens, volumes e larguras são de cada aparelho. Cifras do Drive não sobem: a memória delas vai pelo
   nome do arquivo, então volta ao abrir a mesma cifra em outro aparelho. As enviadas (PDFs e tabs, avulsas e das pastas) sobem
   para o Storage (até 50 MB cada); o MP3 não sobe.
3. **Tabela `dados`** (ver `supabase/esquema.sql`): uma linha por chave (`user_id`, `chave`, `valor`, `atualizado`).
   Valor `null` = apagado, para o apagar chegar aos outros aparelhos. Arquivo enviado = linha `up:<nome>` (avulsa) ou `up:<Pasta/Sub/nome>` com
   `{ h, at, tam }`, e o arquivo fica no bucket `cifras` em `<user_id>/<h>` (`h` = SHA-256 do nome, porque o Storage
   recusa acentos no caminho). A hora `atualizado` vem do servidor (trigger).
4. **Sincronizar** (`sincronizar()`): ao abrir, ao voltar para o app, a cada minuto com ele aberto, ao voltar a internet
   e 2 s depois de cada mudança. Puxa o que mudou desde `ce_nuvem_at`, escreve no aparelho (a nuvem vence, menos o que
   está na fila `ce_nuvem_fila`, que ainda vai subir; as [anotações](#anotações-na-cifra-jsanotacoesjs) na fila são juntadas com as da nuvem), baixa/apaga as cifras enviadas e sobe a fila.
   Os arquivos vão de quatro em quatro (`emParalelo`), com "Guardando cifras: 12 de 130…" no diálogo da conta. Cada um sai da
   fila assim que sobe, e o cursor só avança depois de todos baixarem: interrompida no meio, a sincronização continua de
   onde parou. Um arquivo recusado não segura os outros.
5. **Primeira vez da conta neste aparelho** (migração): puxa tudo e põe na fila o que só existe aqui; cifras enviadas que
   a nuvem não tem sobem. Em conflito, vale o da nuvem.
6. **Sair**: não apaga nada do aparelho; na próxima entrada a junção do passo 5 acontece de novo. Sessão recusada pelo
   Supabase (refresh inválido) sai sozinha e avisa.

7. **Apagar a conta** (`#contaApagar`, com confirmação): `apagarConta()` chama a função `apagar_conta` do banco, que recusa (400)
   enquanto houver arquivo. Aí o app apaga os arquivos pela API do Storage e chama de novo; as linhas de `dados` saem junto com a conta.
   A função é chamada antes de tudo para, se ela não existir ou o servidor falhar, nada ser apagado pela metade. O que está no
   aparelho continua. Nos outros aparelhos a sessão cai em até 1 h; até lá `conta_existe()` barra o envio de arquivos.

Avisos sem cifra aberta: `flash()` mostra no `#aviso` (mesmo canto do `#status`, que só existe com uma cifra aberta).

### Cabeçalho, tela inicial e ajuda

- **Título**: `nomeTopo()` mostra em `#pdfName` o nome da cifra sem a extensão (o nome do arquivo fica no `title`).
  A chave da memória por cifra continua sendo o nome do arquivo, com a extensão.
- **Botão do andamento** (`#ritmoBtn`): mostra o BPM em uso e abre `#ritmoPop`, com uma linha (`.rl`) para cada função:
  Andamento (BPM e Toque), Compasso, Metrônomo e Marcar. O nome da linha é o `<label>` do controle, então tocar nele também liga. BPM e compasso valem
  para toda cifra em PDF: na que só tem letra eles não mudam a rolagem, servem ao metrônomo.
  Com o Marcar ligado ele vira "Marcando" e um toque desliga. No modo estudo os mesmos controles ficam soltos no menu, sem as linhas (`display:contents`).
- **No celular** cada barra ocupa uma linha: o "+" abre arquivos e o ⋮ (`#maisBtn`) guarda o que não cabe na barra do PDF
  (ajustar, girar, baixar, imprimir, memória). No computador o `#maisPop` é a própria barra (`display:contents`).
  As ferramentas (Afinador, Acordes, Campo e conta) ficam atrás de `#ferBtn`, com o nome inteiro (`data-nome`); no computador
  o `#ferPop` também some como caixa e os botões ficam soltos no cabeçalho.
- **Abas da música** (`.tabs`): um seletor em uma linha, igual no celular, no tablet e no computador. O nome é curto
  ("Spotify", "Áudio"); o completo ("Spotify Premium", "Áudio (MP3)") fica no `aria-label`.
- **Tela inicial** (`#drop`): botões para arquivo, pasta, Google Drive e exemplo, ouvidos em `#view` porque a tela é
  refeita ao fechar uma cifra (`telaInicial()`). Soltar arquivos continua valendo.
- **Ajuda do canto** (`infoUi()`): uma linha (`#syncCurto`); "Como ajustar" abre o texto inteiro (`#syncInfo`). As
  instruções de Marcar e do Roteiro, e os avisos de `flash()`, aparecem sempre inteiros.
- **Ajuste do compasso e da linha** (`.pop`): no celular sobe do pé da tela, na largura toda, e `aVistaDaJanela()` rola
  a cifra até o compasso escolhido aparecer acima dela.

### Metrônomo (`js/metronomo.js`)

Fica em `#ritmoPop` (solto no menu do modo estudo) e usa o andamento de `tempoNow()`. O clique é a figura de baixo da
fórmula: 2/4 conta "1, 2", 4/4 conta "1, 2, 3, 4", 6/8 conta de 1 a 6. O "1" é o mais agudo e mais forte.

- **Metrônomo** (`#metroBtn`): pausa a música e a cifra anda só com ele (`metronomoLugar()`, lido pelo `frame()`). Começa de onde
  a música está; clicar num compasso ou numa linha continua dali (`metronomoIr`). `#metroVel` (50% a 120%) muda só o metrônomo,
  não o BPM da cifra, que é o que acerta a rolagem com a gravação. No modo estudo, o botão de tocar pausa e continua o metrônomo.
  Tocar a música, ligar o Marcar ou abrir outra cifra desliga.
  - A partitura não precisa de música carregada. A cifra com letra precisa, porque é a duração da música que diz o ritmo da
    rolagem: sem ela o metrônomo só bate.
- **Relógio**: os cliques são agendados no `AudioContext` um pouco antes da hora (`tick()`, a cada 25 ms), porque um `setTimeout`
  por clique balança. O tempo é contado em semínimas.
- As cifras em PDF não têm contagem de entrada: ela é só das tabs (ver [Tabs](#tabs-do-guitar-pro-e-musicxml-jstabjs), passo 10).

### Roteiro da cifra com letra

Vale para PDF com letra e sem compassos (`comLetra()` em `app.js`). O botão **Roteiro** numera as linhas e abre a barra
`#rotBar`, que continua visível no modo estudo:

1. **Marcar** (`#rotMark`): com a música tocando, clicar na linha que soa agora grava uma marca. Nessas cifras o
   Marcar do cabeçalho (`#markBtn`) some; ele continua nas partituras e nas cifras sem linhas lidas. Com o Marcar
   ligado a cifra acompanha a música; só com o Roteiro aberto ela fica parada para edição.
2. **+ Repetição** (`#rotAdd`): clicar na primeira e na última linha do trecho cria uma repetição de 2 vezes. Cada uma
   ganha uma letra, uma cor (na barra e na margem da cifra) e campos para início, fim e vezes (2 a 12). A letra é a
   posição na lista, que segue a árvore de cima para baixo.
   A barra é refeita a cada desenho da cifra; o campo em que a pessoa está digitando (`data-digitando`) fica como está.
3. **Quando acontece** (a lista de cada repetição, `data-k="lugar"`; opções em `lugares()`): "na ordem das linhas",
   "dentro da A" (toca inteira a cada volta da A) ou "depois da A" (quando a A termina, a música volta para esse trecho
   e depois segue de onde estava; aí 1 vez já vale). Um trecho dentro de outro entra nele sozinho ao ser criado; a barra
   mostra com recuo. Criar de novo um trecho que já repete põe a nova depois da última repetição, 1 vez.
4. **Clicar numa linha** abre o quadro dela: ignorar, pular para outra linha, terminar a música, começar uma repetição ali.

Cada repetição guardada é `{ a, b, n, dentro?, depois? }`, e as duas listas têm repetições no mesmo formato. Mudar ou
apagar uma não muda o trecho nem as vezes das outras, só o lugar: a que não cabe mais sai para o lado, a que passou a
caber entra, e quem vinha depois de uma apagada vira comum. A lista simples de antes vira árvore em `migrar()`.

`ordemTocada` desdobra a árvore: uma repetição dentro de outra toca inteira a cada volta da de fora; duas que só se
cruzam não se refazem. Com letra sincronizada, a ordem do Roteiro vale mais que a letra: se ela tem menos voltas do que o
Roteiro pede, `darTempo` (chamada por `lineMap`) tira os pontos da letra em volta delas, para as linhas repetidas não
passarem num piscar; longe dali a letra continua valendo. Pulo e fim esperam as repetições que terminam na linha deles, inclusive as que vêm depois. As marcas são `{ t, pf }` enquanto não há ajuste no Roteiro e `{ t, li }` depois; `salvar()`
converte de um tipo para o outro, para nenhuma marca sumir ao criar a primeira repetição ou apagar a última.
As linhas que são só desenhos de acordes (nomes, dedos e casa) não ganham número nem entram na ordem. O id `L<n>` ainda conta
essas linhas, para o que foi guardado antes continuar na linha certa; por isso o id e o número na tela podem ser diferentes.
Repetição ou pulo guardado numa linha de desenhos passa para a linha da música mais perto.
Com todas as linhas ignoradas não há ordem para seguir: `lineOn()` devolve `null` e a cifra rola pela duração da música.

### Cifra em texto (`js/cifra-texto.js`)

O botão **TEXTO** (`#txtBtn`, na barra do PDF; no celular, dentro do ⋮) cobre o PDF com a cifra convertida, e passa a se chamar
**PDF**, que volta. O PDF nunca muda. No celular quem volta é o `#vPdf`, na barra do PDF; no modo estudo, o **PDF** do painel.

1. `lerCifra(S)` espera o texto (`S.read`) e as pautas, e monta a entrada do conversor: `S.items`, os compassos de `scoreModel()`
   (com os ajustes do Roteiro), Segno e Coda desenhados, tom da pasta, BPM e fórmula de compasso.
   - Página com pautas e sem texto do PDF dentro delas é escaneada: `leitor.js` lê os acordes da imagem, e o que o OCR leu
     dentro das pautas é descartado (ele se perde com as linhas). O OCR serve para "Canto", "Ao 𝄋"… e o nome do arquivo,
     para título e artista. Se os modelos explicam mal a tinta, a página não tem acordes legíveis e nada é inventado.
   - Página com texto: `desenhos.js` completa os acordes com os sinais desenhados. Nos PDFs do LilyPond, o # e o b são achados pelo
     nome do sinal na fonte (`fontExtraProperties` ao abrir o PDF), porque o código deles muda de um arquivo para outro. PDF do
     LilyPond gerado com o Cairo (opção que não é a padrão) não traz os nomes: ali os acordes saem sem o # e o b.
2. `converter()` escolhe o caminho: com compassos, a grade (`{start_of_grid}`, um item por compasso, com casas, ritornelos,
   Segno e Coda); sem compassos, a cifra com letra (`[C]` antes da sílaba que está embaixo do acorde no papel).
3. O painel mostra o resultado (`htmlDaCifra`) e o que parece errado (`avisos`). "Editar" abre o texto em ChordPro; a tela
   muda enquanto se digita e as correções ficam em `ce_texto:<nome>`, que vai para a nuvem e sai com "Esquecer".
   Sem espaço no navegador, o painel avisa. Correção ou tom que chega da conta com o painel aberto aparece na hora (`observarStore`),
   menos enquanto se digita. "Desfazer correções" (dois toques) volta ao texto convertido. "Baixar" gera um arquivo `.cho`.
4. Sem acordes no PDF (só melodia, ou foto torta em que as pautas não aparecem), o painel avisa e deixa escrever à mão.
5. **Tom**: − e + sobem e descem meio tom; tocar no nome do tom volta ao original. Só o número de semitons fica guardado
   (`ce_tom:<nome>`): o texto continua no tom original e `transpor()` é aplicado na hora de mostrar e de baixar. Por isso
   "Editar" mostra a cifra no tom original, com os botões do tom desligados, e "Pronto" volta ao tom escolhido.
   - Tom de partida: o `{key: …}` (escrito na cifra ou o da pasta); sem ele, `estimarTom()` calcula pelos acordes. O tom escolhido
     no Campo harmônico vale mais que os dois; escrever outro `{key: …}` no Editar desfaz a escolha.
   - Tom de destino: o de armadura mais simples (Db, não C#; C#m, não Dbm); no empate, F# e Ebm.
   - Nota da escala recebe o nome que tem na escala do tom novo. Nota de fora guarda a função que tinha (o Eb de G vira
     F em A; o C#° de C vira D#° em D). O baixo acompanha o acorde (B/D#, não B/Eb). Cb, Fb, E# e B# viram B, E, F e C.
   - Não mudam: letra, nomes dos trechos, tablatura (o painel avisa) e acordes soltos no meio de `{comment: …}`.
6. **Graus**: o botão troca os acordes por graus (`rotulo` de `htmlDaCifra`). O `data-ac` continua sendo o acorde, então o
   diagrama abre igual. Vale para todas as cifras até fechar o app; "Baixar" e "Editar" continuam com os acordes.
7. **Rolagem com a música**: com o painel aberto, `frame()` (app.js) calcula o lugar no PDF como sempre e `seguirTexto()` acha o
   mesmo lugar no texto, que rola e destaca (`.cxOn`) o compasso ou a linha. Valem as marcas, o Roteiro, o BPM e a letra
   sincronizada. Marcar e Roteiro são feitos no PDF: ligar um deles fecha o painel, e abrir o painel desliga os dois.
   - O conversor anota em cada bloco e compasso de onde ele veio (`pf`, `id`). O ChordPro não guarda isso, então
     `montarGuia()` (`guia-texto.js`) casa o que foi convertido com o que está na tela; linhas corrigidas, incluídas ou apagadas
     não tiram as outras do lugar. A ligação é refeita quando a cifra é redesenhada.
   - Texto escrito à mão, de um PDF sem acordes: rola pela fração da música, sem destaque.
   - Editando, o texto não rola.
8. **Tamanho da letra**: com o painel aberto, o − e o + do zoom (e os do modo estudo) chamam `mudarLetra()`; o zoom do PDF não muda.
   Vale para todas as cifras (`ce_letra`, só neste aparelho). O css multiplica por `--lt` e a grade passa de 8 para 4 e 2 colunas.
9. **Imprimir**: com o painel aberto, `imprimirTexto()` põe no papel uma cópia limpa (`.cxPapel`, só visível na impressão), no tom
   escolhido, mesmo editando, e com as correções. Para imprimir o original, volte ao PDF.
10. **Aviso do tom** (`avisoTom()`, faixa `#avTom`): aparece sobre o PDF, também no modo estudo, quando o tom foi mudado no texto,
    e o botão dela abre a cifra transposta.
11. **No celular** a barra do painel é uma linha: "Baixar" vai para o ⋮ (`#txtBaixar`), "Desfazer correções" aparece dentro do
    "Editar", o recado some depois de 5 s e a barra do PDF esconde o que não serve ao texto (página, miniaturas, ajustar, girar).

Os modelos de `leitor-modelos.js` são das letras das grades impressas mais comuns (Times negrito e sinais de música); outra
letra é lida com menos certeza.

### Anotações na cifra (`js/anotacoes.js`)

O botão ANOTAR (`#anotBtn`, na barra do PDF; `#zAnot`, o lápis do menu do modo estudo) liga o modo e abre a barra `#anotBar`:
caneta, marca-texto, texto, borracha, quatro cores, tamanho da letra, ↓ e ↑ (batidas da levada, difíceis de digitar), desfazer,
refazer, limpar e Pronto. As anotações aparecem sempre, também no modo estudo; só mudam com o modo ligado.
No celular, começar a anotar recolhe o menu do modo estudo (`recolherMenu`), que cobriria a parte de baixo da cifra.

- **Desenho.** Cada página tem um `<svg class="anots">` com o `viewBox` nas medidas do PDF, então o zoom não muda nada. O giro é
  uma matriz no `<g>`. As posições guardadas são as da página sem giro; o texto lembra o giro em que foi escrito (`g`) para
  ficar em pé para quem lê assim. `desenharAnotacoes` é chamada em todo `renderPages`.
- **Gestos.** Mouse, caneta e um dedo desenham; dois dedos rolam a cifra (rolagem feita à mão, porque a do navegador fica desligada).
  O Safari do iPad não obedece ao `touch-action` num `<svg>`, então ele vai também no `.pg` e o `segurarToque` cancela o toque.
  A mão apoiada não risca: o toque é ignorado com a caneta escrevendo ou vista há menos de 0,7 s, e o que a mão fez antes dela é desfeito.
  Com o Texto, tocar no vazio escreve, tocar num texto abre para mudar e arrastar move.
- **Barras de rolagem.** Anotando, `porBarras` põe barras (`.anRol`) que se arrastam com a caneta, o dedo ou o mouse, em pé e, com zoom,
  deitada. Onde o navegador já tem barras fixas (computador), ficam as dele.
- **Um modo de cada vez.** Marcar, Roteiro e TEXTO encerram o modo, e ele encerra os três. Enquanto se anota a cifra não rola com a música.
- **Guardar.** Cada traço é guardado ao soltar, em `ce_anot:<nome>`; o texto, ao terminar (tocar fora, Esc, trocar de ferramenta ou de
  cifra, sair do app). Sem espaço no navegador, o app avisa.
- **Outro aparelho.** O que chega da conta com a cifra aberta aparece na hora (`observarStore`). Anotações feitas em dois aparelhos sem
  um saber do outro são juntadas (`juntar`): a lista `x` guarda os ids apagados, senão eles voltariam. O que o Desfazer
  traz de volta ganha outro id pelo mesmo motivo.
- **Limites.** As anotações não saem em “Baixar o PDF” nem em “Imprimir” (vão para o arquivo original), não aparecem na cifra em texto nem nas
  tabs, e ficam ligadas ao nome do arquivo: outro PDF com o mesmo nome mostra as mesmas.

### Modo estudo

`zSet(true)` põe a classe `estudo` no `<html>`: esconde cabeçalho, barra do PDF e árvore e mostra o menu
flutuante `#zbar` (para onde os botões `#toggles` são movidos enquanto o modo está ligado). Entra sozinho
quando a música começa a tocar; sair à mão (botão ou Esc) impede a entrada automática nessa cifra (`zSkip`).
Com mouse, 3 s sem mexer nele (`.idle`) recolhem o menu a tocar, funções e Sair; passar o mouse por cima abre de novo.
No toque ele só se recolhe pelo botão de funções (`#zMore`).

No celular, com o YouTube tocando, `yPrender()` (youtube.js) põe a classe `ytPreso` no `<html>`: o vídeo fica preso no
topo (deitado, no canto direito) e a cifra encolhe para não ficar por baixo dele. No modo estudo ele continua preso na pausa.
Parado e fora do modo estudo, o vídeo do celular e do tablet em pé rola junto com a página, para não cobrir a busca.
As barras `.pdfbar` quebram em mais de uma linha quando não cabem; `celular.spec.mjs` confere que nenhum botão fica fora da tela.
No celular a ajuda aberta (`#syncInfo`) tem altura máxima e rola com o dedo, para não cobrir as barras.

### App instalável (PWA)

O site pode ser instalado no celular, tablet ou computador ("Instalar app" no Chrome, "Adicionar à Tela de
Início" no Safari): ganha ícone próprio e abre em tela cheia. Peças: `manifest.webmanifest`, `icones/`,
as tags no `<head>` do `index.html` (ícone da Apple, cor da barra do sistema) e o service worker `sw.js`,
registrado por `js/instalar.js`.

O service worker só mexe nos arquivos do próprio site e no pdf.js (o resto, como Spotify, YouTube, Drive e
letras, continua indo direto para a internet). Regras, pensadas para **nunca mostrar uma versão velha**:

- **Página (`index.html`)**: sempre da rede; a cópia guardada só é usada sem internet.
- **js/css publicados** (`?v=<commit>`, ver [Testes e publicação](#testes-e-publicação)): do cache se já
  tiver, porque o conteúdo de um endereço versionado nunca muda. Uma página nova pede `?v=` novo, que vem da
  rede; as versões antigas do mesmo arquivo são apagadas do cache ao guardar a nova.
- **pdf.js** (cdnjs, versão fixa no endereço): guardado já na instalação, para abrir PDFs do aparelho sem internet.
- **alphaTab** (jsDelivr, versão fixa no endereço): guardado na primeira tab aberta (programa, fonte das notas e
  som); depois disso as tabs do aparelho abrem e tocam sem internet. Pedido em modo CORS para poder ser guardado.
- **Outros arquivos do site** (ícones, cifra de exemplo, js/css sem `?v=` ao rodar localmente): rede
  primeiro, cache sem internet. Pedidos em pedaços (`Range`, o áudio) não passam pelo cache.

**Convite para instalar** (`#instalar`, em `js/instalar.js`): aparece 2,5 s depois de abrir, só em tela de
toque (`pointer: coarse`), fora do app já instalado e depois que as boas-vindas fecham. O texto muda com o
aparelho: iPhone/iPad (o iPad se apresenta como Mac com toque) ensina Compartilhar → Adicionar à Tela de
Início; no Chrome/Android, quando o navegador dispara `beforeinstallprompt`, aparece o botão "Instalar"
que abre a instalação de verdade; nos outros, ensina pelo menu ⋮. "Agora não" esconde por 30 dias.

O cache se chama `cifra-expert-<n>` (`CACHE` em `sw.js`); trocar o número apaga o antigo na próxima visita.
Nos testes o convite fica desligado (`convite: false` em `fixtures.mjs`, porque o projeto tablet é tela de
toque e ele cobriria botões), menos em `tests/instalar.spec.mjs`. O service worker também é bloqueado (`serviceWorkers: 'block'` em `playwright.config.mjs`), menos em
`tests/pwa.spec.mjs`, porque o que ele busca não passa pelas rotas falsas da página.

### Afinador pelo microfone (`js/afinador.js`)

1. O botão "Afinador" (`#afBtn`, diapasão no cabeçalho; no celular só o ícone) abre o diálogo `#afin` e pausa a
   música ou a tab que estiver tocando (o som da caixa confundiria o afinador).
2. Só então pede o microfone (`getUserMedia`, sem cancelamento de eco, redução de ruído e ganho automático, que
   distorcem a nota). O `AudioContext` nasce dentro do clique, porque o Safari do iPhone exige um gesto.
3. Um `AnalyserNode` (4096 amostras) é lido a cada quadro da tela (~60 vezes por segundo); `detectar()` (`afinacao.js`)
   acha a frequência pela autocorrelação normalizada (McLeod). `suavizar()` segue a nota aos poucos e ignora variações
   bruscas de mais de 10 cents (2 gomos, `SALTO`), como o ataque da palheta; só vai para lá quando 6 leituras seguidas
   (~0,1 s, `CONFIRMA`) concordam, ou seja, a nota mudou de verdade, e `mola()` move a
   agulha como um ponteiro analógico (desliza, passa um pouquinho e assenta; sem `transition` no CSS). Os textos
   (nota, Hz, cents, aviso) mudam só ~10 vezes por segundo, para dar para ler. Com a nota acima de ~160 Hz a leitura
   usa só a metade mais nova das amostras, e a agulha responde mais rápido nas cordas agudas.
4. Instrumentos (`AFINACOES`): violão, violão 7 cordas (Dó grave), cavaquinho (D G B D), bandolim (G D A E) e
   "Qualquer nota" (cromático). A corda-alvo é a mais perto em cents; tocar num botão de corda trava nela
   (tocar de novo volta ao automático). Até ±2,5 cents conta como afinada (botão fica verde na sessão).
   O medidor vai de −50 a +50 cents em 21 gomos de 5 cents; o do meio (verde, ±2,5 cents) é o "afinado", e por isso
   o número de gomos é ímpar. Os gomos do meio até a agulha acendem: vermelhos quando a corda está alta, azuis quando
   está baixa (`acender`).
   Mensagens: "baixa, aperte um pouco", "alta, afrouxe um pouco" (passou de 50 cents: "bem mais").
5. "Lá 440 Hz" muda o Lá de referência (430 a 450). Instrumento e Lá ficam em `ce_afin`.
6. Enquanto o afinador está aberto e ouvindo, a tela não apaga nem escurece (Wake Lock, `telaAcesa`); solta ao fechar.
7. Fechar (×, Esc ou toque no fundo) para as trilhas do microfone e fecha o `AudioContext`; com o app em segundo
   plano o microfone também é solto e volta sozinho ao voltar.

### Dicionário de acordes (`js/dicionario.js`)

1. **Diálogo** (`#acor`, botão "Acordes" no cabeçalho): mostra o diagrama de cada acorde da cifra aberta. Dá para buscar
   ("am7" também vale) ou escolher nota e tipo; aí aparecem as notas do acorde e todas as posições. Com a cifra em texto
   aberta valem os acordes dela, no tom escolhido; senão, os da página do PDF; se o PDF não tem nenhum, os do `ce_texto:`.
2. **Na cifra**: todo elemento com `data-ac` abre a janelinha `#acPop`: os `<b>` da cifra em texto (`chordpro.js`) e as áreas
   por cima do PDF. Mouse: passar por cima abre (180 ms) e sair fecha; clicar deixa aberta. Toque: um toque abre, no acorde
   mais perto do dedo (até 18 px). Fecha com ×, Esc ou clique fora. No celular ela sobe da borda de baixo;
   no PC (mouse) ela é uns 20% menor que no tablet, para cobrir menos a cifra.
   Em Marcar, no Roteiro e nas anotações os acordes não abrem (`podeAbrir`), porque ali o toque é do compasso, da linha ou do desenho.
3. **Onde estão os acordes do PDF** (`acordes-na-pagina.js`): depois de desenhar as páginas, `lerCifra()` e `converter()`
   leem a cifra como em TEXTO, e `pontos` diz o lugar de cada acorde. Por isso vale também para cifra escaneada
   (a leitura da imagem fica em `p.lidos`, para não ser feita duas vezes). As áreas são em % da página e seguem zoom e giro.
   O PDF fica no tom original, então o diagrama dele também.
4. **Posições** (`diagramas.js`): não há tabela de acordes. `procurar()` testa as casas que a mão alcança e `avaliar()` dá
   pontos: menos dedos, sem pestana, perto do começo do braço e todas as notas valem mais. As formas que todo mundo usa no
   violão (`ABERTAS`, `MOVEIS`) ganham vantagem. A melhor vem primeiro; as outras, na ordem do braço, no máximo 6.
   - Pode faltar a quinta justa e, com mais notas que cordas, a tônica. A janelinha risca a nota que ficou de fora.
   - Violões: a nota mais grave é o baixo do acorde. Cavaquinho e bandolim ignoram o baixo e a tela avisa.
   - Leitura brasileira: C7+ = C7M, C° com sétima diminuta, C4 sem terça, C9 = nona acrescentada (com sétima é C7(9)).
   - As afinações são as do afinador (`AFINACOES`).

### Campo harmônico e graus (`js/campo-harmonico.js`)

1. **Diálogo** (`#campo`, botão "Campo" no cabeçalho): os 7 acordes do tom, com sétima ou em tríades. Tom menor mostra o
   natural e o harmônico (é dele que vem o V7). Tocar num acorde abre o dicionário por cima.
2. **Com cifra aberta** (`cifraNoTom()`, em `cifra-texto.js`): o tom é o dela, os acordes que ela usa ficam em destaque com a
   contagem, e embaixo vem a lista dos acordes dela com o grau. Valem as correções (`ce_texto:`); com o painel da cifra em texto
   aberto, o tom é o que está na tela. Sem cifra, serve para consultar qualquer tom.
3. **Escolher o tom** corrige o escrito ou calculado (`tom` em `ce_cifra:<nome>`, sempre no tom original do PDF, mesmo com a
   cifra transposta). "Voltar ao automático" apaga.
4. **Graus** (`grauDoAcorde`): contados pela escala maior da tônica (em Am, C é bIII). Fora da escala vale o bemol, menos no
   diminuto de passagem (#I°) e no #IV. O tipo do acorde fica como está escrito, e o baixo vira intervalo: C/E é I/3ª.
5. **Do campo ou de fora** (`analisar`): conta a terça, a quinta e a sétima; baixo, sexta e tensões não. "Prepara" só aparece
   quando o dominante ou o diminuto vem mesmo antes do acorde que ele puxa.

### Monitoramento de erros (Sentry)

`js/erros.js` manda para o Sentry (plano grátis) os erros que acontecem com quem usa o app publicado:

- **Ligado só com DSN**: `APP_SENTRY_DSN` no começo do arquivo (vazio = desligado, nada é baixado). No localhost só
  liga com um DSN próprio em `ce_sentry_dsn`, para erros de desenvolvimento e dos testes não irem para o projeto do app.
- O SDK (só erros, sem gravação de tela nem desempenho) vem de `browser.sentry-cdn.com` com hash (`integrity`).
  Erros que acontecem antes de ele chegar ficam numa fila e são enviados quando ele carrega.
- **Erros soltos** de JavaScript e promessas recusadas vão sozinhos. **Falhas tratadas** (a pessoa já viu a
  mensagem na tela) vão por `avisarErro(onde, err, extra)`, com a etiqueta `onde`: `abrir-pdf`, `abrir-tab`, `ocr`,
  `drive-listar`, `drive-baixar`, `drive-pastas`, `youtube-carregar`, `youtube-busca`, `youtube-tocar` (menos os
  códigos 100/101/150, que são do vídeo), `premium-tocar`, `premium-player`, `spotify-login`, `playlist-listar`,
  `playlist-tocar`. Sem internet, `avisarErro` não envia (a falha é da conexão).
- Cada evento leva a versão publicada (`release` = `cifra-expert@<commit>`, lido do `?v=` do endereço do próprio
  `erros.js`), o ambiente (`producao`/`local`) e a etiqueta `instalado` (app instalado ou navegador).
- **Privacidade**: sem dados pessoais (`sendDefaultPii: false`); nome de arquivo, link e token não entram em
  `extra`; `code`, `access_token`, `refresh_token`, `token` e `key` são apagados dos endereços do evento e das
  trilhas (`limpar`). No máximo 20 envios por página aberta (`LIMITE`), porque um erro no laço de rolagem se
  repetiria a cada quadro e gastaria a cota do mês.
- Para mandar uma falha nova: `import { avisarErro } from './erros.js';` e chamar no `catch`, sem nada pessoal.

### Métricas de uso (`js/metricas.js`)

`contar(evento, detalhe)` soma 1 num total do dia, na tabela `metricas` do Supabase, pela função `contar` do `esquema.sql`.

| Evento | Detalhes | Quando |
| --- | --- | --- |
| `app` | `computador`, `tablet`, `celular` | uma vez por dia em cada aparelho (`ce_dia`) |
| `cifra` | `pdf`, `tab`, `exemplo` | cifra aberta |
| `musica` | `yt`, `prem`, `link`, `file` | a música tocou 5 s com a cifra aberta |
| `roteiro` | `partitura`, `letra` | Roteiro ligado, uma vez por cifra aberta |

- **Ver os números**: no painel do Supabase, Table Editor → `metricas`. A chave pública do app não lê a tabela.
- **Ninguém é identificado**: não vai nome de cifra ou de música, nem a sessão da conta, nem código do aparelho.
- **Não conta**: antes do aceite dos termos, com a contagem desligada em `privacidade.html` (`ce_metricas`), com o Global Privacy
  Control do navegador, sem internet e no localhost (só com `ce_supa`).
- **Limite**: a chave é pública, então alguém mal-intencionado pode inflar os totais. A lista fechada de eventos impede guardar outra coisa.
- **Evento novo** entra em quatro lugares: a chamada, a lista da função `contar` (rodar o `esquema.sql` de novo), a política e esta tabela.

### Privacidade, termos e Sobre

As três páginas ficam na raiz do site e abrem em outra aba, para não parar a música. Os links estão na tela inicial, no menu de abrir
(`#pickMenu`), nas boas-vindas e na janela da conta, porque as regras do YouTube e do Spotify pedem a política à mão antes do uso.

- **Aceite**: quem chega aceita ao fechar as boas-vindas; quem já usava vê `#termosAviso` uma vez. A versão aceita fica em `ce_termos`.
- **Mudança importante no texto**: trocar a data nas páginas e a `VERSAO` em `termos.js` (e o texto do aviso), para todos verem de novo.
- **A política descreve o que o código faz.** Serviço novo, dado novo guardado ou enviado, ou permissão nova muda a `privacidade.html` no mesmo PR.
- **Trechos obrigatórios**: a lista de condições do Spotify em `termos.html` e os links do Google e do YouTube em `privacidade.html`
  são exigidos pelas regras deles.
- **Contato**: por escolha do dono, é a página de issues do GitHub, sem e-mail. Como ela é pública, os textos pedem para não escrever dados pessoais.

### Tela acesa enquanto a música toca

Com cifra aberta e música tocando, o `app.js` pede o Wake Lock da tela (`navigator.wakeLock`) e solta na
pausa, para o celular não apagar a tela no meio da música. O laço que confere isso roda a cada 1 s e pede de
novo quando a aba volta para a tela (o navegador solta sozinho ao esconder). Sem suporte, não faz nada.

### Atalhos de teclado do player

O Esc fecha primeiro o menu aberto (andamento, "+", ⋮, relógio, trilhas da tab) e só depois sai do que está por baixo: Marcar, Roteiro,
anotações e modo estudo.

Espaço toca/pausa, ← → pulam 10 s, ↑ ↓ mudam o volume em 5%, em qualquer aba de música (o Link Spotify não tem volume).

- **Com uma cifra aberta** (no PDF ou em texto), Espaço e ← → valem em qualquer lugar da tela, sem precisar clicar na coluna
  da música (`keyCifra`). ↑ ↓ continuam rolando a cifra, e só mudam o volume depois de um clique na coluna da música ou no
  menu do modo estudo. Para rolar uma página inteira: Page Up e Page Down.
- **Exceções**: escrevendo num campo as teclas são do campo; num controle deslizante e na divisória das colunas as setas são
  deles; e num botão que recebeu o foco pelo teclado (Tab) o espaço aciona o botão (`focoTeclado`). Depois de um clique, não: o
  espaço toca a música em vez de repetir o clique.
- **Com uma tab aberta**, um clique fora da coluna da música deixa as teclas com os atalhos da tab (passo 9 das tabs).
- **Só com o metrônomo**, o espaço liga e para o metrônomo.

Com um diálogo aberto (o afinador, por exemplo) os atalhos do player e da tab ficam desligados: as teclas são do diálogo.
Ver o comentário antes de `keyArea` em `app.js`.

### Voltar 10 segundos

Botão com o mesmo desenho (`.volta`) em cada player: Spotify Premium (`#pBack`), Áudio (`#fBack`), YouTube (`#yBack`, embaixo
do vídeo), Link Spotify (`#eBack`, embaixo do player oficial) e no menu do modo estudo (`#zBack`, ao lado do tocar, porque no
celular o player fica fora da tela enquanto se estuda). Os do YouTube e do Link só aparecem com música carregada e nunca por
cima do player (regras dos serviços). O `#zBack` some com o som da própria tab ou com o metrônomo ligado.
Com esse menu aberto o Sair mostra só o ícone (menos no celular de 386 a 520 px), para o botão novo não criar mais uma linha.
Todos, e as setas ← →, passam por `pular(ms)` em `app.js`: toques seguidos se somam mesmo antes de o player avisar a posição nova.

### Trecho A–B

O laço de 50 ms em `app.js` volta para A quando a música passa de B, ou 0,3 s antes do fim dela se B estiver no fim
(depois do fim o player para e o trecho não repetiria). O `ended` do MP3 cobre a aba escondida, em que o laço fica lento.

No Treino (`.study`), o primeiro toque em **Início** ou **Fim** marca o ponto (`lpMarcar`). Com o ponto já marcado, o toque
abre os ajustes dele (`#lpAj`): meio segundo antes ou depois, "Marcar aqui" e "Limpar".
Na aba do YouTube com vídeo aberto, `treinoLugar()` põe o Treino logo abaixo do vídeo, antes dos resultados; nas outras abas
ele volta ao fim da coluna. O vídeo não muda de lugar, porque mover o iframe o recarregaria.

### Boas-vindas e login do Spotify

No fim do `app.js`, um bloco assíncrono trata a volta do login do Spotify (`?code=` na URL), escolhe a aba
inicial (`ce_tab`, `ce_premium`) e abre as boas-vindas no primeiro acesso (`ce_welcome`). Elas cabem em uma tela: a cifra de
exemplo, a pergunta do Spotify Premium e onde estão as cifras (arquivo, pasta ou Google Drive).

O token vence a cada hora e `token()` (`spotify-premium.js`) o renova; pedidos ao mesmo tempo esperam a mesma renovação
(`renovando`). Se o Spotify responder `invalid_grant`, a sessão acabou: `spFim()` apaga o token e mostra de novo o botão
de entrar, com o motivo. Falha de internet não desconecta ninguém. Abrir uma cifra na aba Premium sem ter entrado mostra
em `#premMsg` o que falta.

## Rolagem automática: tempo → posição na cifra

O laço `frame()` (`requestAnimationFrame`) pega `cur().pos()` e converte em posição na cifra usando um de
três modelos, nesta prioridade:

| Tipo de cifra | Modelo | Como o tempo vira posição |
| --- | --- | --- |
| **Partitura** (`isScore()`: pautas com 4+ compassos na ordem) | `scoreMap(dur)` em `tempo.js` | tempo → `k` = compasso nº k da ordem de execução (com fração). Com BPM, anda um compasso a cada `D` ms a partir da marca mais recente; sem BPM, reparte a duração da música pelos compassos tocados, entortado pelas marcas `{ t, mi }` |
| **Cifra com letra e Roteiro da letra** (`lineOn()`) | `lineMap(dur)` em `roteiro-letra.js` | tempo → linha nº k da ordem do Roteiro da letra, usando letra sincronizada e marcas `{ t, li }` |
| **Qualquer outra** | `timeMap(dur)` em `tempo.js` | pontos `{ t, pf }`: a letra sincronizada alinhada (LRCLIB), ou uma reta do início ao fim (se a cifra termina em desenhos de acordes, o fim é onde eles começam); as marcas `{ t, pf }` entortam esses pontos |

A partitura mostra o quadro do compasso (`mbox`) com uma barrinha de progresso; as outras, a
linha-cursor. A rolagem pausa por 3–4 s quando o usuário rola à mão (`holdUntil`) e continua seguindo por
1,5 s depois de um salto ou de uma pausa (`follow`). Com a cifra em texto aberta, quem rola é ela (ver
[Cifra em texto](#cifra-em-texto-jscifra-textojs)).

**BPM** (`tempoNow` em `tempo.js`), nesta ordem: o do usuário (digitado ou "Toque"), o escrito na
partitura, o medido no MP3, o da base pública do Deezer; meio ou dobro são corrigidos pela duração
(só na partitura, que tem o número de compassos).

## Leitura da cifra e da partitura

Tudo em `js/partitura.js`, a partir do PDF já aberto:

- `readRows(tok)`: texto de cada página agrupado em linhas (`S.rows`); páginas sem texto passam por OCR
  (Tesseract, resultado guardado em `ce_ocr:`); separa as linhas de letra (`S.lyric`) das de acordes.
  As linhas que são só desenhos de acordes levam `diagrama: true` (`linhas-de-diagrama.js`): uma linha de nomes de acordes com
  pelo menos três números de dedo embaixo deles. As fileiras com menos números (a pestana é um traço, não texto) são
  reconhecidas pela letra (fonte e tamanho), se ela só aparece nos desenhos. Uma cifra só com desenhos sem número não é reconhecida.
  Página com pouco texto que tem esses desenhos não passa por OCR.
- `findStaves(canvas)`: acha pautas (5 linhas), barras de compasso, barras de ritornelo e a fórmula de
  compasso desenhada, direto nos pixels da página.
  Duas pautas ligadas pelas mesmas barras (piano) contam como um sistema só (`bot2`, `junto`).
- `scoreModel()`: junta as pautas em compassos (`M[]`, com id `página.pauta.n`), aplica os sinais lidos
  (ritornelos, casas 1./2., "2x", D.C., D.S., Segno, Coda, Fine) e as edições do usuário (`S.edits`), e
  calcula `order`: a lista de compassos na ordem em que são tocados.

## O que fica guardado no navegador

Toda leitura e escrita de localStorage passa por `store` (`util.js`). Chaves terminadas em `:` são por
cifra (`<prefixo><nome do PDF>`).

### localStorage: preferências

| Chave | Valor |
| --- | --- |
| `ce_tab` | última aba de música (`yt`, `prem`, `link`) |
| `ce_premium` | resposta das boas-vindas: `sim` / `nao` (sem Premium o YouTube é o padrão) |
| `ce_welcome` | boas-vindas já vistas |
| `ce_ytmig` | migração única para o YouTube de quem tinha respondido "não tenho Premium" antes da aba existir |
| `ce_termos` | versão dos termos que a pessoa aceitou (data) |
| `ce_metricas` | `off` = contagem de uso desligada neste navegador |
| `ce_dia` | dia da última abertura contada nas métricas (`AAAA-MM-DD`) |
| `ce_help` | `off` = ajuda fixa do canto fechada |
| `ce_instalar` | convite para instalar: `ok` = instalado (não mostra mais); um número = data do "Agora não" (volta depois de 30 dias) |
| `ce_side`, `ce_sw`, `ce_mw` | barra lateral aberta; largura da barra lateral e da coluna da música |
| `ce_zoom2`, `ce_thumbs`, `ce_scroll`, `ce_rate` | zoom padrão, miniaturas, rolagem automática ligada, velocidade padrão |
| `ce_letra` | tamanho da letra da cifra em texto, em % (70 a 250; sem ela, 100). Não vai para a nuvem: cada tela pede um tamanho |
| `ce_vol`, `ce_mute` | volume do Spotify Premium |
| `ce_yvol`, `ce_ymute` | volume do YouTube |
| `ce_fvol` | volume do Áudio (MP3) |
| `ce_tabvol` | volume geral das tabs no som do arquivo (0 a 100) |
| `ce_link`, `ce_ytlast` | último link da aba Link Spotify e último vídeo do YouTube, só o id (voltam ao abrir a aba) |
| `ce_tok` | token do Spotify Premium: `{ a: access, r: refresh, x: expira em }` |
| `ce_cid`, `ce_gcid`, `ce_ytkey` | IDs/chave próprios do usuário ("Usar meu próprio…"); sem eles valem os do app |
| `ce_gdir` | pasta do Google Drive escolhida (`{ id, name }`) |
| `ce_afin` | afinador: `{ inst, la }` (instrumento escolhido e Lá de referência em Hz) |
| `ce_entrada` | `1` = contagem de entrada das tabs ligada |
| `ce_acordes` | dicionário de acordes: `{ inst }` (instrumento escolhido; sem ele vale o do afinador) |
| `ce_ocultas` | caminhos (`Pasta/Sub/arquivo.pdf`) das cifras do Drive tiradas da árvore, ver [Árvore de cifras](#árvore-de-cifras) |
| `ce_pasta:<chave>` | pasta para onde a cifra foi movida na árvore, sem a raiz (`Cavaquinho/Tonalidade de G`; vazio = fora das pastas). `<chave>` é a do store `up`, ou `drive:` + o caminho de origem. Uma por cifra, para mudanças feitas em dois aparelhos se somarem. Não sai com "Esquecer" |
| `ce_conta` | sessão da conta na nuvem: `{ a: access, r: refresh, x: expira em, email, id }` |
| `ce_nuvem_uid`, `ce_nuvem_at`, `ce_nuvem_up`, `ce_nuvem_fila`, `ce_nuvem_quando` | nuvem: de qual conta é o estado abaixo, cursor (hora do servidor da última linha puxada), cifras enviadas que a nuvem tem (`{ nome: at }`), chaves mudadas aqui ainda não enviadas, hora da última sincronização |
| `ce_entrando` | login na nuvem pedido neste navegador: `{ at, email }` (vale 1 h; some quando o login volta) |
| `ce_supa` | `{ url, key }` de outro projeto Supabase (usado nos testes) |
| `ce_ytq:<busca>` | cache das buscas no YouTube (a Data API tem cota diária): `{ at, list }`, vale 29 dias e é apagado ao abrir o app |
| `ce_sentry_dsn` | DSN do Sentry de outro projeto, no lugar do `APP_SENTRY_DSN` (para testar o monitoramento de erros no localhost) |

### localStorage: por cifra

| Prefixo | Valor |
| --- | --- |
| `ce_cifra:` | memória por cifra (`memoria.js`): `{ musicas: { yt, prem, link, file }, rate, zoom, rot, lp, tom }` (`tom` = o escolhido no Campo harmônico); nas tabs também `faixa: { i, nome }`, `metro`, `trecho: [tick início, tick fim]`, `som: 'musica'`, `sinc: [marcas de sincronia]` `mudas: [índices das trilhas silenciadas]`, só quando diferem do arquivo, e `vols: { índice da trilha: volume em % }`, só as fora de 100% (zoom em %) |
| `ce_marks:` | marcas de sincronia (`S.marks`) |
| `ce_score:` | Roteiro da partitura (`S.edits`) |
| `ce_lscore:` | Roteiro da letra (`S.ledits`): `{ L<n>: { ignore, jump, fine }, reps: [{ a: 'L<n>', b: 'L<n>', n, dentro, depois }] }` (primeira linha, última linha, vezes e, se houver, as repetições dentro e depois dela); `jump` é o `<n>` da linha de destino + 1. O formato antigo (`repStart`, `repEnd`, `times` na linha) é convertido ao abrir por `migrar()` |
| `ce_bpm:`, `ce_sig:` | BPM e fórmula de compasso digitados |
| `ce_texto:` | cifra em texto com as correções da pessoa (ChordPro); só existe quando difere do que o conversor faz sozinho |
| `ce_tom:` | quantos semitons a cifra em texto subiu (`2`) ou desceu (`-1`); no tom original não existe |
| `ce_anot:` | anotações por cima da cifra: `{ v: [anotações], x: [ids apagados] }`; o formato de cada uma está no começo de `js/tracos.js` |
| `ce_ocr:` | texto lido por OCR (não é apagado por "Esquecer": é só um atalho) |

Em `musicas`, `yt`, `prem` e `link` guardam só o `id`/`uri` (e `meta` quando o título e o artista saíram da própria cifra):
ver [Regras de uso dos serviços](#regras-de-uso-dos-serviços).

Uma chave nova por cifra que deve ser apagada por "Esquecer" entra em `CHAVES` (`memoria.js`) e no `resumo()`.

### sessionStorage, IndexedDB e Cache Storage

| Onde | O quê |
| --- | --- |
| sessionStorage `ce_ver` | `code_verifier` do login PKCE do Spotify, durante o redirecionamento |
| sessionStorage `ce_gtok` | token do Google Drive (dura ~1 h; some ao fechar a aba) |
| IndexedDB `cifra-expert` (v2), store `up` | cifras enviadas: `{ name, blob, at }`. `name` é a chave: nome do arquivo (PDF ou tab avulsa) ou `Pasta/Sub/arquivo` (pasta enviada, com os MP3 dela) |
| IndexedDB `cifra-expert` (v2), store `tree` | a árvore de cifras guardada (chave `cur`), ver [Árvore de cifras](#árvore-de-cifras) |
| Cache Storage `cifra-expert-<n>` | arquivos do app, pdf.js e alphaTab guardados pelo service worker, ver [App instalável](#app-instalável-pwa) |

## Serviços externos

| Serviço | Para quê | Onde |
| --- | --- | --- |
| pdf.js 3.11.174 (cdnjs) | ler e desenhar o PDF (também guardado pelo service worker para uso sem internet) | `pdfjs()` em `app.js`, `sw.js` |
| Tesseract.js 5 (jsDelivr) | OCR de cifras escaneadas | `partitura.js` |
| alphaTab 1.9.0 (jsDelivr, licença MPL-2.0) | ler, desenhar e tocar tabs do Guitar Pro e MusicXML; fonte das notas (Bravura) e soundfont vêm do mesmo endereço, e o service worker guarda tudo para uso sem internet | `tab.js`, `sw.js` |
| YouTube IFrame API + Data API v3 | tocar e buscar vídeos (chave `APP_YT_KEY`, restrita ao domínio do site) | `youtube.js` |
| Spotify Web API, Web Playback SDK, login PKCE | aba Premium e playlists (ID `APP_SPOTIFY_CID`) | `spotify-premium.js`, playlist em `app.js` |
| Spotify iFrame API + oEmbed (`open.spotify.com/oembed`) | aba Link Spotify: tocar (só tocar, pausar e pular; sem volume nem troca de música) e nome da faixa (o oEmbed não traz o artista) | `spotify-link.js` |
| Google Identity Services + Drive API v3 (`drive.readonly`) | pasta de cifras no Drive (ID `APP_GOOGLE_CID`) | `drive.js` |
| LRCLIB | letra sincronizada | `letra.js` |
| Deezer (JSONP) | BPM público da música | `audio.js` |
| Supabase (Auth, PostgREST e Storage, por `fetch`) | conta (Google ou link por e-mail) e nuvem: tabela `dados` e bucket `cifras`, com regras por usuário em `supabase/esquema.sql`; totais de uso na tabela `metricas` | `nuvem.js`, `metricas.js` |
| Google Fonts | fonte Schibsted Grotesk | `index.html` |
| Sentry (SDK 11.27.0 de `browser.sentry-cdn.com`, envio para `*.ingest.sentry.io`) | monitoramento de erros do app publicado (DSN `APP_SENTRY_DSN`) | `erros.js` |

Os IDs públicos do Spotify e do Google, a chave do YouTube e o DSN do Sentry não são segredo (são de cliente web);
o usuário pode trocar pelos seus em "Usar meu próprio…". A chave "publishable" (anon) do Supabase também é pública:
quem protege os dados são as regras de acesso (Row Level Security) do `esquema.sql`. A chave secreta (`service_role`)
nunca entra no app.

### Segurança

- **PDF**: o pdf.js 3.11.174 tem uma falha conhecida (CVE-2024-4367) em que um PDF malicioso roda código na página. O
  `openPdf()` passa `isEvalSupported: false`, que fecha a falha. Não tire enquanto a versão for menor que 4.2.67.
- **Política de conteúdo (CSP)**: a `<meta>` no começo do `index.html` proíbe script dentro da página
  (`<script>` com código, `onclick=`, `onerror=`). O `eval` continua liberado porque a iFrame API do Spotify usa. Todo código fica em `js/`; scripts de fora só por `https:`.
- **Hash (`integrity`)** nos scripts principais do pdf.js, alphaTab, Tesseract e Sentry: trocar a versão exige trocar o hash,
  senão o navegador recusa o arquivo. Os scripts do Spotify, YouTube e Google mudam sozinhos e não podem ter hash.
- **Texto de fora no `innerHTML`** (nome de arquivo, título de música, erro) sempre passa por `esc()`.
- **Login na nuvem**: ver [Conta e nuvem](#conta-e-nuvem-jsnuvemjs) (`ce_entrando`).

### Regras de uso dos serviços

O que o app precisa manter para cumprir as regras das APIs (conferidas em dezembro de 2026):

- **YouTube** ([regras](https://developers.google.com/youtube/terms/developer-policies)): dado da API guardado por no
  máximo 30 dias (`ytCache` e `ytCacheLimpar` em `youtube.js`, `semDadosDaApi` em `memoria.js`); vídeo com pelo menos
  200 × 200 px, sem nada por cima e à vista enquanto toca; marca do YouTube com link (`#yLogo`) e links dos termos e da privacidade na aba.
- **Player do Link Spotify** ([termos](https://developer.spotify.com/documentation/embeds/terms)): inteiro, sem nada por
  cima e nunca escondido enquanto toca.
- **Spotify** ([regras](https://developer.spotify.com/policy)): marca e link de volta junto de nome e capa (`.spLogo`,
  `spAbrir`), capa sem corte nem nada por cima, nome de faixa não fica guardado, só as permissões que o app usa em `SCOPES`.
- **Visual diferente do Spotify** (regra VI): o app usa a paleta azul do dono, nas variáveis do começo de `css/app.css`
  (`--acc` destaque, `--acl` linhas e ícones sobre o fundo do tema, `--acp` por cima do papel, `--side…` painel do player),
  e o ícone sai de `icones/gerar.mjs` com as mesmas cores. Os verdes do Spotify (`#1ed760`, `#1db954`) não entram; o
  "afinada" do afinador é outro verde (`#14a44d`), porque lá o azul já quer dizer corda baixa.
- **Risco aceito pelo dono do app (dezembro de 2026):** a cifra rola junto com o Spotify, embora a regra III.6 proíba
  sincronizar gravações com mídia visual.
- Nome de música vindo do YouTube ou do Spotify nunca vai para o localStorage nem para a nuvem: no "Esquecer" ele aparece
  só se a música carregou nesta visita (`lembrarTitulo`). `limparDadosDaApi` apaga, ao abrir, o que versões antigas guardaram.
- As marcas ficam em `icones/` (`spotify-logo.svg`, `spotify-icone.svg`, `youtube-logo.svg`), só redimensionadas.

## Testes e publicação

- `npm run test:unit`: testes de Node em `tests/unit/` para as funções puras (`nomes.js`, `memoria.js`, `afinacao.js`, `nuvem.js`, `repeticoes.js`, `pastas.js`).
- `npm run test:e2e`: Playwright em `tests/*.spec.mjs`, sem internet: `tests/fixtures.mjs` troca pdf.js e alphaTab
  pelos pacotes npm e simula YouTube, Spotify, Google, Deezer e LRCLIB (e o Sentry, em `erros.spec.mjs`).
- O que cada arquivo de teste cobre está em `tests/LEIA-ME.md`.
- O workflow `.github/workflows/testes-e-publicacao.yml` roda tudo em cada push e PR; na `main`, só
  publica no GitHub Pages se os testes passarem. Na publicação ele acrescenta `?v=<commit>` aos caminhos de
  js/css e aos imports, para o navegador não misturar arquivos de versões diferentes.
  Ele espera 15 s antes de publicar e, se falhar, tenta mais uma vez: o GitHub demora a listar o pacote recém-enviado.
  Testes, ferramentas e arquivos `.md` (como este) não vão para o site.

## Convenções do código

- **Português** em nomes novos, comentários, textos da interface e mensagens de commit/PR.
- Comentários em bloco `/* … */` acima do trecho explicam o **porquê** e as regras de negócio; o quê é
  evidente pelo código não precisa de comentário. Cada módulo começa com uma linha `//` dizendo o que ele faz.
- Seções grandes de um arquivo começam com `/* ---------- Título ---------- */`.
- **Imports com aspas simples e caminho relativo** (`import { x } from './nomes.js';`): o workflow de
  publicação depende desse formato para acrescentar `?v=`.
- IDs de elementos do HTML são curtos e acessados com `$('id')`; o prefixo indica a área
  (`y…` YouTube, `p…` Premium, `e…` Link/embed, `f…` Áudio MP3, `pl…` playlist, `lp…` loop A–B,
  `rot…` barra do Roteiro da letra, `metro…` metrônomo, `entrada…` contagem de entrada, `z…` modo estudo, `w…` boas-vindas, `mem…` memória, `gd…`/`drive…` Google Drive, `pick…` menu "Abrir").
- Trabalho assíncrono que depende da cifra aberta guarda o `tok` (ou o próprio `S`) e confere antes de
  escrever, porque o usuário pode abrir outra cifra no meio.
- Tudo o que for guardado por cifra usa o nome do arquivo como chave, igual às chaves que já existem.
- Elemento que o JS esconde com o atributo `hidden` e que tem `display` no CSS precisa de uma regra
  `[hidden]{display:none}` (ex.: `.res[hidden]`), senão o `display` do CSS vence e ele continua na tela.

## Como manter esta documentação

A cada PR, antes de abrir, confira:

- [ ] Função nova ou mudada para o usuário: o fluxo dela está em [Fluxos principais](#fluxos-principais)?
- [ ] Módulo novo, renomeado ou com outra responsabilidade: tabela de [Módulos](#módulos-javascript)
      (e `tests/LEIA-ME.md` se ganhou testes).
- [ ] Chave nova no localStorage, sessionStorage ou IndexedDB: tabela de
      [O que fica guardado](#o-que-fica-guardado-no-navegador).
- [ ] Serviço externo novo: tabela de [Serviços externos](#serviços-externos).
- [ ] Serviço novo, permissão nova ou dado novo guardado ou enviado: `privacidade.html`.
- [ ] Arquivo novo que o app carrega de outro site e precisa funcionar sem internet: `sw.js` e
      [App instalável](#app-instalável-pwa).
- [ ] Trecho com regra que não é óbvia pelo código: comentário curto em cima dele, dizendo o porquê.
