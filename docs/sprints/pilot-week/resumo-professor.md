# Resumo do professor: o que mais custa no piloto real

Lia e Caio, rodadas 1, 2, 3, 5 e 6. Nada impediu o trabalho e nenhuma marcação se perdeu. "Vezes" é quantas vezes aconteceu neste ensaio. O detalhe de cada um está em `problemas-professor.md`.

## Vale consertar, em ordem de custo

| # | Problema | Vezes | Quem sofre | Menor conserto |
|---|---|---|---|---|
| 1 | **A chamada esquecida some atrás dos avisos (P4).** A aula acabou sem chamada, e o início fala de graduação | 2 (22 e 23/12), as duas vezes em que a Lia entrou depois da aula sem ter aberto a chamada | Lia; e o mestre, que perde a frequência | No cartão do início, pôr "A aula de Juvenil das 18:00 ficou sem chamada" antes do aviso. A frase já existe em `home-highlight.ts`; é mudar a ordem, só para as aulas do próprio professor |
| 2 | **O prazo da aula de sábado acaba na segunda de manhã (P16)** | 1 (26/12) | Lia, e o Raul, que lança por ela | Sem mexer no prazo: o início do professor avisar "Feminino de sábado sem chamada, você tem até segunda, 11:30". Aumentar o prazo é decisão do fundador |
| 3 | **A professora não sabe quem vem fazer aula experimental (P14)** | 1 (Otto) | Lia e a família que chega | O mestre avisar a professora por fora, e o guia dele dizer isso. No app: uma linha na chamada, "Experimental hoje: Otto, 9 anos". É decisão do fundador, porque hoje o professor não vê interessados |
| 4 | **O substituto não é lembrado de trocar o professor (P15)** | 2 substituições; em 1 esqueci de propósito, e nada avisou | Raul e Caio (a aula fica no nome errado) | Uma frase no guia: "Deu aula no lugar de outro? Toque em Trocar". Depois, um aviso ao fechar, quando quem fecha não é o professor da aula |
| 5 | **Criança que ninguém conhece (P2) e sem contato (P3)** | 1 (Kaique) | Lia, a criança e o Raul, sem ter para quem ligar | Na busca sem resultado, um link "Primeira vez? Cadastrar como experimental". Na tela de aluno cadastrado, "Passe ao mestre o nome e o telefone do responsável" |
| 6 | **Ao remover da turma, a tela manda marcar Justificada em quem já está presente (P10)** | 1 (William) | O aluno, que perderia a presença | Trocar a frase para "Se ele ainda estiver sem marcação, conta falta ao fechar" |
| 7 | **Dezenas de avisos de graduação (P4)** | Todos os dias em que olhei as Ações: de 53 a 56 | Lia, que aprova graduação. O Caio não vê | Um aviso só: "53 prontos para avaliação: ver a lista". Mesmo problema do M2 do mestre |
| 8 | **O início oferece a turma de outro professor sem dizer de quem é (P1)** | 1 a confundir (21/12); em 23/12 foi útil | Caio | Incluir o nome: "Adulto noite, com Raul Andrade, começa às 19:15" |

## Pequenos: só texto ou guia

| Problema | Menor conserto |
|---|---|
| Guia não explica "Justificada" (P5) | "Avisou que não vem? Justificada. Não escreva o motivo de saúde" |
| Troca de turma são duas ações (P11) | Uma linha no guia: "Matricule na nova e remova da antiga" |
| Números de aulas para quem treina há anos (P13) | "Aulas contadas desde 21/12/2026" e "a avaliação é do mestre" na ficha |
| Frase repetida no cartão (P8) | Tirar a segunda frase |
| Recado novo sem sinal (P6) | Contador no item Mural do menu |
| Total de alunos do dia não bate com a chamada (P9) | Em aula fechada, contar as marcações |
| "Aulas nesta faixa" conta a chamada aberta (P12) | Contar só as fechadas, como a frequência |
| Graduações muito longa no celular (P7) | Abrir com as listas recolhidas |

## Só do ensaio, ou quase

- **Feriados aparecem como dia de aula (P17):** pesou porque o ensaio caiu no Natal e no Ano-Novo. O item já está adiado no plano da Sprint 18. Se a academia fechar algum dia entre 15/02 e o fim do piloto, volta a pesar.
- **Feminino de 19/12 sem chamada:** é de antes do primeiro dia de uso.
- **Aulas sem chamada de 29 e 30/12:** o ensaio não teve rodada nesses dias. As de 31/12 são recesso. Por isso os "Sem treinar" de 1º/01 (5 da Lia, 3 do Caio) não medem o app.
- **Chamadas fechadas antes do fim da aula:** foi o relógio do ensaio.
- **Cinco marcações descartadas em 23/12:** meu script tocava a cada 60 ms. No ritmo de uma pessoa, não se repetiu.

## O que já funciona bem

- Já logada, 1 toque abre a chamada quando a aula é a da vez.
- Internet caindo, celular bloqueado e dois aparelhos na mesma chamada: tudo foi salvo, e a tela pergunta quando as marcações divergem.
- Turma errada se desfaz sem deixar rastro nas marcações.
- O professor não chega a dinheiro nem a configurações.
- Fora do prazo, a tela diz com clareza quem pode corrigir.
