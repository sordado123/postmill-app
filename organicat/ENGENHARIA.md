# Engenharia · guia de criação

[Estado](../projectstate.md) · [Regras locais](../AGENTS.md) · [Arquitetura herdada](../ARCHITECTURE.md) · [Guias por domínio](../agents/README.md)

## Antes de abrir uma alteração

Identificar o ID da entrega e o caso de [aceite](ACEITE.md). Reproduzir a situação atual, procurar implementação e testes existentes, registrar o que basta configurar e justificar por que uma extensão é necessária. Ler o guia e a skill aplicáveis em agents. Manter alterações pequenas por domínio, em ramo separado. Documentar compatibilidade, migração e reversão antes de alterar dados.

| Domínio | Ponto de partida verificado no clone | Decisão de implementação |
|---|---|---|
| Interface | [Next.js](../apps/frontend/src/app), [padrões](../agents/ui-standards.md) e [tradução pt](../libraries/react-shared-libraries/src/translation/locales/pt/translation.json) | Reutilizar componentes, SWR e traduções. Auditar se pt atende pt-BR |
| Marcas | [Controlador](../apps/backend/src/api/routes/brands.controller.ts) e [campanhas](../agents/campaigns.md) | Mapear marca, organização, produto e acesso antes de estender |
| Backend | [Rotas](../apps/backend/src/api/routes) e [bibliotecas](../libraries/nestjs-libraries/src) | Controlador fino, DTO validado, serviço e repositório. Prisma no repositório |
| Dados | [Schema](../libraries/nestjs-libraries/src/database/prisma/schema.prisma) e [migrações](../agents/database.md) | Expandir de forma compatível, preencher, validar e só depois retirar legado |
| Provedores | [Kernel](../libraries/providers/kernel), [registro](../apps/backend/src/providers.generated.ts) e [guia](../agents/providers/overview.md) | Estender domínio, executar geradores oficiais e validar conformidade |
| Cobrança | [Catálogo](../libraries/nestjs-libraries/src/database/prisma/subscriptions/pricing.ts), [PaymentsService](../libraries/nestjs-libraries/src/payments/payments.service.ts), [políticas](../agents/billing.md) | Adaptar preços, disponibilidade, trial e leitura. Provedor não decide permissões |
| IA | [Governança](../libraries/nestjs-libraries/src/ai/governance), [criptografia](../libraries/nestjs-libraries/src/encryption/encryption.service.ts) | Verificar escopo, mascaramento, rotação e registro de uso antes de ampliar |
| Estúdio | [Renderização](../agents/video-rendering.md) e [provedores de mídia](../agents/providers/media.md) | Orquestrar projetos e render existentes. Medir custo e compatibilidade do trabalhador com Kiri |
| Agenda | [Publicação](../apps/backend/src/inngest/functions/post-publish.ts), [jobs](../agents/jobs.md) e [avisos](../agents/notifications.md) | Preservar reivindicação de envio, tratamento de resultado incerto e NotificationService |

## Contratos lógicos a mapear no schema existente

| Conceito | Dados e invariantes necessários |
|---|---|
| Operação | Organização, marca, política versionada, fuso, aprovadores, estado e teto voluntário |
| Oportunidade | Origem, referência, janela, licença, validade, motivo da seleção e confiança |
| Receita e projeto | Revisão da marca, objetivo, cenas, camadas, fontes, dependências e artefatos |
| Execução | Operação, gatilho único, etapa, versão, tentativas, erro classificado e correlação |
| Consumo | Organização, operação, fornecedor, pedido, moeda, tarifa, reserva, estado e custo |
| Aprovação | Versão imutável, escopo, ator, prazo, decisão e data. Link revogável |
| Entrega | Destino, conteúdo, ocorrência de agenda, versão vigente, situação e identificador remoto |
| Conversão | Origem, conector, referência externa, evento único, valor, estorno e vínculo |
| Auditoria | Ator real e efetivo, organização, ação, alvo, horário, motivo e resultado sanitizado |

São responsabilidades propostas, não uma lista de tabelas novas. Validar restrições exclusivas, índices por organização e consultas com volumes representativos. Guardar instantes em UTC, fuso IANA da agenda e valores monetários com unidade e moeda explícitas.

## Transições e recuperação

- Peça: ideia → roteiro → produção → revisão → aprovação → agenda. Correção cria revisão ligada à anterior. Rejeitada, pausada e cancelada não permitem envio. Recalcular só dependências afetadas.
- Etapa paga: proposta → reservada → solicitada → confirmada ou incerta. Persistir identificador de correlação antes da chamada. Resposta incerta exige consulta. Compensar reserva apenas com confirmação de falha sem gasto.
- Publicação: agendada → reivindicada → enviada → confirmada. Estado incerto exige conciliação ou revisão. Uma nova tentativa técnica mantém a identidade da entrega. Reagendamento invalida o gatilho anterior. Repetição editorial legítima cria ocorrência distinta. Verificar novamente horário, versão, pausa, assinatura e autorização imediatamente antes do envio.
- Um evento Inngest precisa de identidade própria por ocorrência. Reutilizar passos persistidos e travas já existentes. Não confiar apenas no ID do evento para impedir duplicação no destino. Sem idempotência ou consulta confiável da rede, segurar a tentativa incerta e avisar.
- Acesso: combinar política comercial, papel, marca e escopo de destino no servidor. Validar inclusive rotas públicas, callbacks, downloads, agente, jobs e reexecuções. Evitar que o modo self-host libere inadvertidamente o SaaS.

## Contrato de entrega

1. Especificar entrada, saída, permissão, cota, erros traduzíveis, duplicidade e observabilidade. Aplicar [segurança](../agents/security.md). Não aceitar organização enviada pelo cliente sem validar vínculo.
2. Implementar primeiro a menor jornada vertical. Usar recursos existentes antes de adicionar dependências. Manter piloto desativável por operação.
3. Atualizar migrações, exemplos de configuração sem segredos, traduções, testes e documentação. Para rotas ou DTOs regenerar OpenAPI conforme AGENTS.md, sem editar arquivos gerados manualmente.
4. Rodar [testes](TESTES.md), rever alterações, registrar [evidência](REGISTROS.md) e atualizar estado. Mudanças de convenção exigem atualizar o guia e a skill correspondente.
5. Ao sincronizar upstream, comparar commits desde a base, revisar mudanças em migrações, contratos, catálogo e jobs. Ensaiar em ramo isolado com as mesmas provas de regressão antes de integrar.
