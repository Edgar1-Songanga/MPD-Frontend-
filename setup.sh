#!/usr/bin/env bash

set -Eeuo pipefail

echo "Magestade Pura Digital — ambiente de desenvolvimento"
echo

if ! command -v node >/dev/null 2>&1; then
  echo "Erro: instala Node.js 20 ou superior."
  exit 1
fi

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Erro: esta plataforma requer Node.js 20 ou superior."
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "Erro: instala pnpm 8 ou superior."
  exit 1
fi

echo "A instalar dependências..."
pnpm install

if [ ! -f .env.local ]; then
  if [ ! -f .env.example ]; then
    echo "Erro: .env.example não foi encontrado."
    exit 1
  fi
  cp .env.example .env.local
  echo "Foi criado .env.local. Configura os valores antes de iniciar a aplicação."
fi

echo
echo "Dependências instaladas."
echo "Antes de executar pnpm dev:"
echo "  1. Configura as variáveis necessárias em .env.local."
echo "  2. Confirma que o projecto e a base de dados apontam para o ambiente correcto."
echo "  3. Aplica migrações revistas através do processo de migração aprovado."
echo
echo "Este script não inicia serviços, não altera o esquema da base de dados"
echo "e não insere dados de demonstração automaticamente."
