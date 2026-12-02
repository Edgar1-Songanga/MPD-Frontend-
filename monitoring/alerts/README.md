# Alertas

Não existe ainda um sistema de alertas de produção configurado neste repositório. Não assumir que os directórios ou nomes de ficheiros representam monitorização activa.

Sinais mínimos a implementar antes da produção:
- falhas de autenticação e acessos negados;
- erros 5xx e latência das APIs;
- indisponibilidade da base de dados;
- falhas de migração e de reconciliação;
- alterações de papéis e permissões;
- alterações de estado operacional;
- ausência de eventos esperados e falhas de entrega.

Cada alerta deve ter severidade, responsável, procedimento de resposta e política de escalonamento.
