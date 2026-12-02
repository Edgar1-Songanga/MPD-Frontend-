# Processo de deployment

## Estado verificado em 2026-12-02

- Repositório: `Edgar1-Songanga/MPD-Frontend-`.
- Aplicação Next.js: `apps/web`.
- Versão declarada no package raiz: `0.1.0` (ainda não é uma release de produção).
- CI: o commit de auditoria mais recente foi validado com sucesso.
- Vercel: nenhum projecto está ligado a este repositório nas contas Vercel inspeccionadas.
- Supabase: projecto activo, PostgreSQL 17.
- Migrações aplicadas: 001–014 (duas migrações têm prefixo 014, com timestamps distintos).
- Migrações pendentes: 015–026.
- O schema público activo contém apenas as sete tabelas do núcleo institucional. As tabelas de clientes, workforce, payroll, academy, automação e restantes domínios ainda não existem no ambiente activo.
- Por isso, os fluxos dependentes das migrações 015–026 não estão prontos para produção e os respectivos controlos operacionais permanecem desactivados.

Não declarar a plataforma operacional apenas porque o build passa. O CI valida o código; não substitui testes contra a base de dados real, autenticação, isolamento entre clientes e fluxos completos.

## Configuração Vercel prevista

Quando os bloqueios de produção forem resolvidos:

- Framework: Next.js.
- Root Directory: `apps/web`.
- Repositório Git: `Edgar1-Songanga/MPD-Frontend-`.
- Branch de produção: `main`.
- Usar primeiro um Preview Deployment a partir da branch de trabalho; não promover a produção antes dos testes de aceitação.
- O repositório ainda não contém lockfile pnpm versionado. O CI usa `pnpm install --no-frozen-lockfile`, pelo que a resolução de dependências ainda não é reproduzível. Gerar e versionar `pnpm-lock.yaml` antes de ligar o repositório ao Vercel.
- Não criar um projecto de produção nem fazer deploy de produção enquanto as migrações e os testes de aceitação estiverem pendentes.

## Variáveis necessárias

Configurar nos ambientes Vercel, nunca no Git:

- `APP_URL`: origem HTTPS exacta do deployment.
- `NEXT_PUBLIC_SUPABASE_URL`.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- `SUPABASE_SECRET_KEY`: apenas server-side; nunca expor no browser.
- `DATABASE_URL`: necessária apenas para os caminhos que efectivamente usam Prisma; validar o uso antes de a tornar obrigatória no deployment.
- `AUTOMATION_WORKER_SECRET`: necessário apenas quando o worker for activado e agendado.
- Variáveis `AI_CORE_*`: manter ausentes ou não configuradas enquanto o assistente estiver desactivado; só configurar após provisionamento e validação da integração.

Nunca colocar segredos em variáveis `NEXT_PUBLIC_*`, commits, logs ou respostas da API.

## Supabase Auth

Quando o URL de Preview/Production estiver definido:
1. Configurar o Site URL de produção.
2. Adicionar explicitamente os Redirect URLs de Preview e Production necessários, incluindo `/auth/callback` e `/reset-password`.
3. Testar convite, login, logout, refresh de sessão e recuperação de palavra-passe.
4. Confirmar que utilizadores autenticados sem registo/atribuição válida recebem acesso negado.
5. Activar a protecção contra palavras-passe comprometidas no Supabase Auth e rever os avisos de segurança.

## Gate de produção — ordem obrigatória

1. Rever migrações 015–025, dependências, grants, RLS, funções `SECURITY DEFINER`, triggers, constraints e rollback.
2. Aplicar as migrações aprovadas no projecto Supabase correcto, com backup e registo da versão aplicada.
3. Gerar novamente os tipos TypeScript a partir do schema aplicado e reconciliá-los com `packages/db/src/database.types.ts`.
4. Executar testes de integração reais: isolamento Cliente A/Cliente B, operador atribuído, utilizador cliente, permissões, persistência, auditoria, idempotência e concorrência.
5. Validar cada fluxo de ponta a ponta: onboarding/contrato, pedidos, workforce, payroll, academy, notificações e automação.
6. Implementar ou declarar explicitamente fora do primeiro release os domínios ainda sem API/fluxo completo (compliance, offshore, CV Builder, billing e conectores externos).
7. Configurar e testar worker, segredo, agendamento, retries, dead-letter, observabilidade e alertas. Não activar o controlo de automação antes disto.
8. Fazer Preview Deployment e testes de aceitação, incluindo auth, uploads se aplicável, erros de runtime e comportamento móvel.
9. Só depois aprovar merge para `main`, configurar domínio e promover a produção.

## Validação antes de publicar

Actualmente o CI instala com `pnpm install --no-frozen-lockfile` porque o repositório não tem lockfile. Antes do release, gerar e versionar `pnpm-lock.yaml`; depois exigir instalação congelada:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

As migrações SQL devem ser revistas e aplicadas separadamente, com cópia de segurança e confirmação do projecto de destino. Não usar `prisma db push` nem seeds em produção.
