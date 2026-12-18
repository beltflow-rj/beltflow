# Segurança e permissões
| Papel | Acesso |
|---|---|
| Platform Super Admin | Gestão da plataforma; acesso a dados privados de clientes somente excepcional, autorizado e auditado |
| Owner | Gestão da própria academia, permissões e aprovação de graduação |
| Academy Admin | Operações delegadas; sem transferir propriedade ou elevar privilégios indevidamente |
| Instructor | Turmas/alunos autorizados, chamada, avaliação, sugestão; graduação apenas se explicitamente autorizado |
| Financial Staff | Cobranças e pagamentos da academia; sem avaliações privadas |
| Student | Próprios dados permitidos, sem editar graduação/pagamentos |
| Guardian | Somente alunos com vínculo verificado; dados permitidos |
| Público | Página publicada, envio de lead, verificação mínima de certificado |

RLS deny-by-default; verificar auth.uid(), membership ativo, papel e escopo; políticas SELECT/INSERT/UPDATE/DELETE com USING e WITH CHECK adequados. Evitar recursão de policies; funções privilegiadas revisadas, search_path fixo e grants mínimos. Storage privado com políticas por tenant; URLs assinadas curtas. Nunca confiar em role ou academy_id de metadata editável pelo usuário. Testar acesso cruzado por IDs conhecidos, escrita cruzada, alteração de papel, vínculo de responsável inválido, usuário removido e acesso anônimo.

LGPD: mapear finalidades, bases legais, minimização, retenção, direitos de titulares, incidentes e responsabilidades controlador/operador. Crianças/adolescentes: melhor interesse, responsáveis verificados e base legal adequada. Dados médicos somente quando necessários e protegidos. Política de privacidade e termos revisados juridicamente. Não expor nomes de menores em certificados públicos por padrão. Segredos em env, não logs; rate limiting de login/formulários; validação de uploads; backups e restauração testada. Revisão humana de segurança antes do piloto real e lançamento.
