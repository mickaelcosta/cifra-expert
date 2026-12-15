# Cifra Expert

App de navegador para estudar cifras e partituras com a música tocando junto: abra o PDF da cifra,
o app encontra a música (YouTube, Spotify ou um MP3 seu) e a cifra rola sozinha no ritmo da gravação.

**Usar:** https://mickaelcosta.github.io/cifra-expert/

**Instalar como app** (ícone próprio, tela cheia, abre sem internet): no Android, Chrome → menu ⋮ → *Instalar app*;
no iPhone/iPad, Safari → Compartilhar → *Adicionar à Tela de Início*.

**Desenvolver:** são arquivos estáticos, sem build.

```sh
npm install
npm start   # http://localhost:4173/
npm test    # unitários + ponta a ponta
```

- [DOCUMENTACAO.md](DOCUMENTACAO.md): como o código funciona (módulos, estado, fluxos, dados guardados, serviços).
- [tests/LEIA-ME.md](tests/LEIA-ME.md): os testes.
- [demo/LEIA-ME.md](demo/LEIA-ME.md): a cifra de exemplo.
