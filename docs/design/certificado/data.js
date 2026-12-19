/*
 * Dados fictícios das maquetes. Mesmo formato do CertificateSnapshot (snake_case),
 * com "logo" no lugar de logo_path (a maquete aponta para um arquivo local).
 */
(function () {
  const common = {
    academy_name: "Academia Exemplo de Jiu-Jitsu",
    academy_city: "São Paulo",
    approver_name: "Rafael Moreira Lima",
    approver_belt: "black",
    approver_degree: 3,
    title: "Certificado de Graduação",
    body: "Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.",
    issued_on: "2026-12-19",
  };

  window.CERT_CASES = [
    {
      id: "adulto",
      caption: "Adulto: faixa azul com grau, logo, linhagem e 2 assinaturas extras",
      data: {
        ...common,
        student_name: "João Pedro Almeida",
        belt_color: "blue",
        degree: 2,
        is_kids_belt: false,
        graduated_on: "2026-12-14",
        lineage_line: "Equipe Tatame Exemplo, linhagem do mestre Antônio Fictício",
        extra_signatures: [
          { name: "Carla Souza Prado", role: "Professora" },
          { name: "Diego Nunes", role: "Coordenador técnico" },
        ],
        logo: "assets/logo-academia-exemplo.svg",
        number: "2026-0001",
      },
    },
    {
      id: "infantil",
      caption: "Infantil: faixa cinza e branca, nome longo, sem logo, sem linhagem e sem assinaturas extras",
      data: {
        ...common,
        student_name: "Maria Conceição de Albuquerque Figueiredo Müller",
        belt_color: "grey_white",
        degree: null,
        is_kids_belt: true,
        graduated_on: "2026-12-14",
        lineage_line: null,
        extra_signatures: [],
        logo: null,
        number: "2026-0002",
      },
    },
    {
      id: "limite",
      caption: "Limite: nome em 2 linhas, texto de 400 caracteres, linhagem de 120, nomes de 60 e funções de 40, preta 6º grau",
      data: {
        ...common,
        academy_name: "Associação Esportiva Exemplo de Jiu-Jitsu Brasileiro e Defesa Pessoal",
        academy_city: "São José dos Campos",
        approver_name: "Francisco de Assis Bragança Cavalcanti de Albuquerque Neto",
        approver_degree: 6,
        title: "Certificado de Graduação em Jiu-Jitsu Brasileiro e Defesa",
        student_name: "Ana Carolina Maria Conceição de Albuquerque Figueiredo Müller Bragança",
        belt_color: "black",
        degree: 6,
        is_kids_belt: false,
        graduated_on: "2026-12-01",
        body:
          "Certificamos que {nome} cumpriu com dedicação, disciplina e respeito todas as etapas de treinamento técnico e formação exigidas, demonstrando domínio dos fundamentos, espírito esportivo e conduta exemplar dentro e fora do tatame, e por isso foi graduado(a) na {faixa} em {data}, na cidade de {cidade}, pela {academia}, que reconhece seu mérito. Parabéns pela conquista com o orgulho de toda a equipe.",
        lineage_line:
          "Equipe Tatame Exemplo, linhagem do mestre Antônio Fictício, aluno do mestre Bento Imaginário, da escola Carlos Inventado",
        extra_signatures: [
          { name: "Ana Beatriz Cavalcanti de Albuquerque Figueiredo Souza Prado", role: "Coordenadora técnica da equipe infantil" },
          { name: "Diego Henrique Nunes de Oliveira Bragança Cavalcanti Ferraz", role: "Professor responsável pela turma adulta" },
        ],
        logo: "assets/logo-academia-exemplo.svg",
        number: "2026-0147",
      },
    },
  ];
})();
