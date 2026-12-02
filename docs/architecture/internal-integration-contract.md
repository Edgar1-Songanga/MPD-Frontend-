# Contrato de integração interna

## Objectivo

A plataforma institucional deve integrar serviços internos sem acoplar os módulos de negócio a endpoints, fornecedores ou credenciais específicas. O primeiro adaptador interno a preparar é o de Marka Zion.

## Estado actual

Foi criado o pacote `@magestade/domains-integrations` com:
- contrato tipado para conectores internos e conectores por cliente;
- capacidades explícitas por conector;
- contexto de execução com tenant, actor, correlation ID e idempotency key;
- referência opaca a segredo, sem transportar credenciais em texto simples;
- estados de saúde e resultados de execução;
- registry que rejeita chaves duplicadas e metadados/capacidades inválidos;
- testes para registo, resolução, duplicação e cópia defensiva de metadados.

Ainda não existe um adaptador funcional para Marka Zion. O repositório não contém código, URL de API, especificação OpenAPI, contrato de eventos ou mecanismo de autenticação desse serviço. Não foram inventados endpoints nem credenciais.

## Contrato necessário para o adaptador Marka Zion

Antes de implementar chamadas reais, o serviço deve disponibilizar e confirmar:
1. URL base por ambiente (sandbox e produção) e versão da API.
2. Método de autenticação, rotação de credenciais e scopes mínimos.
3. Operações permitidas, schemas de pedido/resposta e limites de tamanho.
4. Eventos/webhooks, assinatura, timestamp, prevenção de replay e política de retries.
5. Chaves de idempotência e comportamento perante pedidos repetidos.
6. Timeouts, rate limits, códigos de erro e política de indisponibilidade.
7. Dados pessoais tratados, finalidade, retenção e localização do processamento.

## Regras de segurança e operação

- O tenant e o actor são sempre determinados pela sessão e pelas atribuições verificadas no backend, nunca por valores confiados ao browser.
- Segredos são guardados num secret manager; a base de dados guarda apenas uma referência opaca.
- Cada operação usa correlation ID e idempotency key persistentes.
- O worker executa apenas conectores registados e operações allowlisted.
- Webhooks exigem validação criptográfica e protecção contra replay antes de entrarem na outbox.
- Respostas externas são validadas antes de alterar registos internos.
- Falhas transitórias podem ser repetidas com backoff; falhas permanentes seguem para dead-letter e revisão operacional.
- A integração não recebe permissões para ler dados de outros clientes.
- Nenhum conector interno é activado em produção antes de testes de contrato, segurança, idempotência, observabilidade e recuperação.

## Próximo passo técnico

Com o contrato oficial de API e autenticação de Marka Zion, implementar o adaptador concreto e os testes de contrato no pacote criado, ligar o adaptador ao worker allowlisted e validar o fluxo completo em sandbox. Até lá, o registry é apenas a fronteira de arquitectura; não representa uma integração activa.
