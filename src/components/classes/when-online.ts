/**
 * Roda `run` agora ou, com o aparelho sem conexão (navigator.onLine false), quando ela voltar.
 *
 * Para o router.refresh() de quem sai da chamada: sem conexão, o Next troca a leitura que falhou
 * por uma navegação do navegador, e a memória da aba (roll-store.ts) se perde com as marcações que
 * ainda não foram salvas. Testado em tests/unit/attendance-when-online.test.ts.
 */
export function whenOnline(run: () => void): void {
  if (navigator.onLine !== false) {
    run();
    return;
  }
  window.addEventListener("online", run, { once: true });
}
