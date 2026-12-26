// O que cada rodada dos testes do GitHub precisa testar. Aqui só se decide: quem lê o evento, o Git e as
// rodadas anteriores é scripts/ci-plan.mjs. A tabela de casos está em tests/unit/ci-plan.test.ts.
//
// Com o repositório público, os minutos são de graça e roda tudo. Privado, eles saem de uma cota, e cada
// trabalho só roda quando o que mudou pode mudar o resultado dele. Toda dúvida vira "roda".

/** Num PR para o develop, pede a suíte do navegador: na hora e a cada envio, enquanto estiver nele. */
export const BROWSER_LABEL = "browser-tests";

/** Lista maior que esta não decide nada: roda tudo. */
export const MAX_FILES = 1000;

const DOCUMENT = /^(?:docs|brand)\/|\.md$/;

/**
 * Os arquivos que podem mudar o resultado de cada trabalho. Documento que um teste lê conta como código, e
 * tests/unit/ci-plan.test.ts cobra a linha dele aqui.
 */
const AFFECTS = {
  app: (path) =>
    !DOCUMENT.test(path) ||
    // O lint e os tipos leem estes no repositório inteiro, também em docs/ e brand/.
    /\.[cm]?[jt]sx?$/.test(path) ||
    /^docs\/test-data\//.test(path) ||
    // Um teste confere onde o roteiro da subida guarda a chave de produção.
    path === "docs/CLOUD_RUNBOOK.md" ||
    // Outro confere as tabelas dos avisos no inventário de dados.
    path === "docs/legal/DATA_INVENTORY.md" ||
    path === "docs/sprints/sprint-10/PR_MAIN.md" ||
    path === "docs/legal/DATA_INVENTORY.md" ||
    /^brand\/(?:logo|fonts|exports\/png)\//.test(path),
  database: (path) =>
    /^(?:supabase|scripts)\//.test(path) ||
    // A versão do Supabase vem do package-lock. A lista do Security Advisor e os tipos saem do banco.
    /^(?:package(?:-lock)?\.json|\.nvmrc)$/.test(path) ||
    path === "docs/SECURITY_ADVISOR.md" ||
    path === "src/types/database.ts" ||
    path === ".github/workflows/ci.yml",
  browser: (path) =>
    !DOCUMENT.test(path) ||
    // A fonte do certificado em PDF e o conferidor dele.
    /^brand\/fonts\//.test(path) ||
    path === "docs/sprints/sprint-06/check-pdf.mjs",
};

export const JOBS = Object.keys(AFFECTS);

export const affects = (job, path) => AFFECTS[job](path);

/** O commit passou: há rodada que terminou, e nenhuma terminou mal nem está no meio. Cancelada não conta. */
export function passed(runs) {
  const finished = runs.filter((run) => run.conclusion !== "cancelled");
  return finished.length > 0 && finished.every((run) => run.conclusion === "success");
}

const run = (why) => ({ run: true, why });
const skip = (why) => ({ run: false, why });

/** `facts` está descrito em ci-plan.d.mts. */
export function decide(job, facts) {
  const { isPrivate, event, target } = facts;

  if (job === "browser") {
    if (event === "workflow_dispatch") return run("alguém pediu à mão");
    if (facts.newLabel !== undefined && facts.newLabel !== BROWSER_LABEL) {
      return skip(`a etiqueta ${JSON.stringify(facts.newLabel)} não pede estes testes`);
    }
    if (facts.labels.includes(BROWSER_LABEL)) return run(`a etiqueta "${BROWSER_LABEL}" pede`);
    if (isPrivate && target !== "main") {
      return skip(`eles rodam no PR para o main ou com a etiqueta "${BROWSER_LABEL}"`);
    }
  } else {
    if (!isPrivate) return run("com o repositório público, roda tudo");
    // O que está no main está no ar: cada publicação fica com a prova completa.
    if (event === "push" && target === "main") return run("é a publicação");
  }

  if (facts.doubt !== undefined) return run(`na dúvida, roda tudo (${facts.doubt})`);
  const cause = facts.files.find((path) => affects(job, path));
  if (cause === undefined) {
    return skip(
      job === "database"
        ? "não mudou nada do banco nem dos scripts"
        : "só mudaram documentos, que nenhum destes testes lê",
    );
  }
  if (facts.provenByPr) return skip("o PR já passou com este mesmo conteúdo");
  return run(`mudou ${JSON.stringify(cause)}`);
}
