// Gera os ícones do app instalável (PWA) a partir de um desenho em SVG: node icones/gerar.mjs icones
// Usa o Chromium do Playwright (devDependency) para transformar o SVG em PNG.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const out = process.argv[2];
/* conteúdo num quadro de 512; escala s (1 = ocupa tudo, 0.8 = zona segura do maskable) */
const miolo = s => `<g transform="translate(256 256) scale(${s}) translate(-256 -256)">
  <g transform="rotate(-6 230 250)">
    <rect x="104" y="78" width="250" height="330" rx="22" fill="#f4f1ea"/>
    <g fill="#2b657b"><rect x="136" y="122" width="46" height="18" rx="6"/><rect x="232" y="122" width="34" height="18" rx="6"/></g>
    <g fill="#9a948a"><rect x="136" y="152" width="184" height="12" rx="6"/></g>
    <g fill="#2b657b"><rect x="136" y="196" width="34" height="18" rx="6"/><rect x="218" y="196" width="46" height="18" rx="6"/></g>
    <g fill="#9a948a"><rect x="136" y="226" width="160" height="12" rx="6"/></g>
    <g fill="#2b657b"><rect x="136" y="270" width="46" height="18" rx="6"/></g>
    <g fill="#9a948a"><rect x="136" y="300" width="120" height="12" rx="6"/></g>
  </g>
  <circle cx="352" cy="352" r="104" fill="#97cfe6" stroke="#071e26" stroke-width="14"/>
  <g fill="#071e26">
    <rect x="356" y="292" width="16" height="96" rx="3"/>
    <path d="M372 292 c18 6 40 18 40 46 c-8-16-22-22-40-22z"/>
    <ellipse cx="342" cy="390" rx="32" ry="24" transform="rotate(-20 342 390)"/>
  </g>
</g>`;
const svg = (fundo, s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${fundo}${miolo(s)}</svg>`;
const QUADRADO = '<rect width="512" height="512" fill="#071e26"/>';
const ARREDONDADO = '<rect width="512" height="512" rx="112" fill="#071e26"/>';
const icones = [
  ['icone-192.png', 192, svg(ARREDONDADO, 0.92)],
  ['icone-512.png', 512, svg(ARREDONDADO, 0.92)],
  ['icone-maskable-512.png', 512, svg(QUADRADO, 0.72)],
  ['apple-touch-icon.png', 180, svg(QUADRADO, 0.86)],
  ['favicon-32.png', 32, svg(ARREDONDADO, 1)]
];
writeFileSync(out + '/icone.svg', svg(ARREDONDADO, 0.92));
const b = await chromium.launch(); const p = await b.newPage();
for (const [nome, px, s] of icones) {
  await p.setViewportSize({ width: px, height: px });
  await p.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${px}px;height:${px}px}</style>${s}`);
  await p.screenshot({ path: out + '/' + nome, omitBackground: true });
}
await b.close();
