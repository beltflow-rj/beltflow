# O "Salvando…" que não terminava (28/12/2026)

**O que era:** em 27/12, uma vez, no GitHub, "Salvar prazos" ficou em "Salvando…" por mais de 10 segundos, com o servidor já tendo respondido 200. Não se repetia, e ficou sem causa.

**Causa provada aqui:** o banco parado. Em 28/12 o mesmo sintoma apareceu em seis navegadores ao mesmo tempo, em "Criando convite…". O registro do Postgres mostra, naqueles segundos, um `checkpoint` com `sync=10.107 s`: o disco deste computador, cheio de testes, parou 10 segundos, e nenhuma gravação termina sem ele.

**Prova:** congelando o banco (`docker pause`) por 10 segundos logo depois do toque:

| | Depois do toque |
|---|---|
| O servidor começa a responder (200) | 0,2 s |
| A tela, enquanto o banco está parado | "Criando convite…" |
| O banco volta | 10,4 s |
| A resposta termina, e o link aparece | 10,4 s |

- **Nada se perde, e a tela se acerta sozinha** assim que o banco volta. O 200 enganava: ele sai com o começo da resposta, e a página nova vem depois.
- **No caso do GitHub, é a explicação mais provável, e não uma prova:** o registro daquela rodada não foi guardado.

**O que mudou:** só nos testes do navegador no GitHub, o banco, que é descartável, não espera mais o disco (`fsync = off`, em `.github/workflows/browser.yml`). **Nunca faça isso na nuvem nem no banco local de trabalho:** é o que protege os dados numa queda de energia.

**No mesmo caminho, um defeito de verdade, consertado:** em Convidar para o portal, o link do convite aparece antes de a resposta terminar. Quem tocasse em "Conferiu por engano?" nesse instante via a pergunta abrir e se fechar sozinha (17 de 30 com a máquina cheia). Agora o botão espera, e foram 0 em 24.
