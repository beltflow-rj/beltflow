# Mensagem para o advogado

> Preparada em 22/12/2026. Nada aqui é parecer jurídico: são as perguntas do projeto, para um advogado com OAB responder.

## Antes de enviar (só você sabe)

- **Troque o que está entre colchetes** na mensagem escolhida.
- **Confira se os três anexos são os últimos.** Eles são gerados dos documentos, e não mudam sozinhos: peça ao Claude para conferir e, se for preciso, gerar de novo.
- **Abra os três anexos** desta pasta e veja se concorda com o que dizem.
- **Tenha à mão**, porque a resposta muda com isto:
  - se já existe CNPJ ou se você assina como pessoa física;
  - quantos alunos a academia tem, com uma estimativa de quantos são menores;
  - se o BitLocker já está ligado no seu computador. O item 10 diz que você vai ligar antes do primeiro dado real; se já ligou, ajuste a frase.
- **Mande até 28/12/2026.** Os prazos da mensagem são os de `docs/PILOT_CALENDAR.md`: se a data do piloto andar, mude-os aqui também.
- **Peça sigilo** antes de mandar, se ainda não conhece o advogado: os anexos descrevem como o sistema funciona por dentro. Hoje o código está público no GitHub, então isso vale mais daqui para a frente.

**Anexos, nesta ordem:**
1. `1-termo-do-piloto.docx`: o contrato, para corrigir.
2. `2-textos-do-aplicativo.docx`: o que as pessoas leem no sistema, para corrigir.
3. `3-inventario-de-dados.docx`: que dado existe, onde fica e quem vê, para consulta.

## Primeiro contato (WhatsApp)

> Olá, [nome]! Aqui é [seu nome], fundador da BeltFlow, um sistema de gestão para academias de Jiu-Jitsu. Vou começar um piloto gratuito com uma academia em 18/01 e preciso de revisão jurídica antes de entrar o primeiro aluno de verdade. Envolve LGPD, dados de crianças e adolescentes e um termo de piloto. Os rascunhos já estão prontos. Você consegue olhar o principal até 07/01? Se sim, para qual e-mail posso mandar?

## E-mail completo

**Assunto:** Revisão jurídica antes do piloto da BeltFlow (LGPD, menores e termo de piloto)

Olá, [nome],

Sou [seu nome], fundador da BeltFlow, um sistema de gestão para academias de Jiu-Jitsu. Ele cuida de alunos, responsáveis, chamada, graduação, certificados e mensalidades, e tem um portal para o aluno e para o responsável legal.

Vou começar um piloto gratuito com uma academia, em 18/01/2027, com cerca de [número] alunos, parte deles menores de idade. **Ainda não há dado real de ninguém no sistema, e quero a sua revisão antes que haja.**

**O que ajuda a entender o caso**
- A academia decide o que fazer com os dados dos alunos. A BeltFlow guarda e mostra esses dados em nome dela. A conta de acesso (e-mail e senha) é da BeltFlow. Essa divisão é uma proposta minha.
- O cadastro não pede CPF, RG, endereço, gênero nem dado de saúde. Mas há campos de texto livre em que alguém pode escrever um.
- Menor de 18 anos não tem conta. Quem acompanha pelo portal é o responsável legal, depois de a academia conferir o vínculo pessoalmente.
- A foto do aluno é opcional.
- **O cadastro inicial pode ser feito por mim.** A academia me manda a planilha e as fotos por uma pasta do Google Drive que só nós dois abrimos, me dá um acesso temporário de administrador e retira quando termina.
- O sistema não recebe pagamento de aluno: a academia recebe como sempre e só registra.
- Os dados vão ficar em servidores em São Paulo, de duas empresas estrangeiras (Supabase e Vercel). Os e-mails de acesso saem por uma terceira, a Resend, que guarda registros nos Estados Unidos. Pelo Google Drive passam a planilha e as fotos do cadastro inicial e, depois, a lista de quem pedir para ver os próprios dados (item 11).

**O que preciso antes do primeiro aluno real**
1. **Termo do piloto (anexo 1).** Quem assina enquanto a empresa não tem CNPJ, limite de responsabilidade num serviço gratuito em teste, foro e se a assinatura eletrônica basta.
2. **Papéis na LGPD.** A divisão acima está certa? O próprio termo basta como acordo de tratamento de dados, ou preciso de outro documento?
3. **Dados de menores.** Qual a base legal, o que a academia precisa colher do responsável e o que precisa ficar registrado. Hoje o sistema só guarda que a equipe declarou ter informado o responsável.
4. **Foto.** O texto da autorização, inclusive para menores, como a pessoa volta atrás e quando a foto sai. O rascunho também está no anexo 2, parte 5.
5. **Textos do aplicativo (anexo 2).** Termos e privacidade do portal, ciência no cadastro, aviso do site e mensagens prontas. Pode corrigir direto no arquivo.
6. **Equipe da academia.** Hoje o dono, a administração, os professores e o financeiro criam a conta sem ver termo nenhum. Preciso de um texto curto, que no piloto pode ser assinado em papel. O rascunho está no anexo 2, parte 5, junto com o aviso que a academia manda aos alunos e responsáveis. Pode corrigir.
7. **Cadastro inicial feito por mim.** Vou receber e digitar dados de alunos, inclusive de menores e fotos, em nome da academia. A autorização no termo basta? O que a academia precisa me confirmar por escrito antes de mandar? Propus apagar tudo em até 7 dias depois que ela conferir; no Drive, cada um apaga os arquivos que enviou. A conta gratuita do Google serve, ou preciso da versão para empresas, que tem contrato de tratamento de dados?
8. **Exclusão e prazos.** O que apagar quando a pessoa pede, o que pode ficar sem o nome, o que a lei manda guardar (pagamentos, por exemplo) e por quanto tempo. O termo tem prazos em branco para você preencher.
9. **Vazamento ou acesso indevido.** Quem avisa quem, e em quanto tempo.
10. **Cópias de segurança e empresas estrangeiras.** Uma cópia do banco e das fotos vai ficar no meu computador por até 30 dias. Vou cifrar o disco (BitLocker) antes do primeiro dado real. Isso é aceitável, e com quais cuidados? E o que é preciso para a transferência internacional?
11. **Quem pede para ver os próprios dados.** A pessoa pede à academia, eu tiro do banco uma lista com tudo o que existe sobre ela, e a academia confere e entrega.
    - O prazo é de 15 dias, contados do dia em que ela pediu à academia?
    - As observações da equipe sobre o aluno entram? E o nome de quem escreveu ou registrou cada coisa?
    - Qual é o texto que vai junto, dizendo para que serve cada dado? A lei pede, e a lista não traz.
    - O registro de acessos de quem tem conta (as entradas, o aparelho e o IP): quem responde por ele, a academia ou a BeltFlow?

**Dois limites do sistema que você precisa saber**
- A exclusão de um aluno, de um responsável ou de uma academia inteira **é feita à mão por mim**, a pedido. Não é automática nem imediata, e as cópias de segurança só somem no prazo delas. Isso pesa no prazo que o termo prometer.
- Quem opera o banco de dados (eu) consegue ver tudo, e **essas leituras não ficam registradas**. O mesmo vale para o que eu só consultar com o acesso temporário do cadastro inicial. Proponho avisar a academia antes e anotar cada acesso.

**O que pode ficar para depois do piloto, se você concordar**
- Registro das operações de tratamento e encarregado de dados.
- Se é preciso pedir novo aceite quando os textos mudarem.
- Uso dos números da academia para medir o produto ou contar o caso dela.
- Contrato definitivo e termos para as próximas academias.

**O que peço agora**
- Você consegue assumir essa revisão nestes prazos? Se não, me diga qual consegue, e eu mudo a data do piloto.
  - **Até 07/01, o que trava o primeiro aluno:** o termo do piloto, que quero assinar até 11/01, o aviso que a academia manda aos alunos e responsáveis, a ciência do cadastro, a autorização da foto e o texto da equipe (itens 1 a 4, 6 e 7).
  - **Até 15/01, o que trava o portal:** os termos e a privacidade do portal, o aviso do site e as mensagens (item 5).
  - **O resto** pode vir depois, se você concordar.
- Falta alguma informação para começar?

O anexo 3 é longo e é só para consulta. Se for ler uma parte, leia a seção 7, que junta as dúvidas em ordem de prioridade.

Posso explicar tudo em uma conversa de meia hora e mostrar o sistema funcionando com dados inventados.

Obrigado,
[seu nome]
BeltFlow
[telefone]

**Anexos:** 1-termo-do-piloto.docx, 2-textos-do-aplicativo.docx, 3-inventario-de-dados.docx

## Quando a resposta chegar

Traga aqui os arquivos corrigidos. Os textos do aplicativo entram como versão nova, e a antiga fica guardada, porque é a que alguém pode ter aceitado.
