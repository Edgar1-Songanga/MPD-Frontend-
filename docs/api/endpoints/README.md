# API da plataforma

Todas as rotas administrativas exigem sessão Supabase Auth válida, registo de administrador activo e a permissão correspondente verificada no servidor. As operações de escrita também validam a origem do pedido.

| Rota | Métodos | Controlo |
|---|---|---|
| `/api/health` | GET | Verificação de configuração e ligação ao serviço de dados |
| `/api/platform/company` | GET, PUT | `platform.company.read/update` |
| `/api/platform/admins` | GET, POST | `platform.admins.read/create` |
| `/api/platform/admins/[userId]` | PATCH, DELETE | `platform.admins.update/delete` |
| `/api/platform/permissions` | GET, PUT | `platform.permissions.read/manage` |
| `/api/platform/operations` | GET, PUT | `platform.operations.read/manage` |
| `/api/platform/audit` | GET | `platform.audit.read` |
| `/api/workforce/employees` | GET, POST | `workforce.read/manage`, sujeito ao estado operacional |

## Regras

- Não confiar em permissões enviadas pelo browser.
- Não escrever directamente nas tabelas de controlo institucional.
- Alterações privilegiadas usam funções SQL restritas ao servidor e registam auditoria.
- Os módulos ainda em desenvolvimento recusam operações; não devolvem dados fictícios.
- Os contratos podem evoluir; esta documentação descreve o estado actual, não uma promessa de cobertura funcional completa.
