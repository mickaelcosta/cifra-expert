# Instruções para quem mexe neste repositório

- Leia `DOCUMENTACAO.md` antes de mudar o código: ele tem o mapa dos módulos, o estado compartilhado
  (`S`, `cur()`), os fluxos e o que fica guardado no navegador.
- **Toda mudança atualiza a documentação no mesmo PR**: `DOCUMENTACAO.md` (use a lista do fim do arquivo)
  e, se houver testes novos, `tests/LEIA-ME.md`. Regras que não são óbvias pelo código ganham um comentário
  curto em cima do trecho, dizendo o porquê.
- Escreva em português: comentários, textos da interface, commits e PRs.
- Imports sempre com aspas simples e caminho relativo (`from './x.js'`): a publicação depende disso.
- Rode `npm test` antes de abrir o PR (no container, o pdf.js e os serviços externos são simulados pelos testes).
