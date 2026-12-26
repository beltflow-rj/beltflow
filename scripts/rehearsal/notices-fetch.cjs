// Ensaio dos avisos: carregado antes do app (NODE_OPTIONS=--require). Leva para o serviço de mentira do notices-e2e.mjs o que
// iria para a Apple, o Google ou o Resend, e estoura em qualquer outro endereço de fora: nada sai do computador.
const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (["127.0.0.1", "localhost"].includes(url.hostname)) return real(input, init);
  if (!/(\.push\.apple\.com|^fcm\.googleapis\.com|^api\.resend\.com)$/.test(url.hostname))
    throw new Error(`ensaio: endereço de fora: ${url.hostname}`);
  const headers = new Headers(init?.headers);
  headers.set("x-real-host", url.host);
  return real(`http://127.0.0.1:${process.env.NOTICE_FAKE_PORT}${url.pathname}${url.search}`, {
    ...init,
    headers,
  });
};
