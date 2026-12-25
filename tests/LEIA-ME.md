# Desenvolvimento e testes

## Organização do código

O mapa dos módulos, o estado compartilhado, os fluxos e o que fica guardado no navegador estão em
[`DOCUMENTACAO.md`](../DOCUMENTACAO.md), na raiz do repositório.

## Testes

Os testes de ponta a ponta usam o Playwright num Chromium e não acessam a internet: o pdf.js vem do pacote npm `pdfjs-dist` e o alphaTab do `@coderline/alphatab` (mesmas versões do app) e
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
| `abas.spec.mjs` | trocar de aba com a cifra aberta busca a música lá também e cada aba guarda a sua (cifra aberta por “Abrir PDF”, arrastada e enviada pelo app), com um Spotify Premium falso; e “Esconder lista” esconde as playlists do Premium |
| `arrastar.spec.mjs` | PDF solto na tela ou aberto por “Abrir PDF” entra na árvore (“Enviadas pelo app”), sem duplicar, e continua lá ao recarregar |
| `mover.spec.mjs` | mover cifra de pasta: arrastar com o mouse e com o dedo, menu e lista de pastas, Esc, nome repetido, cifra aberta, reenviar e excluir a pasta, cifra do Google Drive |
| `excluir.spec.mjs` | excluir cifra da árvore: lixeira, menu da linha e Delete, confirmação, a cifra aberta fecha ao ser excluída, apagar de vez as enviadas pelo app (com ou sem a memória), a cifra de uma pasta enviada, ocultar e “Mostrar” as do Google Drive |
| `pastas.spec.mjs` | pasta de cifras enviada: continua ao recarregar (com subpastas e o MP3 de mesmo nome), várias pastas juntas, excluir a pasta inteira, aviso quando não cabe no navegador |
| `pareamento.spec.mjs` | YouTube acha a música da cifra, pasta de músicas (MP3) ↔ cifra, Link Spotify (link aceito/recusado e o player oficial à vista, com uma iFrame API falsa) |
| `rolagem.spec.mjs` | rolagem automática, liga/desliga, BPM, “Toque”, Marcar |
| `metronomo.spec.mjs` | metrônomo das cifras em PDF: tempo entre os cliques, tempo forte, velocidade, clicar num compasso ou linha, cifra com letra, sem BPM, e a cifra que toca na hora, sem contagem |
| `roteiro.spec.mjs` | compassos numerados, ordem com ritornelos e casas, ajuste à mão |
| `roteiro-letra.spec.mjs` | Roteiro das cifras com letra: várias repetições (início, fim, vezes), uma dentro ou depois da outra, guardadas ao reabrir, formato antigo convertido, Marcar dentro do Roteiro, a barra no modo estudo, voltas que a letra sincronizada não tem, diagramas de acordes que não contam como linhas (nem mudam o que já estava guardado). A cifra é um PDF feito na hora (`pdfDeTexto` de `fixtures.mjs`) |
| `cifra-texto.spec.mjs` | cifra em texto: converter cifra com letra, partitura e grade escaneada, corrigir e reabrir, avisos de digitação, mudar o tom, rolar com a música (compasso e linha em destaque), desfazer correções, baixar em ChordPro, PDF sem acordes, “Esquecer”, tamanho da letra, imprimir no tom escolhido e o aviso de PDF em outro tom. A grade escaneada é desenhada na hora por `grade-em-imagem.mjs` |
| `anotacoes.spec.mjs` | anotações por cima da cifra: caneta, marca-texto, texto (mudar e mover), borracha, desfazer, reabrir, “Esquecer”, zoom e giro, um e dois dedos, caneta do tablet com a mão apoiada, o dedo que desenha num navegador que ignora o `touch-action` (Safari do iPad), as barras de rolagem de arrastar, rolagem parada enquanto se anota, trocar de cifra no meio de um texto e a barra em cada tamanho de tela |
| `dicionario.spec.mjs` | dicionário de acordes: acordes da cifra aberta, busca, nota e tipo, instrumento guardado; o diagrama na página do PDF e na cifra em texto ao passar o mouse, clicar e tocar (tablet e celular), trocar a posição, Esc, página girada e Marcar, que continua com o clique; a janelinha menor só no PC |
| `campo.spec.mjs` | campo harmônico: consultar qualquer tom, tom e acordes da cifra aberta, os de fora do campo, tom escolhido guardado (também com a cifra transposta), cifra em graus, PDF sem acordes e a largura no celular |
| `estudo.spec.mjs` | modo estudo, atalhos de teclado (na coluna da música e na cifra, em PDF e em texto) e tela acesa enquanto a música toca |
| `voltar.spec.mjs` | botão "voltar 10 s" em cada player e no menu do modo estudo, toques seguidos que se somam, setas pelo mesmo caminho e o menu cabendo em celulares estreitos |
| `instalar.spec.mjs` | convite para instalar no celular/tablet: texto do iPhone e do Android, botão Instalar, “Agora não”, espera as boas-vindas |
| `pwa.spec.mjs` | app instalável: manifesto e ícones, abrir e ler um PDF sem internet, versão nova aparece na hora (o único com o service worker ligado) |
| `tabs.spec.mjs` | tabs do Guitar Pro e MusicXML: abrir por “Abrir arquivo”, pela pasta e arrastando, ícone na árvore, faixas, som do próprio arquivo, faixa e zoom lembrados, trocar entre PDF e tab, excluir a tab aberta, arquivo estragado. As tabs de teste ficam em `tests/tabs/` (geradas por `node tests/tabs/gerar.mjs`) |
| `tabs-estudo.spec.mjs` | estudar com as tabs: velocidade, metrônomo e trecho repetido guardados, modo estudo, “Com a música” seguindo o MP3 da pasta, com a tela rolando na ida e na volta do ritornelo, a gravação que continua depois do fim da tab, e “Marcar”, “Ver a tab”/“Ver a cifra” |
| `tabs-contagem.spec.mjs` | contagem de entrada das tabs: cliques no andamento, a hora em que o som entra, velocidade, desistir no meio, anacruse, “Com a música” pelas marcas de sincronia |
| `tabs-atalhos.spec.mjs` | atalhos da tab (espaço toca/para, setas mudam de compasso, teclas do player depois de clicar na coluna da música), um só botão de tocar no modo estudo, trilhas silenciadas e volumes (por trilha e geral, com ↑ e ↓) guardados, com a lista cabendo na tela do celular |
| `afinador.spec.mjs` | afinador: só pede o microfone ao abrir, acha a corda (violão, cavaquinho, bandolim, qualquer nota), baixa/alta/afinada, corda travada, Lá de referência guardado, microfone negado, pausa a música, escala de 21 gomos que acendem até a agulha, tela acesa enquanto aberto, e desliga o microfone ao fechar. O microfone é um oscilador falso (`getUserMedia` trocado no teste) |
| `erros.spec.mjs` | monitoramento de erros (Sentry): sem DSN nada é baixado; com DSN carrega o SDK, envia erro solto (até o de antes do SDK chegar) e falha tratada com a etiqueta `onde`, sem o nome do arquivo, tira `?code=` do endereço, para em 20 envios e não avisa sem internet. O SDK é um Sentry falso e o `integrity` do `<script>` é ignorado no teste |
| `nuvem.spec.mjs` | conta e nuvem com um Supabase falso (banco e arquivos em memória no processo do teste): sem entrar nada vai para a nuvem, entrar com Google leva o que já estava no navegador, um segundo aparelho (outro contexto, `prepararPagina` de `fixtures.mjs`) recebe a cifra e a memória, apagar lá apaga aqui, sair não apaga nada, link por e-mail, link de uma conta não pedida (pergunta antes), sessão recusada, correção da cifra em texto que chega com o painel aberto, pasta enviada em um aparelho chega ao outro (e reenviar só sobe o que mudou), download interrompido continua depois, arquivo recusado não segura os outros, apagar a conta (e nada apagado se o servidor não tiver a função) |
| `seguranca.spec.mjs` | barreiras de segurança: PDF aberto sem `eval` (CVE-2024-4367), hash nos scripts de CDN e a política de conteúdo (CSP) barrando script injetado |
| `memoria.spec.mjs` | a cifra reabre do jeito que ficou (velocidade, zoom, giro, A–B, vídeo do YouTube) e “Esquecer” |
| `regressoes.spec.mjs` | erros achados no teste geral do app: convite para enviar a cifra, PDF estragado, busca atrasada, música da cifra anterior, zoom que vazava, trecho A–B até o fim, lista de músicas, Roteiro com tudo ignorado, afinador por cima da tab, soltar vários PDFs, login do Google Drive vencido e sessão do Spotify encerrada. No segundo teste geral: anotar em cima de um acorde, Roteiro e Marcar com a cifra em texto aberta, desfazer correções num PDF sem acordes, navegador sem espaço, Esc nos menus, soltar várias pastas e tipo de arquivo que o app não abre |
| `telas.spec.mjs` | telas principais: boas-vindas, botões da tela inicial, tom em etiqueta na lista, Treino (marcar, ajustar, lugar no YouTube), botão do andamento, ajuda em uma linha e menu do modo estudo que se recolhe |
| `celular.spec.mjs` | celular em pé (390 e 360 px) e deitado: cabeçalho e barras em uma linha cada, ajuste do compasso inteiro na tela, menu do “+” por cima da lista de cifras, botões das barras do PDF, da tab e da busca dentro da tela e sem nada por cima, a lista de cifras que fecha ao abrir uma, excluir por ela, o menu do modo estudo com a cifra rolando, a cifra em texto rolando com os botões à mão em uma linha, a lista de ferramentas com nome e o menu que se recolhe ao anotar |
| `politicas.spec.mjs` | regras do YouTube e do Spotify: prazo dos dados guardados, marcas, links de volta, termos, player do Link Spotify, vídeo do YouTube preso na tela do celular e cores do app diferentes das do Spotify |
| `privacidade.spec.mjs` | páginas de privacidade, termos e Sobre (contato, links, trechos exigidos pelas regras, largura no celular), links no app, aceite dos termos e métricas de uso: o que é contado, uma vez por dia, sem a sessão da conta, desligar, nada antes do aceite |
| `unit/nomes.test.mjs` | pareamento por nome, busca sem acento, links e títulos do YouTube, tipos de arquivo da árvore (PDF/tab) e o par cifra ↔ tab (`parDe`) |
| `unit/acordes.test.mjs`, `unit/chordpro.test.mjs` | reconhecer e arrumar acordes; ler, escrever e mostrar a cifra em texto (ida e volta sem perda, avisos, sem HTML do texto) |
| `unit/diagramas.test.mjs` | dicionário de acordes: notas de cada tipo, formas conhecidas em cada instrumento e, para todas as notas e tipos, posições que cabem na mão, com o baixo certo e sem nota estranha |
| `unit/batidas.test.mjs` | cliques e tempo forte de cada fórmula de compasso |
| `unit/tracos.test.mjs` | anotações: ler o que foi guardado, ids apagados, simplificar o traço, borracha, página girada, quebra do texto |
| `unit/campo.test.mjs` | graus em tom maior e menor, acordes fora da escala, baixo, o campo de todos os tons (com diagrama para cada acorde) e o que é do campo, de fora ou prepara outro acorde |
| `unit/transpor.test.mjs` | mudança de tom: nome do tom de destino, # ou b, acordes fora da escala, baixo, o que não pode mudar no texto e o tom calculado pelos acordes |
| `unit/linhas-de-diagrama.test.mjs` | quais textos do PDF são desenhos de acordes (nomes, dedos, casa, só pestana) e quais são da música |
| `unit/guia-texto.test.mjs` | ligação entre o PDF e a cifra em texto, com linhas corrigidas, incluídas e apagadas |
| `unit/conversor.test.mjs`, `unit/leitor.test.mjs` | conversão de PDF para texto com cifras inventadas (letra, grade, escaneada, sinais desenhados, # e b do LilyPond) e a leitura de acordes numa imagem com as linhas da pauta por trás |
| `unit/afinacao.test.mjs` | afinador: notas, cents, corda mais perto e a detecção da frequência em sons de corda sintéticos (todas as cordas, 44,1 e 48 kHz, menos de 2 cents de erro), silêncio e ruído, a suavização das leituras (ignora saltos de mais de 10 cents) e a mola da agulha |
| `unit/repeticoes.test.mjs` | repetições do Roteiro da letra: ordem tocada (separadas, encaixadas, cruzadas, uma depois da outra, com pulo e fim), a árvore (criar, mudar, mover, apagar), a passagem do formato antigo e o tempo das voltas que a letra não tem (`darTempo`) |
| `unit/memoria.test.mjs` | memória por cifra: guardar, esquecer, resumo do que está guardado |
| `unit/pastas.test.mjs` | cifras movidas de pasta: caminho na árvore, nome repetido, lista de pastas e tom |
| `unit/nuvem.test.mjs` | nuvem: quais chaves sobem, a fila, como o que vem da nuvem entra no aparelho (e as anotações de dois aparelhos são juntadas), configuração do projeto |

No GitHub, o workflow `.github/workflows/testes-e-publicacao.yml` roda tudo a cada push e em cada PR.
Na `main`, o site só é publicado no GitHub Pages se os testes passarem.

O som das tabs roda num AudioWorklet, que o Playwright não intercepta: `fixtures.mjs` troca o `addModule` do
worklet por uma versão que busca o arquivo pela página (que passa pelas rotas) e o entrega como blob.
