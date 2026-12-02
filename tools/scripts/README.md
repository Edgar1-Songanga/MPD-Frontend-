# Scripts operacionais

Os scripts devem ser idempotentes sempre que possível, validar o ambiente de destino, falhar em caso de configuração incompleta e nunca imprimir segredos.

Scripts que alterem dados ou esquema exigem revisão explícita, cópia de segurança, confirmação do destino e registo do resultado. Não introduzir seeds automáticos em ambientes partilhados ou de produção.
