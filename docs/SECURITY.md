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

## Controles implementados (Sprint 01)
| Controle | Onde | Evidência |
|---|---|---|
| RLS em 100% das tabelas de `public` | migration | `01_rls_baseline.sql` |
| `anon` sem nenhum privilégio de tabela, coluna ou função | migration (`revoke` + `auto_expose_new_tables=false`) | `01_rls_baseline.sql` |
| Tabelas futuras nascem sem grants para `anon`/`authenticated` (`alter default privileges`) | migration | `01_rls_baseline.sql` (localmente o stack já não expõe tabelas novas; confirmar no Security Advisor remoto) |
| `authenticated` sem INSERT/DELETE direto; escrita sensível só por RPC | migration | `01_rls_baseline.sql`, `03_roles.sql` |
| Isolamento entre academias por UUID conhecido (leitura e escrita) | policies + RPCs | `02_tenant_isolation.sql` (16 asserções) |
| Sem autoelevação; admin não promove a admin; ninguém promove a owner nem altera o owner | RPCs | `03_roles.sql` |
| Membro removido perde acesso imediatamente | `is_academy_member` exige `status = active` | `03_roles.sql` + teste de sabotagem |
| Convite: token 256 bits, só hash no banco, uso único, 7 dias, preso ao e-mail confirmado | RPCs | `04_invitations.sql` |
| Super Admin não ganha acesso a dados privados das academias | policies | `04_invitations.sql`, E2E |
| Funções privilegiadas com `search_path = ''`; helpers em schema `private` fora da API | migration | `supabase db lint` sem erros |
| Sessão validada com `getClaims()` no servidor; proxy só renova sessão e barra anônimos | `src/lib/supabase/*`, `src/proxy.ts` | E2E |
| Tenant resolvido no servidor a partir da URL (`requireAcademy`); 404 sem vínculo | `src/lib/data/academies.ts` | E2E |
| Proteção contra open redirect no parâmetro `next` | `safeNextPath` | unit + E2E |
| Mensagens sem enumeração de contas (cadastro e recuperação de senha) | `src/features/auth/actions.ts` | revisão |
| Erros do banco traduzidos; nunca exibidos brutos | `src/lib/errors.ts` | revisão |
| Senha ≥ 10 com letras e números; confirmação de e-mail; troca de senha exige sessão recente | Zod + `config.jsonc` | unit |
| Cabeçalhos: X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS; `poweredByHeader` off | `next.config.ts` | revisão |
| Página de convite com `referrer: no-referrer` | `src/app/invite/[token]` | revisão |
| CSRF em Server Actions | verificação de origem nativa do Next.js | — |
| Nenhuma chave secreta usada pela aplicação | `.env.example` | revisão |
| Auditoria de memberships, convites, academias e Super Admin | triggers `audit_row` | consulta manual |

**Prova de eficácia dos testes:** a policy de leitura de academias foi sabotada de propósito (`using (true)` + grant para `anon`); 6 asserções falharam em 3 arquivos (02_tenant_isolation, 03_roles, 01_rls_baseline). Restaurada, a suíte voltou a passar.

## Riscos e pendências de segurança
- **Repositório público (D11):** nunca commitar segredos, dados reais ou e-mails reais. Tornar privado antes do piloto.
- CSP (Content-Security-Policy) ainda não definida — fazer antes do piloto.
- Rate limiting próprio para ações (convites) não implementado; Auth usa os limites do Supabase.
- SMTP próprio necessário antes do piloto (o SMTP padrão do Supabase tem limite muito baixo).
- Cadastro público de contas está aberto (sem academia não há acesso a nada); avaliar CAPTCHA (Turnstile) antes do lançamento.
- Política de privacidade, termos, base legal LGPD e dados de menores: revisão jurídica pendente.
- Backups/PITR exigem plano pago do Supabase (D8).
- Revisão humana de segurança antes do piloto real.
