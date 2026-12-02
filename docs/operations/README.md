# Operações e recuperação

## Controlo operacional

O painel institucional apresenta o estado dos serviços e módulos. Um módulo só pode ser activado depois de:
- backend implementado;
- persistência validada;
- autorização e RLS verificadas;
- testes aprovados;
- auditoria operacional disponível.

Os módulos em desenvolvimento permanecem desactivados. Não alterar directamente a tabela de controlo para contornar esta regra.

## Verificação de saúde

Consultar `GET /api/health`. O endpoint confirma a configuração de serviço e a capacidade de consultar a base de dados; não substitui monitorização de disponibilidade ponta-a-ponta.

## Alterações de base de dados

1. Confirmar o projecto e ambiente de destino.
2. Rever o SQL e o impacto sobre RLS, grants, funções e dados.
3. Garantir cópia de segurança.
4. Aplicar uma migração versionada.
5. Verificar migrações, políticas, privilégios e Security Advisor.
6. Registar o resultado da alteração.

## Incidentes

Preservar logs e correlation IDs, limitar o acesso afectado, evitar alterações destrutivas e registar a resolução na auditoria. Não colocar segredos ou dados pessoais em tickets.
