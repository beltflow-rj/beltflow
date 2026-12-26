// O service worker que se desliga (docs/OPERATIONS.md, seção 12). Não é usado no dia a dia: se o public/sw.js um dia
// prender as páginas, este arquivo vai para o lugar dele, com o mesmo nome. Cada aparelho o recebe na próxima vez que
// abrir uma página, e o registro some sozinho. Apagar o public/sw.js não serve: quem já instalou continuaria com o velho.
//
// Sem "fetch": assim que ele assume, as páginas vão direto à internet. Não recarrega nada: uma chamada aberta, com
// marcação por salvar, não pode perder a tela.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.registration.unregister()));
