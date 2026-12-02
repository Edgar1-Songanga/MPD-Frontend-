# Processo de deployment

## Estado actual

O repositório tem CI para build e testes. Não existe, nesta auditoria, confirmação de um deployment público operacional.

## Variáveis necessárias

Configurar no ambiente de execução, nunca no Git:

- `APP_URL`: origem HTTPS exacta da aplicação.
- `NEXT_PUBLIC_SUPABASE_URL`.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- `SUPABASE_SECRET_KEY`: apenas server-side.
- `DATABASE_URL`: ligação usada pelo Prisma.

## Supabase Auth

Quando o domínio final estiver definido:
1. Configurar o Site URL.
2. Permitir os callbacks `/auth/callback` e `/reset-password` no domínio correcto.
3. Testar convite, login, logout e recuperação de palavra-passe.
4. Confirmar que utilizadores sem registo administrativo recebem acesso negado.

## Validação antes de publicar

```bash
pnpm install
pnpm build
pnpm test
```

As migrações SQL devem ser revistas e aplicadas separadamente, com cópia de segurança e confirmação do projecto de destino. Não usar `prisma db push` nem seeds em produção.
