# Segurança da plataforma

## Identidade e acesso

- Supabase Auth é a fonte de identidade e sessão.
- O servidor confirma o utilizador com `auth.getUser()`.
- O acesso exige um registo activo em `platform_admins`.
- As permissões são carregadas da base de dados e verificadas no servidor.
- O papel `owner` é apresentado como **Super Admin** e não pode ser editado na matriz de permissões.

## Base de dados

- RLS está activada nas tabelas do plano de controlo.
- Os papéis `anon` e `authenticated` não recebem privilégios de escrita directa nas tabelas administrativas.
- Alterações administrativas passam por funções SQL `SECURITY DEFINER`, com `search_path` vazio e execução restrita ao servidor.
- A auditoria é append-only para os papéis da aplicação.
- A base de dados impede a remoção ou suspensão do último Super Admin activo.

## Isolamento empresarial

- Cada registo operacional pertence a um `client_id` e as relações entre tabelas devem preservar o mesmo tenant através de chaves estrangeiras compostas.
- RLS é aplicada por domínio e por papel; a autorização da API não substitui as políticas da base de dados.
- Membros `viewer` têm leitura de workforce, mas não podem criar ou alterar registos.
- O histórico de auditoria do cliente fica reservado a owner/admin/approver, operadores atribuídos e administradores da plataforma com `clients.read`.
- Payloads de automação, execuções, tentativas e outbox permanecem inacessíveis às sessões de cliente.
- A migração `027_restrict_client_audit_log_visibility` corrige a visibilidade excessiva do histórico de auditoria antes da activação dos módulos empresariais.

## Backend

- Rotas administrativas verificam sessão, papel e permissão.
- Mutação de dados exige origem same-origin.
- Segredos Supabase são exclusivamente server-side.
- Os estados operacionais impedem activar módulos cuja implementação ainda não foi validada.

## Pendências de segurança

- O Security Advisor reporta que a protecção contra palavras-passe comprometidas está desactivada. Deve ser activada nas definições de Auth.
- O URL público e a lista de redirect URLs do Supabase ainda precisam de ser alinhados com o domínio final.
- A exigência de MFA para Super Admin deve ser configurada e testada antes da produção.
- Rate limiting e monitorização de tentativas de autenticação precisam de validação operacional.

Não considerar a plataforma pronta para produção até fechar estas pendências.
