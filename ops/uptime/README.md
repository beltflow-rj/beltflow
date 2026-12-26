# Vigia da BeltFlow

A cada 15 minutos, das 6h às 23h (São Paulo), confere de fora se o app e o banco respondem. Se falhar três vezes seguidas, o GitHub manda um e-mail. Não tem chave, senha nem dado de ninguém.

- **Endereço conferido:** variável `APP_URL` do repositório (Settings, Secrets and variables, Actions, Variables).
- **Testar agora:** aba Actions, Vigia, Run workflow.
- **Parar:** aba Actions, Vigia, os três pontos, Disable workflow.

O que ele não vê: erro numa tela só (para isso há o e-mail de erro do próprio app) e e-mail que não chega. O GitHub pode atrasar ou pular um horário cheio, e **desliga o agendamento depois de 60 dias sem mudança no repositório**: nesse dia ele avisa por e-mail, e um toque em Enable workflow liga de novo.
