// Sprint 20a — o aplicativo instalado, sem internet (docs/sprints/sprint-20/CONTRACT.md, seção 6).
//
// Regra (ADR-0003): NADA é guardado. Não há `caches` nem banco aqui: nem página, nem resposta, nem dado de aluno. Quando
// uma página não abre, a pessoa vê a tela abaixo, que está escrita neste arquivo. Só entra em página que se abre (GET de
// navegação): as gravações da chamada, os formulários e os arquivos passam direto, como se ele não existisse.
// Quem o liga é o aplicativo instalado (installed-app.tsx). No iPhone, cada aplicativo é separado do Safari, e a tela só
// existe nele. No Android e no computador, o aplicativo e o navegador são o mesmo Chrome: depois de instalado, uma aba
// comum sem internet também mostra esta tela, no lugar da do Chrome. Daqui não dá para saber qual dos dois pediu a página.
// Para desligar: docs/OPERATIONS.md, seção 12.
// Sprint 20b: mostra os avisos e abre a tela deles (docs/sprints/sprint-20/CONTRACT_20B.md, seção 3). O aviso também não é
// guardado: chega, aparece e acaba.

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

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    notice = event.data?.json() ?? {};
  } catch {
    // Mensagem estragada: mostra o texto geral. Sem nada na tela, o iPhone tira a permissão.
  }
  const { title, body, url, tag } = notice;
  // O ícone da academia, que o Android mostra ao lado do texto. O começo da etiqueta é o endereço dela.
  const slug = /^([a-z0-9-]+):/.exec(tag ?? "")?.[1];
  event.waitUntil(
    self.registration.showNotification(title || "BeltFlow", {
      body: body || "Você tem um aviso novo.",
      lang: "pt-BR",
      icon: slug ? `/a/${slug}/aplicativo/icone` : "/brand/beltflow-icone-app-192.png",
      data: { url },
      // O aviso novo toma o lugar do velho do mesmo assunto, e avisa de novo.
      ...(tag ? { tag, renotify: true } : {}),
    }),
  );
});

// Telas em que ninguém escreve nem marca nada: uma janela parada nelas pode mudar de página. As outras (a chamada, um
// formulário) nunca: o que não foi salvo se perderia.
const READING =
  /^\/portal\/[^/]+(\/(mensalidades|recados|horarios|graduacao|frequencia|certificados|campeonatos))?$/;

async function openNotice(address) {
  let url;
  try {
    url = new URL(address || "/", self.location.origin);
  } catch {
    url = new URL("/", self.location.origin);
  }
  // Só endereços deste site.
  if (url.origin !== self.location.origin) return;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find((client) => {
    const { origin, pathname } = new URL(client.url);
    if (origin !== url.origin) return false;
    const sameAcademy = pathname.split("/")[2] === url.pathname.split("/")[2];
    return (
      pathname === url.pathname ||
      (sameAcademy && READING.test(pathname) && READING.test(url.pathname))
    );
  });
  if (open) {
    try {
      await open.focus();
      // Mesmo já na tela certa: ela pode estar aberta desde ontem.
      if (await open.navigate(url.href)) return;
    } catch {
      // Janela que este script não controla: abre outra.
    }
  }
  await self.clients.openWindow(url.href);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openNotice(event.notification.data?.url));
});

// O navegador trocou o endereço deste aparelho: conta ao servidor, que só aceita se o velho estava ligado para a conta
// conectada. Sem internet ou sem conta, o aplicativo confere de novo quando a pessoa o abrir (device-client.ts).
self.addEventListener("pushsubscriptionchange", (event) => {
  const old = event.oldSubscription;
  if (!old) return;
  const renew = async () => {
    const fresh =
      event.newSubscription ?? (await self.registration.pushManager.subscribe(old.options));
    const { endpoint, keys } = fresh.toJSON();
    await fetch("/account/device", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ old: old.endpoint, device: { endpoint, ...keys } }),
    });
  };
  event.waitUntil(renew().catch(() => {}));
});
