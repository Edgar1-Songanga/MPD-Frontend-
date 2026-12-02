# Auditoria de módulos e integração — 2026-12-02

## Âmbito e método

Esta avaliação foi feita sobre a branch `foundation/production-readiness-2026-12-02`, commit-base `a1b8173ed6dc3b9a16498de6134c558596890414`. Foi inspeccionada a árvore completa do repositório (261 entradas), os pacotes de domínio, rotas web/API, camada transversal e modelos de dados. Esta é uma fotografia técnica do código nesta branch; não é uma declaração de prontidão para produção.

Critérios:
- **Estrutura**: pacote, rota ou modelo existe.
- **Lógica**: há regras de negócio executáveis.
- **Persistência**: existe implementação ligada à base de dados real.
- **Integração**: existe fluxo demonstrável com outros módulos.
- **Validação**: existem testes adequados e evidência de execução.

## Inventário confirmado

| Área | Evidência encontrada nesta branch | Estado comprovado |
|---|---|---|
| Workforce | Pacote, caso de uso `CreateEmployeeUseCase`, teste unitário e rota API de colaboradores | Parcial. O caso de uso valida dados, consulta permissão, chama uma interface de escrita e publica evento; a rota GET/POST responde HTTP 501 e não liga o caso de uso a persistência real. |
| Academy | Apenas `package.json` no pacote de domínio | Estrutura de pacote; sem lógica de domínio, API ou persistência própria identificada. |
| Billing | Apenas `package.json` no pacote de domínio; existe modelo Prisma legado `Invoice` | Estrutura e modelo legado; sem fluxo de facturação operacional identificado. |
| Incidents | Apenas `package.json` no pacote de domínio; existe modelo Prisma legado `Incident` | Estrutura e modelo legado; sem fluxo operacional identificado. |
| Offshore | Apenas `package.json` no pacote de domínio | Estrutura de pacote; sem lógica, API ou persistência própria identificada. |
| Compliance | Apenas `package.json` no pacote de domínio | Estrutura de pacote; sem lógica, API ou persistência própria identificada. |
| Payroll | Não existe pacote, rota, serviço ou modelo de processamento salarial na árvore inspeccionada. A documentação existente descreve-o como sistema separado. | Não implementado neste repositório; não deve ser apresentado como motor integrado. |
| CV Builder | Não foi encontrado pacote, rota, serviço, página ou modelo identificável na árvore inspeccionada. | Não comprovado neste repositório. |
| Integrações externas | Adaptadores banking, government e universal | Não reais: os métodos devolvem estados fixos (`processed`, `submitted`, `synced`) sem chamadas a fornecedores, autenticação, timeout, idempotência ou reconciliação. |
| Controlo institucional | Páginas e APIs de empresa, administradores, permissões, auditoria e operações; funções SQL auditadas e RLS | Base funcional existente; requer testes de ponta a ponta e validação de configuração antes de produção. |

## Interface e navegação

A rota dinâmica `/workspace/[id]/[module]` reconhece Workforce, Academy, Billing, Incidents, Offshore e Compliance. Para estes módulos, a página consulta o registo em `platform_operation_controls` e apresenta o estado operacional/implementação. Não executa as operações de negócio desses motores. A existência da rota ou do link de navegação não equivale à existência do módulo.

Na árvore da aplicação, a única rota API de domínio encontrada é `/api/workforce/employees`; as restantes APIs presentes pertencem ao controlo institucional e à saúde da aplicação.

## Camada transversal e integração

- O `EventBus` actual é um dispatcher em memória do processo. O próprio código declara que não é uma fila durável nem um transactional outbox. Não garante entrega após reinício nem atomicidade entre gravação e publicação.
- O `PermissionService` depende de um repositório confiável do lado do servidor, o que é a direcção correcta; ainda é necessário comprovar um adaptador concreto usado por cada caso de uso.
- O antigo `JWTHandler` está marcado como deprecated e não deve ser usado para autenticação da plataforma; Supabase Auth é a fonte autoritativa.
- O schema Prisma contém modelos empresariais antigos (`Company`, `User`, `Employee`, `Attendance`, `Course`, `Enrollment`, `Invoice`, `Incident`, `AuditLog`) e modelos do controlo institucional Supabase. Não foi demonstrado que as tabelas empresariais antigas estejam criadas e protegidas na base de dados Supabase activa. Não executar `prisma db push` nem migrações Prisma para tentar resolver esta diferença.
- A relação `Enrollment.employeeId` não tem relação Prisma declarada com `Employee`; `Employee.ssn` tem unicidade global, potencialmente incompatível com isolamento multiempresa; estas decisões exigem revisão antes de qualquer migração.
- O teste existente de Workforce valida o caso de uso com dependências simuladas; não comprova integração HTTP, persistência PostgreSQL, RLS ou publicação durável de eventos.

## Dependências de negócio a desenhar e validar

Estas são dependências propostas para análise, não funcionalidades já existentes:
1. Workforce como registo mestre de colaboradores e relações laborais.
2. Attendance, ausências, escalas e atribuições operacionais ligados ao colaborador e à organização.
3. Payroll consumindo dados aprovados de colaboradores, assiduidade, remuneração e regras legais, com reconciliação e trilho de auditoria.
4. Academy associando formação, qualificações e certificados ao colaborador.
5. Offshore associando mobilização, local, rotação, check-in/out, requisitos de segurança e documentação às pessoas e contratos relevantes.
6. Compliance cruzando obrigações, evidências, validade documental, incidentes e auditorias.
7. Billing e Incidents ligados à organização e aos processos que lhes dão origem, sem duplicar a fonte dos dados.
8. CV Builder, caso faça parte do âmbito aprovado, com dados pessoais segregados, consentimento, controlo de exportação e retenção.

As relações finais devem ser confirmadas com os requisitos funcionais e legais antes de criar tabelas ou contratos de API.

## Bloqueios prioritários

1. Definir o modelo de dados canónico multiempresa e a fronteira entre o controlo institucional e os dados operacionais.
2. Implementar persistência real e RLS para cada domínio, com chaves estrangeiras, índices, restrições e migrações versionadas.
3. Ligar as rotas aos casos de uso e repositórios concretos; eliminar respostas placeholder apenas quando a operação estiver realmente implementada.
4. Criar contratos de eventos versionados e transactional outbox/inbox, com idempotência, retries, dead-letter handling e observabilidade.
5. Implementar os módulos em falta sem apagar os pacotes ou rotas existentes.
6. Substituir adaptadores de integração simulados por conectores reais apenas após definir fornecedor, credenciais, ambiente sandbox, callbacks e reconciliação.
7. Acrescentar testes unitários, integração com PostgreSQL/Supabase, autorização/RLS e fluxos ponta a ponta.

## Próxima sequência de execução

1. Fechar o modelo canónico de organização, utilizador, colaborador, contrato e centro de custo.
2. Completar Workforce como primeiro fluxo vertical real, incluindo API, persistência, autorização, auditoria e testes.
3. Usar esse fluxo como contrato comum para Academy, Offshore, Compliance, Incidents e Billing.
4. Só então integrar processamento salarial e quaisquer outros motores externos, sem fingir que estão presentes neste repositório.
5. Validar cada módulo antes de o marcar como disponível no controlo operacional.

**Regra:** nenhum módulo será marcado como disponível com base apenas na existência de um directório, uma página, uma tabela ou um teste com mocks.


## Verificação da base de dados Supabase activa

Inspecção directa do projecto Supabase activo em 2026-12-02:

- Foram encontradas 7 tabelas no schema `public`: `platform_company`, `platform_admins`, `platform_products`, `platform_audit_logs`, `platform_permissions`, `platform_role_permissions` e `platform_operation_controls`.
- Todas as 7 tabelas têm RLS activo.
- Não foram encontradas tabelas operacionais de colaboradores, assiduidade, cursos, inscrições, facturas, incidentes, offshore, compliance ou processamento salarial no schema `public`.
- A base de dados contém o controlo institucional e administrativo; não contém ainda a persistência operacional dos domínios listados nesta auditoria.
- Foram confirmadas 15 migrações aplicadas, até à protecção do último administrador activo.

Estado dos controlos operacionais consultados na base de dados:

| Chave | Estado operacional | Estado de implementação |
|---|---|---|
| academy | disabled | in_development |
| billing | disabled | in_development |
| compliance | disabled | in_development |
| incidents | disabled | in_development |
| offshore | disabled | in_development |
| workforce | disabled | in_development |
| administrator_management | enabled | available |
| audit_logging | enabled | available |
| company_configuration | enabled | available |
| identity_access | enabled | available |
| platform_operations | enabled | available |

Esta configuração está alinhada com a evidência de código: os domínios operacionais continuam desactivados e em desenvolvimento. **Não alterar estes estados para enabled antes de existir implementação e validação real.**

## Alertas de segurança e operação observados

- O Supabase Security Advisor reporta a protecção contra palavras-passe comprometidas como desactivada. Deve ser activada nas definições de Auth antes de produção e depois verificada.
- O linter reporta dez índices ainda não utilizados. Não os remover automaticamente: a base de dados tem volume muito baixo e a utilização dos índices ainda não é representativa.
- A existência de RLS nas sete tabelas institucionais não prova isolamento dos futuros dados operacionais; cada novo domínio precisará das suas próprias políticas e testes negativos de acesso entre organizações.


## Actualizações posteriores — fundação multiempresa, automação e SEO

A auditoria acima continua a descrever o estado da base de dados activa e dos módulos de domínio no momento da verificação. Entretanto, foram preparadas alterações adicionais na branch de trabalho:

- Foi criado um schema versionado, ainda não aplicado, para organizações cliente, membros do cliente, operadores internos atribuídos por cliente, catálogo de serviços, contratos, serviços contratados, pedidos, auditoria do cliente e entregáveis.
- Foram definidos estados iniciais conservadores: Workforce, Payroll, Academy, Compliance, Offshore, CV e Integrações permanecem como serviços planeados; os controlos de Payroll, CV Builder, integrações externas, portal do cliente e motor de automação ficam desactivados/em desenvolvimento.
- A camada de automação passou a incluir contratos versionados, idempotência por cliente, orquestração de handlers, tentativas, retries limitados e gates de aprovação. A criação da execução e do gate de aprovação foi definida como uma operação atómica no contrato do repositório.
- Os workers têm funções SQL de claim com SKIP LOCKED, acessíveis apenas a service_role. O claim de execuções recupera leases expiradas.
- As páginas de autenticação e o dashboard passam a emitir noindex; robots.ts exclui API, autenticação, administração e workspaces privados. O sitemap e o SEO de conteúdo público ficam para quando existir landing page e domínio canónico confirmado.

### Validação transaccional e isolamento

A migração foi executada apenas dentro de uma transacção de teste e revertida com ROLLBACK. Não foi aplicada à base de dados activa. Os testes simulados produziram:

| Verificação | Resultado |
|---|---:|
| Utilizador do Cliente A vê organizações | 1 |
| Utilizador do Cliente A vê o Cliente B | 0 |
| Pedido criado por utilizador autorizado | submitted |
| Operador atribuído ao Cliente A vê organizações | 1 |
| Operador atribuído ao Cliente A vê o Cliente B | 0 |
| Utilizador autenticado pode definir directamente o estado do pedido | false |
| Utilizador autenticado pode ler payloads de automação | false |
| Utilizador autenticado pode executar RPC de claim | false |
| service_role pode executar RPC de claim | true |
| Todas as 14 tabelas propostas têm RLS activo | true |

A validação de segurança foi feita com identidades de teste dentro da transacção e todos os dados foram revertidos. A base de dados activa continua com as 7 tabelas institucionais e 15 migrações aplicadas, conforme a secção anterior.

### Limites que permanecem

Esta fundação não significa que os módulos de negócio estejam concluídos. Continuam por implementar e testar:
- Adaptador Supabase concreto para o repositório de automação.
- Endpoint autenticado de worker e agendamento.
- API de decisão de aprovações e API de pedidos do cliente.
- Portal do cliente e gestão de membros.
- Persistência real e fluxos verticais de Workforce, Payroll, Academy, Compliance, Offshore, CV Builder e integrações externas.
- Testes ponta a ponta em ambiente de desenvolvimento após aplicação controlada da migração.

Nenhum destes serviços foi activado nem apresentado como operacional.


### Evolução adicional do motor de automação

- Foi acrescentado um repositório Supabase do lado do servidor para persistir execuções, tentativas, estados, resultados e verificações de aprovação.
- Foi acrescentado um RPC transaccional que cria a execução e, quando exigido, o registo de aprovação na mesma transacção. A política REQUIRED não pode ser contornada por um pedido que indique approval_required=false.
- Foi acrescentado um endpoint interno de dispatch protegido por segredo Bearer, com comparação em tempo constante, limite de lote, verificação do controlo operacional, validação de payload, idempotência através do RPC, retries e dead-letter.
- O endpoint está protegido por configuração e controlo operacional: sem AUTOMATION_WORKER_SECRET e sem o controlo automation_engine em enabled/available, não executa.
- Ainda não existe agendamento Vercel confirmado nem um worker de execução com handlers reais de domínio. O dispatch converte eventos outbox em execuções; não executa por si só Payroll, Workforce ou qualquer outro serviço.

Teste transaccional adicional do RPC:
- Primeira submissão: created=true.
- Segunda submissão com a mesma chave: created=false.
- Total persistido durante o teste: 1 execução e 1 aprovação pendente.
- Estado inicial da execução: waiting_approval.
- Toda a operação foi revertida com ROLLBACK.


### Portal do cliente e pedidos de serviço

- Foi criado um contexto de autenticação independente para membros de organizações cliente, separado do contexto de administrador da plataforma.
- O pós-login passa a encaminhar administradores activos para o centro de controlo e utilizadores com membership activa para a área do cliente.
- Foi criado o esqueleto protegido do portal, com consulta de contratos e pedidos, e um estado explícito de indisponibilidade enquanto o controlo client_portal permanecer desactivado.
- Foi criada uma API de consulta/submissão de pedidos de serviço. O servidor valida a membership; a base de dados volta a validar RLS, serviço contratado, contrato activo, organização activa e papel do utilizador.
- O papel viewer é de leitura; owner, admin e approver podem submeter pedidos. O cliente não pode escolher o estado do pedido.
- A inserção de pedido cria automaticamente um registo de auditoria na mesma transacção, com correlation_id e sem copiar conteúdo pessoal desnecessário.

Teste RLS/auditoria transaccional:
- Pedido do owner: estado submitted.
- Registo de auditoria criado: 1.
- Cliente A não consegue consultar Cliente B: 0 registos.
- Viewer não consegue submeter pedido: bloqueado.
- Operador atribuído consegue consultar apenas Cliente A: 1 organização; Cliente B: 0.
- Todos os dados e identidades de teste foram revertidos com ROLLBACK.

O portal e a API estão preparados, mas não estão activos: o controlo client_portal permanece staged como disabled/in_development e a migração não foi aplicada à base de dados activa.


### Workforce — primeira vertical operacional preparada

Foi acrescentada a migração 016, ainda não aplicada à base activa, com:
- Registos de colaboradores por cliente, número de colaborador único por cliente e estado de vínculo.
- Registos de assiduidade por colaborador/data, com validação de horários e estado de emprego.
- Leitura do lado do cliente limitada aos papéis owner, admin e approver; viewer não consulta dados de colaboradores.
- Escrita canónica limitada a operadores internos com atribuição activa e nível operate/approve, ou a administradores com permissão global.
- Sem recolha de número de identificação civil, SSN ou data de nascimento nesta primeira versão; a minimização de dados pessoais é intencional.
- Auditoria automática de criação/actualização e eventos duráveis na outbox para colaboradores e assiduidade, na mesma transacção.
- API de colaboradores (GET/POST/PATCH), API de assiduidade (GET/POST), área operacional por cliente e endpoint de consulta read-only para o portal do cliente.

Validação SQL transaccional:
- Operador atribuído criou colaborador e registo de assiduidade.
- Auditoria de colaborador e assiduidade criada.
- Quando existe definição de automação activa para o evento, a operação gera um evento outbox com approvalRequired=true para políticas REQUIRED.
- A leitura de colaboradores ficou isolada por cliente.
- O cliente não pode criar directamente o registo canónico; essa execução permanece com operadores atribuídos.
- Dados de teste revertidos com ROLLBACK.

O módulo Workforce continua desactivado/em desenvolvimento no controlo operacional. A migração 016 e as APIs não foram activadas em produção; a área operacional mostra explicitamente o estado indisponível enquanto o controlo não for aprovado.


### Fundamentos dos restantes serviços contratados

A migração 017 prepara tabelas por cliente para:
- Payroll: períodos e componentes em unidades monetárias menores (inteiros), sem fórmulas fiscais ou cálculo legal inventado.
- Academy: programas, modalidades e inscrições ligadas aos colaboradores do cliente.
- Compliance: obrigações, prazos, níveis de risco e metadados de evidência documental.
- Offshore: atribuições e rotações ligadas a colaboradores, sem recolha de passaportes ou dados migratórios nesta fundação.
- CV Builder: perfis com consentimento explícito, referência de consentimento e prazo de retenção obrigatório.
- Integrações: ligações e execuções com referência a segredo externo; não são guardadas chaves, tokens ou passwords em texto simples.

As 11 tabelas têm RLS, leitura por papel/atribuição, escrita apenas por operadores autorizados, auditoria automática e publicação transaccional de eventos para o motor de automação. As integrações são invisíveis aos utilizadores cliente nesta fase; a configuração fica reservada aos operadores autorizados.

Teste transaccional das seis áreas:
- Operador atribuído criou um registo em cada domínio.
- Owner do Cliente A consultou Payroll, Academy, Compliance, Offshore e CV do próprio cliente.
- Owner não consultou configurações de integrações.
- Viewer consultou Academy, mas não Payroll.
- Cliente B não consultou dados do Cliente A.
- Operador atribuído consultou a configuração de integração do seu cliente.
- Todos os dados de teste foram revertidos com ROLLBACK.

Limites importantes: estes são modelos de dados e controlos de acesso, não módulos de negócio concluídos. Continuam por implementar APIs e interfaces próprias, motor de cálculo e validação legal de Payroll, workflows de formação e certificados, regras e evidências de Compliance, operações e documentação Offshore, geração de CV e gestão de consentimento/eliminação, conectores reais e políticas de armazenamento privado. Os serviços continuam planeados/desactivados.


### Automação dos pedidos do cliente

A submissão de um pedido de serviço contratado gera, na mesma transacção, auditoria do cliente e um evento na outbox quando existe uma definição de automação activa correspondente ao tipo de pedido. O evento transporta apenas o identificador do pedido, tipo e contexto de correlação; não copia a descrição potencialmente sensível. O teste transaccional confirmou uma submissão, um registo de auditoria, um evento outbox e approvalRequired=true para uma definição REQUIRED. Tudo foi revertido.


### Portal do cliente — submissão de pedidos

O portal passou a apresentar um formulário para pedidos associados a serviços que estejam simultaneamente activos no contrato e disponíveis no catálogo. O formulário não permite pedir serviços planeados, suspensos ou fora da validade contratual. A lista é filtrada também pelo papel do membro: apenas owner, admin e approver recebem opções para submeter pedidos.

A API de submissão valida a origem da chamada (same-origin), identidade e associação activa, papel permitido, formato e limites dos campos, serviço contratado e idempotência. O identificador de idempotência é preservado em tentativas repetidas no mesmo formulário. O evento de automação é criado pela trigger transaccional já registada na migração 017.

Limite: a submissão e o acompanhamento do estado estão preparados no código, mas o portal permanece bloqueado pelo controlo operacional até à aplicação das migrações, configuração de ambiente e validação integral em ambiente controlado.


### Fila operacional de pedidos

Foi criada uma fila interna de pedidos de serviço. Administradores com permissão global de gestão podem consultar a fila global; os restantes operadores só consultam pedidos dos clientes para os quais têm atribuição activa. A consulta usa o cliente de serviço no servidor e não expõe credenciais ao browser. A fila é de leitura nesta fase: a triagem e transições de estado serão implementadas através de operações auditadas, não por actualizações directas do browser.


### Ciclo de vida dos pedidos e aprovação

A migração 018 prepara transições de estado por função SECURITY DEFINER, com actor verificado como administrador activo, atribuição operacional activa, matriz de transições permitidas e aprovação separada. A transição de um pedido em estado awaiting_approval para execução exige operador com nível approve ou gestor global. Cada mudança de estado gera uma linha de auditoria com estado anterior, estado novo, actor e correlação; as notas operacionais não são copiadas para o log.

A API interna exige sessão autenticada, origem same-origin, acesso ao cliente e nível operacional. A fila apresenta controlos apenas a operadores com nível operate/approve ou gestores globais. A migração foi executada apenas dentro de uma transacção de teste seguida de ROLLBACK: o operador fez triagem e solicitou aprovação; a tentativa de avançar sem nível approve foi bloqueada; o aprovador autorizado avançou o pedido; foram gerados três registos de auditoria de mudança de estado. Nenhuma migração foi aplicada à base activa.


### Onboarding de clientes e controlo de contratos

A migração 019 prepara operações server-only e auditadas para criar organizações cliente com contrato pendente de assinatura, associar os serviços previstos, activar contrato após registo da data e referência da evidência assinada, atribuir operadores activos e gerir membros existentes. Todas as funções validam o actor como administrador activo com permissão clients.manage; não existem endpoints de escrita directa nas tabelas.

A interface interna agora inclui:
- Registo de cliente e contrato pendente de assinatura.
- Selecção de serviços a incluir no contrato, sem os activar operacionalmente.
- Vista de organização, contratos e serviços associados.
- Activação de contrato apenas após registo da evidência documental verificada.
- Ligações para o espaço operacional e Workforce.

A validação transaccional de 015–019 confirmou criação da organização em onboarding, contrato pending_signature, dois serviços associados, atribuição de operador, associação de membro e activação do contrato com mudança da organização para active. Foram gerados cinco registos de auditoria. A transacção terminou em ROLLBACK. O identificador da evidência de assinatura é apenas uma referência registada; o upload, armazenamento privado e verificação criptográfica/documental ainda carecem de integração própria.

A migração 019 e as migrações anteriores continuam staged no GitHub; nenhuma foi aplicada à base de dados activa.


A migração 019 foi novamente validada após acrescentar verificações que impedem activar contratos expirados ou sem pelo menos um serviço activo. A execução conjunta das migrações 015–019 em transacção de ensaio terminou sem erros e foi revertida. A base activa continua sem estas migrações.


### Primeira automação executável e notificações

A migração 020 prepara notificações internas por destinatário, com RLS que só permite consulta pelo destinatário e permissão de actualização limitada ao campo read_at. Foram registadas sete definições versionadas, uma por serviço, para o evento de submissão de pedido. Estas definições executam apenas a criação de notificações internas; não enviam email, não processam salários e não chamam APIs externas.

Foi implementado um worker de execução separado do dispatcher da outbox. O dispatcher transforma eventos transaccionais em execuções idempotentes; o worker reclama execuções com SKIP LOCKED, valida a definição contra uma allowlist, executa o handler de notificação, regista tentativas e aplica retry/backoff. O worker exige AUTOMATION_WORKER_SECRET ou CRON_SECRET e o controlo automation_engine em estado enabled/available. Continua bloqueado por defeito e não existe ainda agendamento cron configurado.

Teste transaccional conjunto 015–020:
- Pedido de serviço criado e evento adicionado à outbox.
- Evento convertido numa execução idempotente.
- Execução reclamada e concluída.
- Duas notificações criadas: confirmação para o requerente e aviso para o operador atribuído.
- Uma definição por cada um dos sete serviços.
- Toda a transacção foi revertida com ROLLBACK.

A interface agora inclui um centro de notificações interno e uma feed no portal do cliente, com marcação individual de leitura. O motor continua fechado até às migrações, configuração de segredo, agendamento e validação operacional.


Teste de segurança das notificações: o destinatário consultou a sua notificação; outro utilizador não obteve qualquer linha; o destinatário conseguiu actualizar apenas read_at; a tentativa de alterar o título foi bloqueada por privilégio de coluna. A transacção de teste foi revertida.


Os endpoints de dispatch e execução também aceitam GET autenticado, compatível com invocação por agendador gerido que envie Authorization: Bearer CRON_SECRET. A configuração efectiva do cron, a variável secreta e o estado operacional continuam pendentes; os endpoints não são chamados automaticamente enquanto esses elementos não estiverem configurados.


### Workforce — ciclo de vida do colaborador

A página operacional agora permite alterar o estado do colaborador com base numa matriz explícita: draft → active; active → on_leave/suspended/terminated; on_leave → active/suspended/terminated; suspended → active/terminated; terminated é final. Isto fecha o bloqueio em que os registos eram criados como draft, mas não existia controlo visual para os activar e, consequentemente, habilitar a assiduidade.

Teste transaccional: operador atribuído criou colaborador em draft; o registo de assiduidade foi bloqueado; após activar o colaborador, a assiduidade foi aceite; em estado on_leave, uma marcação present foi bloqueada e leave foi aceite; membro viewer não consultou nem inseriu registos Workforce. Foram gerados cinco registos de auditoria. Tudo foi revertido.


### Payroll — preparação e aprovação com separação de funções

A migração 021 prepara aprovação dual-control para períodos de Payroll. O operador pode criar o período, adicionar rubricas e submetê-lo a revisão. A aprovação exige um segundo operador com nível approve ou gestor global; o criador do período não pode aprovar o próprio trabalho. Depois de aprovado, o período e as rubricas ficam bloqueados para edição directa.

As APIs validam cliente, atribuição, estado do período, moeda e campos. Os montantes são recebidos e persistidos como strings de inteiros em unidades monetárias mínimas, evitando perda de precisão JavaScript/IEEE-754. A base de dados impede criação directa de períodos já aprovados, alterações directas ao estado/autor de aprovação e inserção/edição de rubricas depois da saída do estado draft. Os campos created_by e updated_by são derivados da sessão autenticada quando a operação vem de um utilizador.

Teste transaccional:
- Operador criou período e rubrica com montante de 18 dígitos sem perda de precisão.
- Tentativa de criar período já aprovado foi bloqueada.
- Criador enviou para revisão, mas não conseguiu aprovar o próprio período.
- Aprovador distinto aprovou.
- Actualização directa de estado e nova rubrica após aprovação foram bloqueadas.
- O actor de criação foi derivado da sessão, ignorando o valor falsificado enviado no insert.
- Tudo foi revertido com ROLLBACK.

Limites deliberados: esta versão prepara e aprova dados; não calcula salário líquido, impostos, contribuições legais, retenções ou pagamentos. O processamento depende de regras validadas para cada jurisdição e integração bancária/financeira. O controlo Payroll permanece desactivado.


A validação adicional do Payroll confirmou que a moeda de cada rubrica tem de coincidir com a moeda do período; uma tentativa de gravar rubrica noutra moeda foi bloqueada pela base de dados. O teste preservou exactamente o montante inteiro de 18 dígitos.


### Academy — publicação, capacidade e conclusão

A migração 022 prepara programas em rascunho, publicação apenas por aprovador/gestor global, inscrição de colaboradores activos, limite de capacidade com bloqueio concorrente e progressão de inscrições até conclusão. A base de dados bloqueia publicação directa, alteração de programa depois de publicado, inscrições em programas não publicados, excesso de capacidade e alterações directas ao progresso/estado. A conclusão exige 100% e regista o operador responsável e a data.

A interface interna inclui criação de programas, publicação controlada, inscrição de colaboradores, progresso e conclusão. O controlo Academy continua desactivado até à aplicação e validação operacional. Certificados, acreditações, conteúdos de curso, instrutores, avaliações e emissão documental ainda não estão implementados.

Teste transaccional:
- Operador criou programa em draft; tentativa de publicação sem aprovação foi bloqueada.
- Aprovador publicou o programa.
- Colaborador activo foi inscrito; a segunda inscrição excedendo capacidade foi bloqueada.
- Operador avançou a inscrição para enrolled e in_progress (50%).
- Tentativa de concluir abaixo de 100% foi bloqueada; conclusão a 100% foi aceite e identificou o actor.
- Viewer do cliente consultou o programa, mas não conseguiu alterar a inscrição.
- Criador do programa foi derivado da sessão autenticada.
- Toda a transacção foi revertida.


### Automação de eventos dos domínios geridos

A migração 023 acrescenta definições versionadas para eventos de Workforce, Payroll, Academy, Compliance, Offshore, CV e Integrações. O worker valida o módulo, tipo de evento e aggregate type contra uma allowlist; só depois executa o handler de notificação. O handler consulta apenas o registo necessário, filtra estados relevantes e notifica operadores atribuídos e membros do cliente com papéis autorizados. CV e Integrações ficam limitados aos operadores, sem expor detalhes sensíveis no texto da notificação.

O comportamento é idempotente por execução e destinatário. Eventos sem relevância operacional (por exemplo, rubricas individuais de Payroll ou programa ainda em rascunho) terminam sem notificação, evitando ruído. Nenhum destes handlers calcula salários, altera estado de conformidade, movimenta documentos, emite certificados ou executa integrações externas.


### Payroll — preparação e aprovação com segregação de funções

Foi acrescentada a camada inicial de operação Payroll para cada cliente:
- criação e consulta de períodos por cliente;
- criação de rubricas por colaborador, usando montantes inteiros em unidades monetárias mínimas (bigint no banco; strings na API para evitar perda de precisão);
- validação de que colaborador e período pertencem ao mesmo cliente;
- bloqueio de alteração de rubricas fora do estado draft;
- transições draft → review e review → approved, com possibilidade de devolver a draft ou cancelar;
- aprovação obrigatoriamente feita por operador diferente daquele que criou o período;
- registo de auditoria com actor e correlation ID.

A migração 021 foi testada em conjunto com as migrações 015–020 dentro de uma única transacção revertida. O teste criou um período e uma rubrica, confirmou que o preparador não consegue aprovar o próprio período, confirmou a aprovação por segundo operador, tentou uma alteração directa de estado por utilizador authenticated (bloqueada por privilégios de coluna/tabela) e verificou cinco entradas de auditoria. Resultado: aprovado pelo segundo operador; nenhuma alteração persistida porque o teste terminou em ROLLBACK.

A importação TypeScript de FormEvent é explícita (import type { FormEvent } from 'react') e os dois handlers de submissão de formulários usam FormEvent<HTMLFormElement>. O workflow CI do commit be754433c631d8829832e503ea872718c29fb3f3 terminou com sucesso (run 360).

Limites deliberados desta fase: não há ainda cálculo de salário bruto/líquido, imposto, INSS, benefícios, regras legais por jurisdição, fecho contabilístico, ficheiros bancários ou execução de pagamentos. Não activar Payroll até validar legislação aplicável, fórmulas com especialista local, controlos de reconciliação e testes de ponta a ponta. A aprovação de um período não equivale a pagamento.


### Automação — validação da cadeia de notificações de domínio

A revisão integrada confirmou que a migração 023 já contém a extensão da restrição de tipos de notificação e as definições versionadas e explicitamente allowlisted para eventos de Workforce, Payroll, Academy, Compliance, Offshore, CV e Integrações. A migração 020 mantém a configuração inicial das notificações de pedidos; a 023 acrescenta as notificações de domínio. Não foi mantida uma duplicação dessas definições na migração 020.

O worker valida o ID da automação, o módulo, o tipo de evento e a relação do agregado antes de executar o handler. Estes handlers apenas criam notificações internas; não executam pagamentos nem chamam fornecedores externos.

Teste transaccional com as migrações 015–023: a inserção de um colaborador produziu um evento na outbox; a definição de automação correspondente foi encontrada; uma execução referenciando essa definição foi criada; e uma notificação `client_domain_event` foi aceite pela tabela. Resultado: 1 evento, 1 definição e 1 notificação. A transacção foi revertida.

### Academy — publicação e conclusão de formação

A migração 022 acrescenta controlos de publicação de programas, capacidade de inscrições, elegibilidade de colaboradores activos e transições de inscrição com progresso e autoria de conclusão. A revisão de segurança substituiu os sinalizadores de sessão personalizados por uma verificação do papel `service_role` nas funções de transição, impedindo que o fluxo dependa de uma variável de sessão controlável pelo cliente.

Teste transaccional com as migrações 015–023: publicação directa por sessão authenticated foi bloqueada; publicação através da função protegida foi aceite por operador com nível approve; a capacidade máxima de uma inscrição foi respeitada; a inscrição passou por enrolled, in_progress (60%) e completed (100%); `completed_by` foi registado; e foram produzidas dez entradas de auditoria. Todos os dados de teste foram revertidos.


### Observabilidade da automação

Foi criada a página de consulta `/platform/automation`, visível apenas a quem tem `automation.read`. Apresenta contagens de execuções por estado, eventos da outbox, aprovações pendentes, definições activas, execuções recentes e eventos em dead-letter. Não expõe payloads de execução nem dados pessoais dos clientes e não oferece botões de reprocessamento ou activação. A página depende das migrações 015–023 estarem aplicadas; se as tabelas ainda não existirem, apresenta um estado de indisponibilidade sem tentar executar tarefas.


### Consistência de fuso horário por cliente

As páginas de Academy e Payroll passaram a usar o fuso horário guardado no workspace do cliente, com fallback seguro para UTC se o valor configurado não for reconhecido. O formulário de Academy converte a hora local do cliente para UTC antes de enviar; o endpoint aceita apenas timestamps UTC ISO-8601 estritos e rejeita horas locais inexistentes em transições de horário de Verão. Isto evita que o fuso horário do dispositivo do operador altere silenciosamente o horário contratado da formação. A validação de conversão foi verificada para Africa/Luanda, America/New_York e uma hora inexistente na mudança de horário de Verão.

CI: o workflow do commit cf74162a7a847db614568b304266944759133f21 terminou com sucesso (run 379), incluindo build dos pacotes, build Next.js e testes unitários.


### Integração interna — contrato preparado

Foi criado o pacote `@magestade/domains-integrations` com tipos de conector, escopo interno/cliente, capacidades, contexto multi-tenant, correlation ID, idempotency key, referência opaca de segredo, health check, execução e registry com validação de chaves/capacidades. Foram incluídos testes de registo, resolução, rejeição de duplicados e cópia defensiva.

A integração concreta de Marka Zion não foi simulada: o repositório não contém especificação de API, URL por ambiente, autenticação, schemas nem contrato de eventos. O contrato e a lista exacta de dados necessários estão em `docs/architecture/internal-integration-contract.md`. A integração só poderá ser activada depois de recebermos a especificação oficial e validar o adaptador em sandbox.


### Assistente interno ligado ao AI Core — preparado, ainda bloqueado

Foi inspeccionado o contrato real do AI Core partilhado e implementado no ramo corporativo um cliente server-only para `POST /api/v1/ai/generate`, com `x-ai-core-key`, contexto HMAC-SHA256 de curta duração, tenant/user/roles derivados no backend, correlation ID, timeout e validação da resposta. A rota `POST /api/internal/ai/chat` exige `ai.use`, atribuição de leitura ao workspace e o controlo `ai_assistant`. A migração 024 cria essa permissão e mantém o controlo em `disabled / in_development`.

O AI Core actualmente documenta os espaços `zion` e `marka` e os emissores `zion-api` e `marka-api`; a integração corporativa usa deliberadamente `space=magestade` e `issuer=magestade-api`, sem se fazer passar por outro serviço. Falta registar o espaço Magestade e autorizar o emissor na configuração/deployment do AI Core, configurar as credenciais server-side correspondentes e validar o tratamento de dados. Não foi feita nenhuma chamada remota nem activada a operação. Não são permitidas ferramentas de escrita nesta primeira fase.


A interface de conversa foi preparada no workspace do cliente e só aparece a utilizadores com `ai.use`; também verifica o controlo de escrita antes de renderizar o chat. A rota e a página continuam indisponíveis enquanto o controlo estiver desactivado. O teste SQL da migração 024 confirmou a permissão do Owner e o estado `disabled / in_development`; a transacção foi revertida.


### Agendamento e deployment

Foi inspeccionado o contexto das duas contas Vercel ligadas. Nenhum projecto Vercel está actualmente ligado ao repositório corporativo `MPD-Frontend-`. Por isso, não foi criado `vercel.json` de cron nem configurado um agendador por suposição: primeiro é necessário ligar o repositório ao projecto Vercel correcto, confirmar a raiz de aplicação (`apps/web`) e verificar as variáveis server-side. Os endpoints do worker aceitam invocação autenticada, mas não há execução agendada efectiva enquanto o projecto, `CRON_SECRET`/`AUTOMATION_WORKER_SECRET` e o controlo operacional não estiverem configurados.


### Correcção de tipos e validação contínua

A compilação da página de monitorização da automação identificou dois problemas TypeScript na construção da lista de clientes atribuídos (`unknown[]` e possível `null`). A origem foi corrigida com tipagem explícita dos registos e da lista de IDs; a página continua a devolver estado vazio quando não há atribuições. O workflow completo voltou a passar nos runs 414, 415, 416 e 417, incluindo o build do workspace.

### Assistente interno — configuração explícita

A página de assistente por cliente e a rota server-side estão implementadas, mas a funcionalidade permanece bloqueada pelo controlo `ai_assistant` (desactivado). O cliente agora exige configuração explícita de `AI_CORE_SPACE`, `AI_CONTEXT_ISSUER` e `AI_CONTEXT_AUDIENCE`; não assume silenciosamente espaço/emissor. As variáveis server-only estão documentadas no `.env.example`. O AI Core inspeccionado reconhece os espaços `zion` e `marka`, mas ainda não foi confirmado um espaço `magestade` nem a allowlist `magestade-api`. A documentação `docs/architecture/internal-integration-contract.md` define o provisionamento externo necessário. Não foram configurados segredos, não foi feito pedido ao serviço remoto e não foi activado o controlo.

**Estado da integração:** interface e fronteira server-side preparadas; ligação remota ainda não validada; sem dados enviados ao AI Core; sem activação em produção.


### Revisão adicional — worker durável e precisão dos indicadores

Na revisão do worker de execução foi identificado que uma falha interna de persistência podia voltar a agendar uma execução sem respeitar o limite máximo de tentativas. O tratamento foi corrigido para incrementar a tentativa, aplicar backoff exponencial limitado a uma hora e marcar a execução como `failed` quando o limite configurado é atingido. O estado terminal inclui `completed_at` e liberta o lock. A correcção está no commit `17de0392752d8b688c5e3bbc885e4bd7773da5ba`.

Na rota de dispatch da outbox, o contador `deadLettered` podia incluir uma falha ao persistir o próprio estado de retry, embora o evento não tivesse sido confirmado como dead-letter. O resumo agora separa `stateUpdateErrors` de `deadLettered`, evitando apresentar uma métrica operacional falsa. Commit `c2996bbd936c669e2430f7c48231b8eef26bd40d`.

A revisão confirmou também que:
- Os workers exigem segredo Bearer e recusam executar quando `automation_engine` não está simultaneamente `enabled / available`.
- A outbox usa claim com `FOR UPDATE SKIP LOCKED`, lease recuperável e chave de idempotência na criação da execução.
- O worker de execução só permite handlers explicitamente reconhecidos; definições desconhecidas ou inválidas falham em modo fechado.
- O motor verifica novamente a aprovação imediatamente antes do handler e grava tentativas/resultados.
- A migração 025 impede auto-aprovação, exige atribuição de aprovação activa ou gestão global activa, respeita o aprovador nomeado e grava auditoria da decisão.
- Não existe ainda agendamento efectivo ligado ao deployment. A execução automática periódica não deve ser considerada operacional até existir projecto Vercel ligado, segredo configurado, cron testado e monitorização de falhas.
- Os testes unitários cobrem idempotência, aprovação, execução bem-sucedida, retry limitado e falhas de persistência do motor. O worker HTTP ainda precisa de testes de integração que simulem claims concorrentes, falha de ACK, expiração de lease e exaustão de tentativas.

A validação CI do commit `17de039` terminou com sucesso. A validação do commit `c2996bb` estava em execução no momento desta actualização; não se declara ainda sucesso para esse commit.

**Estado operacional:** motor e endpoints preparados, mas não activados; sem cron efectivo e sem migrações 015–025 aplicadas à base de dados activa.


## Verificação de persistência e preparação para release — 2026-12-02

### Base de dados activa — confirmação directa

A consulta ao projecto Supabase `magestade-pura-digital` confirmou:
- Estado `ACTIVE_HEALTHY`, PostgreSQL 17.
- 15 migrações registadas: 001–014, incluindo duas migrações distintas com prefixo 014.
- As migrações 015–025 ainda não estão aplicadas.
- O schema `public` contém exactamente sete tabelas: `platform_company`, `platform_admins`, `platform_products`, `platform_audit_logs`, `platform_permissions`, `platform_role_permissions` e `platform_operation_controls`; todas com RLS activo.
- Não existem ainda no schema activo as tabelas operacionais de clientes, contratos, atribuições, pedidos, workforce, payroll, academy, automação, notificações, compliance, offshore, CV Builder ou integrações.
- Os controlos `workforce`, `academy`, `compliance`, `offshore`, `incidents` e `billing` continuam `disabled / in_development`.
- O control plane institucional, administração, auditoria e configuração da empresa estão activos.
- O Security Advisor continua a reportar a protecção contra palavras-passe comprometidas desactivada. Também reporta índices ainda não utilizados; estes não devem ser removidos sem evidência de carga real.

**Consequência:** os endpoints e interfaces que consultam as tabelas introduzidas nas migrações 015–025 não podem ser considerados funcionais no ambiente Supabase activo. O código pode compilar, mas os pedidos que dependem dessas tabelas irão falhar até à aplicação e validação das migrações. Nenhuma migração foi aplicada nesta revisão.

### Mapa de integração funcional

| Domínio | Código existente | Persistência no Supabase activo | O que falta |
|---|---|---|---|
| Núcleo institucional, identidade e permissões | API e páginas existentes | Activa | Testes de aceitação e configuração final de Auth |
| Onboarding, clientes, contratos e atribuições | Migrações e APIs preparadas | Não aplicada | Aplicar e testar isolamento, ciclo contratual e permissões |
| Workforce e assiduidade | APIs e formulários com operações de leitura/escrita | Não aplicada | Aplicar tabelas, testar CRUD, validação, duplicados e portal do cliente |
| Payroll | Períodos, itens e transições de aprovação | Não aplicada | Aplicar tabelas; completar regras fiscais por jurisdição, cálculo, fecho e pagamento antes de tratar payroll como completo |
| Academy | Programas, inscrições, publicação e progresso | Não aplicada | Aplicar tabelas; validar inscrição, capacidade, conclusão e acesso cliente |
| Compliance | Modelo de obrigações/evidências | Não aplicada | APIs, workflows, regras, armazenamento de evidências, prazos e testes |
| Offshore | Modelo de atribuições/rotações | Não aplicada | APIs, workflows operacionais, documentos, aprovações e testes |
| CV Builder | Perfil e consentimento/retensão | Não aplicada | Fluxo de criação/edição, geração, exportação, consentimento e retenção |
| Billing | Controlo ainda desactivado | Não aplicada | Modelo financeiro, faturação, reconciliação, integrações e testes |
| Integrações externas | Contrato/registry de conectores | Não aplicada | Adaptadores concretos, credenciais seguras, health checks e contratos de API |
| Automação | Outbox, definições, execuções, aprovações e worker HTTP no código/migrações | Não aplicada | Aplicar schema, testar worker contra DB, concorrência, leases, retries, DLQ, cron e alertas |
| Assistente interno | Interface e rota server-side preparadas | Não aplicada para controlo/permissão | Provisionar espaço/emissor no AI Core, credenciais, testes de isolamento e activar só após aprovação |

O modelo de Prisma ainda contém modelos legados com nomes como `companies`, `employees`, `courses`, `invoices` e `incidents`, que não correspondem ao schema operacional multi-cliente actual. A aplicação usa Supabase SSR/API para os fluxos recentes. Antes de produção, deve ficar explícito quais caminhos usam Prisma e quais usam Supabase; não executar Prisma `db push` nem misturar os dois modelos como se fossem a mesma base de dados.

### Vercel — contas inspeccionadas

Foram consultados os contextos das duas contas Vercel ligadas. Nenhum projecto está ligado ao repositório `Edgar1-Songanga/MPD-Frontend-`. A conta associada ao email GitHub tem uma equipa Hobby disponível, mas ainda não existe projecto deste repositório. A outra conta também não apresenta este repositório.

Configuração prevista, após aprovação para Preview:
- Root Directory `apps/web`.
- Framework Next.js.
- Monorepo pnpm com lockfile na raiz.
- Primeiro deployment apenas Preview a partir da branch de trabalho.
- Production Branch `main`, sem merge ou promoção automática nesta fase.
- Variáveis Supabase server/client configuradas por ambiente; segredo de automação apenas quando o worker for autorizado.
- Site URL e Redirect URLs do Supabase Auth configurados depois de existir URL estável.

A versão declarada nos manifests é `0.1.0`; ainda não existe uma release de produção nem um deployment público confirmado.

### Critérios para declarar o trabalho integrado

O trabalho só poderá ser declarado integrado quando:
1. As migrações 015–025 forem revistas e aplicadas com backup no projecto correcto.
2. Os tipos TypeScript forem regenerados a partir do schema aplicado.
3. Os fluxos de leitura, criação, edição, transição e auditoria forem testados contra a base real.
4. Testes multi-tenant provarem que Cliente A não lê nem altera dados de Cliente B.
5. Os fluxos que atravessam módulos forem testados com dados persistidos e correlation IDs.
6. Automação tiver worker, agendamento, retries, dead-letter, monitorização e recuperação validados.
7. Domínios sem API/fluxo completo forem terminados ou explicitamente excluídos do primeiro release.
8. Preview no Vercel passar testes de autenticação, autorização, persistência, runtime e experiência móvel.

O commit de documentação de deployment `6a5a1ef13d84efbcdc469a5f55da4a8a3005224e` passou no CI. Esta actualização de auditoria regista evidência do ambiente real e não altera a base de dados nem activa funcionalidades.


### Worker — gravação atómica de falhas (migração 026)

A revisão de execução identificou que o worker tratava a falha com uma leitura antiga do contador de tentativas e fazia uma actualização directa, sem confirmação transaccional do novo estado. Foi acrescentada a migração 026 com a função `record_automation_worker_failure`, disponível apenas para `service_role`. A função bloqueia a execução com `FOR UPDATE`, volta a ler o contador actual, aplica o limite `max_attempts`, calcula backoff limitado com base na política guardada, grava a tentativa, actualiza o estado e cria auditoria na mesma transacção. Chamadas duplicadas não consomem outra tentativa quando a execução já saiu de `running`.

A rota do worker passou a chamar essa função e a reportar separadamente erros de persistência do estado (`stateUpdateErrors`). A migração 026 está apenas na branch; não foi aplicada no Supabase activo. Antes de aplicar, é necessário executar a validação SQL numa base de teste com as migrações 015–026, incluindo: concorrência entre duas chamadas, limite de tentativas, backoff, repetição da mesma decisão, falha de auditoria e rollback integral.

O CI valida TypeScript/build, mas não substitui estes testes transaccionais SQL. Não declarar o worker pronto para produção até a validação da migração 026 estar concluída.


### Reprodutibilidade de dependências — bloqueio adicional

A árvore Git do commit de auditoria não contém `pnpm-lock.yaml`, `package-lock.json` nem `yarn.lock`. O workflow CI usa `pnpm install --no-frozen-lockfile`, logo cada execução pode resolver versões transitivas diferentes dentro dos intervalos declarados. O build verde confirma o estado daquela execução, mas não garante repetibilidade entre CI, Vercel e desenvolvimento local.

Antes de ligar o repositório ao Vercel, é necessário gerar e versionar o lockfile pnpm no próprio workspace, rever a resolução e mudar CI para `pnpm install --frozen-lockfile`. Não foi fabricado um lockfile manualmente nem criado um ambiente Vercel pago apenas para o gerar.


A validação da função 026 também considera o comportamento real de `claim_automation_executions`: a claim define um lease, mas pode manter o estado em `queued`/`retry_scheduled` até o motor iniciar. A função de falha aceita esses estados apenas enquanto o lease está activo, para que uma excepção antes da inicialização do motor não deixe o evento a ser reclamado indefinidamente sem consumir tentativas. Quando a função grava o retry/falha, limpa o lease; chamadas repetidas não incrementam novamente.
