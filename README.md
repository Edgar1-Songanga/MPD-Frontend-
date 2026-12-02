# Magestade Pura Digital

Plataforma corporativa para gestão e operação empresarial.

## Estrutura técnica

O repositório está organizado como monorepo com pnpm e Turbo:

- `apps/web`: aplicação web Next.js.
- `packages/db`: schema Prisma e tipos gerados da base de dados.
- `packages/core`: capacidades transversais, permissões, eventos e erros.
- `packages/domains`: módulos funcionais da plataforma.
- `packages/integrations`: adaptadores de integração.
- `packages/ui`: componentes partilhados da interface.
- `packages/types` e `packages/utils`: tipos e utilitários partilhados.
- `supabase/migrations`: histórico SQL versionado do controlo institucional.

A presença de um pacote ou directório não significa, por si só, que a respectiva funcionalidade esteja concluída ou pronta para produção. O estado de cada módulo é controlado separadamente.

## Requisitos

- Node.js 20.9 ou superior.
- pnpm 9 ou superior.

## Configuração local

1. Instala as dependências:

   ```bash
   pnpm install
   ```

2. Cria o ficheiro local de configuração:

   ```bash
   cp .env.example .env.local
   ```

3. Configura as variáveis:
   - `NEXT_PUBLIC_SUPABASE_URL`: URL pública do projecto Supabase.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: chave publicável, adequada ao browser.
   - `SUPABASE_SECRET_KEY`: chave secreta, exclusivamente no servidor.
   - `APP_URL`: URL exacto da aplicação para callbacks de autenticação.
   - `DATABASE_URL`: ligação PostgreSQL usada pelo cliente Prisma.

   Nunca coloques `SUPABASE_SECRET_KEY` em variáveis `NEXT_PUBLIC_*`, no código do browser ou no repositório.

4. No Supabase Auth, configura o Site URL e permite o callback `/auth/callback` para o domínio exacto da aplicação. Sem essa configuração, convites e recuperação de palavra-passe podem não regressar à aplicação.

5. Inicia a aplicação:

   ```bash
   pnpm --filter @magestade/web dev
   ```

## Construção e testes

```bash
pnpm build
pnpm test
```

A integração contínua executa os mesmos comandos em cada actualização da branch de trabalho.

## Base de dados e segurança operacional

O controlo institucional usa Supabase Auth, Row Level Security, permissões atribuídas no servidor e funções SQL privilegiadas com execução restrita.

As alterações privilegiadas devem passar pelos endpoints de backend e pelas funções SQL auditadas. Não executar `prisma db push`, seeds ou migrações Prisma contra a base de dados gerida.

As migrações SQL devem ser revistas, versionadas e aplicadas pela sequência aprovada. O script `setup.sh` instala dependências e prepara o ficheiro local de ambiente; não altera o esquema nem insere dados de demonstração.

## Estado de implementação

Os módulos têm estados de implementação distintos. Um módulo só pode ser activado no controlo operacional depois de o seu backend, persistência, autorização e testes terem sido validados. Não declarar prontidão para produção sem resultados verificáveis de build, testes, segurança e operação.
