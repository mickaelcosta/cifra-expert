// Gera as tabs de teste (originais, feitas aqui; domínio público): node tests/tabs/gerar.mjs
// - exemplo.gp: Guitar Pro 7+, duas faixas (Cavaquinho e Baixo), escrita em alphaTex e exportada pelo alphaTab
// - exemplo.musicxml: o mesmo trecho do cavaquinho em MusicXML, escrito à mão (ver o arquivo)
import { writeFile } from 'node:fs/promises';
import * as at from '@coderline/alphatab';

const tex = `\\title "Tab de Teste" \\artist "Cifra Expert" \\tempo 100 .
\\track "Cavaquinho" \\tuning D5 B4 G4 D4
0.1.4 2.1.4 3.1.4 5.1.4 | 3.2.4 0.2.4 2.2.4 0.3.4 | 2.3.4 0.3.4 2.4.4 0.4.4 | (0.1 0.2 0.3 0.4).1
\\track "Baixo" \\tuning G2 D2 A1 E1
3.3.2 0.2.2 | 5.4.2 3.3.2 | 0.2.2 3.3.2 | 3.3.1`;

const settings = new at.Settings();
const imp = new at.importer.AlphaTexImporter();
imp.initFromString(tex, settings);
const score = imp.readScore();
await writeFile(new URL('./exemplo.gp', import.meta.url), new at.exporter.Gp7Exporter().export(score, settings));
console.log('exemplo.gp:', score.tracks.map(t => t.name).join(', '));
