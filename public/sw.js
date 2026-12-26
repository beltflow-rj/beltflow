// Sprint 20a — o aplicativo instalado, sem internet (docs/sprints/sprint-20/CONTRACT.md, seção 6).
//
// Regra (ADR-0003): NADA é guardado. Não há `caches` nem banco aqui: nem página, nem resposta, nem dado de aluno. Quando
// uma página não abre, a pessoa vê a tela abaixo, que está escrita neste arquivo. Só entra em página que se abre (GET de
// navegação): as gravações da chamada, os formulários e os arquivos passam direto, como se ele não existisse.
// Quem o liga é o aplicativo instalado (installed-app.tsx). No iPhone, cada aplicativo é separado do Safari, e a tela só
// existe nele. No Android e no computador, o aplicativo e o navegador são o mesmo Chrome: depois de instalado, uma aba
// comum sem internet também mostra esta tela, no lugar da do Chrome. Daqui não dá para saber qual dos dois pediu a página.
// Para desligar: docs/OPERATIONS.md, seção 12.
// As notificações da Sprint 20b entram aqui.

const OFFLINE_PAGE = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sem internet</title>
<style>
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #fff; color: #1a2230;
    font: 1rem/1.5 system-ui, sans-serif; }
  main { max-width: 22rem; padding: 2rem 1.5rem; text-align: center; }
  h1 { margin: 0 0 .5rem; font-size: 1.75rem; line-height: 1.15; letter-spacing: -.02em; }
  p { margin: 0 0 1.5rem; }
  a { display: inline-flex; min-height: 3rem; align-items: center; padding: 0 1.5rem; border-radius: 999px;
    background: #1b3a6b; color: #fff; font-weight: 700; text-decoration: none; }
  @media (prefers-color-scheme: dark) { body { background: #17181b; color: #f3f4f6; }
    a { background: #8fb3ee; color: #101828; } }
</style>
</head>
<body>
<main>
<h1>Sem internet</h1>
<p>Esta página precisa de conexão. Confira o Wi-Fi ou os dados do celular.</p>
<a href="">Tentar de novo</a>
</main>
</body>
</html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(OFFLINE_PAGE, {
          status: 503,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Content-Security-Policy":
              "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
          },
        }),
    ),
  );
});
