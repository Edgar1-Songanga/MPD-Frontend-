# Contrato de integração interna

## Objectivo

A plataforma institucional deve integrar serviços internos sem acoplar os módulos de negócio a endpoints, fornecedores ou credenciais específicas. O primeiro adaptador interno a preparar é o de Marka Zion.

## Estado actual

Foi inspeccionado o repositório público do AI Core partilhado. Existe um contrato real de API:
- endpoint: `POST /api/v1/ai/generate`;
- operação suportada por este endpoint: `CHAT`;
- autenticação de serviço: `x-ai-core-key`;
- contexto de produto/tenant: `x-ai-context-token`, assinado com HMAC-SHA256;
- correlação: `x-correlation-id`;
- corpo: `space`, `operation`, `input`, `tenantId`, `userId`, `roles`, com `conversationId` opcional;
- o contexto assinado tem validade máxima de cinco minutos; a integração usa quatro minutos.

O repositório do AI Core contém actualmente os espaços de produto integrados `zion` e `marka`, e a configuração de exemplo permite os emissores `zion-api` e `marka-api`. Não foi encontrada uma configuração de espaço ou emissor para Magestade.

No ramo corporativo foi criado:
- o pacote `@magestade/domains-integrations` com contrato tipado e registry;
- um cliente server-only que assina o contexto e chama o endpoint oficial;
- a rota `POST /api/internal/ai/chat`, que deriva utilizador, papel e tenant da sessão/atribuição verificada;
- a permissão `ai.use` e o controlo operacional `ai_assistant`, inicialmente desactivado.

A integração está preparada no código, mas não está activa nem foi testada contra o endpoint remoto. A rota permanece bloqueada pelo controlo operacional e falha fechada se faltarem as credenciais.

## Activação externa necessária

Antes de permitir tráfego, a configuração do AI Core terá de:
1. Registar um espaço isolado `magestade` no registry de produto.
2. Adicionar `magestade-api` a `AI_ALLOWED_CONTEXT_ISSUERS`.
3. Manter `AI_CONTEXT_AUDIENCE=ai-core` e configurar uma chave de API e segredo HMAC de alta entropia, iguais nos dois serviços.
4. Não adicionar `magestade-api` a `AI_OWNER_CONTEXT_ISSUERS`; a integração usa sempre `STANDARD`.
5. Configurar políticas e instruções específicas do espaço Magestade. Na primeira fase, não disponibilizar ferramentas de escrita nem acções sensíveis.
6. Configurar o URL base e, se o deployment estiver protegido, o bypass de servidor em variáveis de ambiente server-side.
7. Confirmar que o espaço `magestade` não tem ferramentas registadas até existir uma matriz de permissões e aprovação específica; a primeira fase deve ser apenas conversacional, sem ferramentas nem efeitos laterais.

A configuração efectiva do deployment AI Core e a saúde do endpoint ainda não foram verificadas. O código lê `AI_CORE_SPACE`, `AI_CONTEXT_ISSUER` e `AI_CONTEXT_AUDIENCE` exclusivamente do ambiente do servidor; não contém defaults que possam mascarar uma configuração incompleta. O código da integração corporativa não deve ser considerado operacional até a configuração do espaço/emissor ser aplicada e um teste autenticado de ponta a ponta passar.

## Regras de segurança e operação

- O tenant e o actor são sempre determinados pela sessão e pelas atribuições verificadas no backend, nunca por valores confiados ao browser.
- Segredos são guardados num secret manager; a base de dados guarda apenas uma referência opaca.
- Cada pedido conversacional usa correlation ID; qualquer futura operação com efeitos laterais exige idempotency key persistente.
- O worker executa apenas conectores registados e operações allowlisted.
- Webhooks exigem validação criptográfica e protecção contra replay antes de entrarem na outbox.
- Respostas externas são validadas antes de alterar registos internos.
- Falhas transitórias podem ser repetidas com backoff; falhas permanentes seguem para dead-letter e revisão operacional.
- A integração não recebe permissões para ler dados de outros clientes.
- Nenhum conector interno é activado em produção antes de testes de contrato, segurança, idempotência, observabilidade e recuperação.

## Próximo passo técnico

Próximo passo: provisionar e validar o espaço `magestade` e o emissor `magestade-api` no AI Core; depois executar um teste autenticado de ponta a ponta em sandbox, verificar quotas, auditoria e isolamento entre dois tenants, e só então propor a activação controlada. Até lá, o assistente continua bloqueado e não representa uma integração activa.
