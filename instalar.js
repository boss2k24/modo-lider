/* Instalação na tela inicial (Windows, Android e iPhone) */
(() => {
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let ev = null;
const I = window.INSTALAR = {
  ios,
  ja: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  passos: ios
    ? ['Abra este endereço no Safari', 'Toque no botão Compartilhar (quadrado com a seta para cima)', 'Escolha “Adicionar à Tela de Início” e confirme']
    : /android/i.test(navigator.userAgent)
      ? ['Abra este endereço no Chrome', 'Toque nos três pontos no canto de cima', 'Escolha “Adicionar à tela inicial” ou “Instalar aplicativo”']
      : ['Abra este endereço no Chrome ou no Edge', 'Clique no ícone de instalar, no fim da barra de endereço', 'Confirme em “Instalar”'],
  // true = o navegador mostrou a janela de instalação; false = mostrar o passo a passo
  async pedir() { if (!ev) return false; ev.prompt(); await ev.userChoice; ev = null; return true; }
};
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; });
// app aberto há muito tempo em segundo plano: recarrega para pegar a versão nova
let off = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) off = Date.now();
  else if (off && Date.now() - off > 18e5 && !document.querySelector('.ov.on') && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName)) location.reload();
});
})();
