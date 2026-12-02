# Configuração de desenvolvimento

## Requisitos

- Node.js 20 ou superior
- pnpm 8 ou superior

Docker só é necessário se um serviço local específico da configuração de desenvolvimento o exigir.

## Instalação

```bash
pnpm install
cp .env.example .env.local
```

Preenche `.env.local` com as credenciais do ambiente correcto. Não partilhes nem comites este ficheiro.

## Executar a aplicação web

```bash
pnpm --filter @magestade/web dev
```

A aplicação Next.js fica disponível, por defeito, em http://localhost:3000.

## Base de dados

Antes de executar qualquer comando Prisma, confirma cuidadosamente o valor de `DATABASE_URL` e, quando aplicável, `DIRECT_URL`.

Não uses `prisma db push` nem seeds automáticos em ambientes partilhados ou de produção. As alterações de esquema devem ser revistas, versionadas como migrações e aplicadas pelo processo aprovado para o ambiente de destino.

## Diagnóstico

- Confirma `node --version` e `pnpm --version`.
- Confirma que as variáveis obrigatórias estão definidas sem imprimir os seus valores.
- Consulta os logs da aplicação e do serviço de base de dados.
- Não declares um build ou teste como aprovado sem executar o comando e verificar o resultado.
