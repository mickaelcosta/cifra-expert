# Cifra de demonstração

“Chorinho de Boas-Vindas” é uma composição original feita para o Cifra Expert.
A partitura, a cifra e o áudio são dedicados ao domínio público (CC0 1.0):
pode copiar, tocar, gravar e modificar sem pedir licença.

- `chorinho-de-boas-vindas.pdf`: partitura com cifra (melodia + acordes), 2/4, ♩ = 80.
- `chorinho-de-boas-vindas.mp3`: áudio sintetizado (flauta, violão de nylon e baixo) com o soundfont FluidR3_GM (licença MIT).
- `chorinho-de-boas-vindas.ly` e `gerar.py`: fonte do LilyPond e o script que o gera.

Para refazer: `python3 gerar.py && lilypond chorinho-de-boas-vindas.ly`
e depois
`fluidsynth -ni -F choro.wav FluidR3_GM.sf2 chorinho-de-boas-vindas.midi` e converta para MP3 com o ffmpeg.
