// App instalável (PWA): registra o service worker (sw.js), que guarda os arquivos do app no aparelho.
// Fica fora do app.js de propósito: se algo no app quebrar, a instalação e a atualização continuam funcionando.
if ('serviceWorker' in navigator) addEventListener('load', async () => {
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    /* na primeira visita os arquivos vieram antes do service worker existir: manda a lista para ele guardar */
    const urls = performance.getEntriesByType('resource').map(r => r.name).filter(u => u.startsWith(location.origin));
    (reg.active || navigator.serviceWorker.controller)?.postMessage({ tipo: 'guardar', urls });
  } catch (e) { console.warn('Cifra Expert: não foi possível ativar o modo app', e); }
});
