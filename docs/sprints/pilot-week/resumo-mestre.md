# Resumo do mestre: 6 rodadas, 21/12/2026 a 01/01/2027

Em 6 rodadas, quase nada impediu o Raul. O que mais pesa é ele deixar de confiar nos avisos, e coisas importantes ficarem onde ele não olha.

- A ordem é a minha avaliação do custo no piloto real.
- "Vezes" é o que aconteceu neste ensaio, com dados fictícios. Alguns casos foram provocados por mim, e estão marcados.
- Os consertos são sugestões; não testei nenhum. Os números M são os de `problemas-mestre.md`.

## Continuam verdadeiros, em ordem de custo

| # | Problema | Vezes | Quem sofre | Menor conserto |
|---|---|---|---|---|
| 1 | **Graduação esconde o que importa** e não dá para baixar de uma vez. Desligar o aviso não tira os abertos (M2, M16, M34) | 6 de 6 rodadas; 53 a 56 avisos | Mestre | Desligar o tipo fecha os abertos. Graduação sai do destaque e vira uma linha só: "51 prontos: ver lista" |
| 2 | **O botão principal do dono abre a chamada de outro professor** (M3) | 3 de 6 rodadas | Mestre, Lia, Caio | Ler a ficha de professor também quando quem entra é o dono (`page.tsx:167` da Visão geral) |
| 3 | **Chamada esquecida não chama atenção no mesmo dia, e depois gera aviso errado de sumiço** (M7, M35) | 3 aulas das 7h e 1 Feminino; 1 mensagem errada | Mestre, aluno | No destaque: "Adulto manhã das 7h ficou sem chamada". No aviso de sumiço: "há aula desta turma sem chamada" |
| 4 | **Quem tranca, desiste ou viaja** segue com mensalidade em aberto, e não há data de volta (M14, M23) | 3 saídas ou trancamentos; 6 viajantes, os 6 viraram aviso | Mestre, Bete, família | O mês no Financeiro lista quem parou e tem mensalidade em aberto. Na ficha, "Ausência combinada até", que segura o aviso |
| 5 | **Alunos não busca pelo responsável** (M11) | 1 ligação, 2 buscas vazias | Mestre, recepção | Usar em Alunos a busca que o Financeiro já tem: nome e telefone do responsável |
| 6 | **Falta resumo da semana**: quem faltou, quanto entrou, o que ficou (M28) | 1 conversa; será toda semana | Mestre, fundador | Um cartão "Últimos 7 dias" com aulas, presença, quem faltou a todas, recebido e pendências |
| 7 | **"Mãe" não vira responsável legal** (M4) | 1 criança aqui; mais casos na rodada 0 | Mestre, família | Marcar a caixa sozinha ao escolher Mãe, Pai ou Responsável legal |
| 8 | **Criança sem responsável não aparece em lista nenhuma** (M12) | 1 criança, por 1 dia | Criança, mestre | Incluir menor sem responsável legal em "Para completar" |
| 9 | **Matrícula nova começa a cobrar no mês corrente** (M5) | 2 alunos | Família, Bete | Duas opções no formulário: "este mês" ou "mês que vem" |
| 10 | **Interessado do site fica no fim da Visão geral** (M13) | 1 de 1 | Interessado, mestre | Subir o cartão quando houver novo, ou pôr o número no menu |
| 11 | **"Ainda não vieram" não tem botão de mensagem** (M37) | 8 pessoas, depois 13 | Mestre, aluno | O mesmo "Abrir WhatsApp" de "Sem treinar", com texto próprio |
| 12 | **Novas matrículas conta errado** (M30, M36) | 7 na tela, 5 de verdade | Mestre, fundador | Não contar ficha arquivada sem presença, nem quem saiu e voltou no mesmo dia |
| 13 | **Aluno adulto repetido entra sem aviso** se o nome mudar um pouco (M21) | 1, provocado | Recepção, Bete | Avisar também com mesmo nascimento e mesmo telefone ou e-mail (`src/lib/data/students.ts:471`) |
| 14 | **O guia do mestre não fala de chamada** (M6) | O guia inteiro; ele dá 6 de 13 aulas | Mestre | Um passo no guia: abrir, fechar, esqueci, não houve aula |
| 15 | **Horário novo vale na hora** (M22) | 1 turma | Aluno, professor | Uma frase ao salvar: "Vale a partir de agora, também no site" |

### Pequenos que continuam
- Segundo irmão: procurar a mãe em lista e repetir o parentesco (M9), 2 vezes.
- Salvar nome ou telefone sem dizer "salvo" (M18). O passo que falta fica fora da tela depois de mudar o status (M19).
- A lista da turma conta cancelado e arquivado, e o topo não (M17, M24).
- Preencher o e-mail do adulto sai da lista de convites (M31).
- Link de convite trocado abre a página normal (M41). E-mail da equipe só se troca com a BeltFlow, e a tela não diz (M40).
- Primeiro mês sem retenção nem saídas em Resultados (M44). Em fevereiro será igual: avise o mestre antes.
- Se ninguém abrir chamada no primeiro dia, o segundo não avisa (M8). Li no código, não testei.

### Depende de decisão do fundador
- **Certificado de grau (M27).** O app só emite na troca de faixa, por decisão do projeto. Se o mestre real der certificado de grau, isto **impede**. Conserto: ligar a opção na Plataforma antes do primeiro dia. No mínimo, a tela dizer que grau não gera certificado.

## Só do ensaio, ou quase

| Problema | Por que não deve acontecer em fevereiro |
|---|---|
| Recesso aula por aula (M1, M29): 13 aulas, 31 toques | Pelos documentos do projeto, não há feriado nacional até 15/03. Volta em feriado local, em 21/04 e em dezembro |
| 15 de 16 "sumidos" perderam só uma aula (M43); "já são 7 dias" no recesso (M38) | Efeito do recesso. Volta em qualquer semana parada |
| "Cecília entrou há 1023 dias" (M33) | Dado fictício: experimental com data de matrícula antiga |
| Aula de antes do piloto aparecendo sem chamada (M10) | Só se vê abrindo o dia; não gera aviso |
| Fechar a chamada antes do fim da aula | Foi o relógio do ensaio |

**Pode diminuir:** os 56 avisos de graduação dependem de faltar a data do último grau. Preencher essa coluna na planilha antes da subida reduz a lista.

## Dezembro contra os números de antes
- **Frequência:** 71,2% (151 de 212), contra 55% do caderno. A conta está certa, mas são 12 aulas em 5 dias contra um mês inteiro. Não prova melhora.
- **Entradas:** 5 de verdade, igual a antes. A tela diz 7.
- **Saídas:** 2 em 10 dias, contra 4 por mês. A tela não mostra.
- **Inadimplência:** sem dados até 05/01, quando vencem as primeiras.
- **O que mostrar a um amigo:** a frequência, dizendo que são os primeiros dias. As novas matrículas, não.

## O que já está bom
- Chamada: 8 toques na mais rápida, e a atrasada funciona.
- "Aulas sem chamada" acertou todas as vezes que conferi.
- Convites do portal: 1 a 3 toques por pessoa.
- Avisos de sumiço: a lista bateu com a conta à mão nas duas vezes.
- Aprovar graduação pede confirmação com uma frase clara.
- A virada do mês e do ano não quebrou nada.
