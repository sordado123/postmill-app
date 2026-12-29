# Fase 4 · Canais, calendário e aprovações

28/12/2026 · Kiri · base 00652c2 e alterações locais acumuladas. Sem publicação externa.

## Implementação

- Calendário, filas, rascunhos, recorrência, formatos e adaptação continuam usando o núcleo existente.
- Histórico editorial por publicação e respostas, com até 50 versões anteriores por item. Restauração mantém rascunho e exige nova revisão.
- Aprovação externa vinculada à revisão apresentada. Alterações editoriais invalidam a aprovação; mudanças nas respostas invalidam a revisão da conversa. O link exibe as respostas e bloqueia revisão quando a visualização está incompleta.
- O worker confere revisão e data antes de assumir uma publicação. Destinos repetidos no mesmo envio são recusados.
- Registro persistente de tentativas por organização, publicação, revisão, operação, ocorrência e alvo. Respostas confirmadas são reaproveitadas; tentativas sem confirmação exigem verificação. Erros ambíguos não provocam reenvio automático. O transporte não repete mutações com falha 5xx.
- Painel /posts/operations com conexões, validade informada, falha recente, versões, recibos e conferência manual auditada. Não faz teste remoto silencioso. A conferência não agenda nem publica.

Migração aditiva 20261228150000_publication_safety e proteção de atualização 20261228151000_publication_upgrade_guard. A atualização encaminha tentativas antigas sem recibo para conferência, preservando os dados. Gatilhos do banco preservam versões e invalidam revisões por todas as entradas. Histórico começa nesta versão; não reconstrói alterações antigas. Uma edição arquivada não restaura canal, agendamento ou identidade de marca anteriores.

## Verificação mínima

Migração aplicada em banco descartável. Confirmados vínculo da aprovação à revisão, invalidação por alteração de resposta, criação de snapshot e bloqueio de alteração/reenvio com resultado incerto. Nenhuma chamada externa. Builds de produção do backend e frontend aprovados. Migrações aplicadas no banco persistente. Aplicação reiniciada com os artefatos finais. Painel /posts/operations e APIs de operação autenticadas em HTTP 200. OpenAPI regenerado com 587 caminhos e 291 schemas. [Execução sanitizada](evidencias/fase-4-kiri.json), [conferência da migração](evidencias/fase-4-migracao.json). O banco descartável foi removido após a conferência. Testes completos ficam para o fechamento integrado.

## Dependências externas

[Aplicativos e roteiro por rede](CANAIS-OAUTH.md). São necessários aplicativos OAuth, permissões/revisões, contas de teste autorizadas e origem HTTPS com mídia acessível. F4-02 permanece aberta para Instagram, TikTok, YouTube e LinkedIn. Não houve conexão nem publicação real nesta etapa.

A homologação Asaas continua adiada. Logo, domínio, remetente e documentos do operador seguem D09. Nenhuma fonte foi publicada ou enviada ao GitHub.
