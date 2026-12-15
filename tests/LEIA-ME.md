# Testes de ponta a ponta

O app continua sendo só arquivos estáticos (sem build). Os testes usam o Playwright num Chromium
e não acessam a internet: o pdf.js vem do pacote npm `pdfjs-dist` (mesma versão do app) e
YouTube, Spotify, Google, Deezer e LRCLIB são trocados por versões falsas ou bloqueados
(veja `fixtures.mjs`).

```sh
npm install
npx playwright install chromium   # só na primeira vez
npm test                          # todos os testes, em tela de computador e de tablet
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

No GitHub, o workflow `.github/workflows/testes-e-publicacao.yml` roda tudo a cada push e em cada PR.
Na `main`, o site só é publicado no GitHub Pages se os testes passarem.
