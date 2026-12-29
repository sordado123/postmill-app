# Fase 2 · Identidade, acesso e BYOK

28/12/2026 · Kiri · base 00652c2 + alterações locais, sem publicação.

## Implementado

- Onboarding com IA opcional. O usuário pode concluir sem chave e conectar depois nas configurações.
- Contexto de organização explícito exige associação ativa. Troca de organização valida participação antes de alterar o cookie; recarregamento limpa o contexto da interface.
- Guias para OpenAI, Anthropic, Gemini, OpenRouter, fal, Replicate e ElevenLabs, integrados ao catálogo e aos formulários existentes. Modelos continuam usando categorias, recomendações e versões do framework.
- Verificação de conexão com mensagens fixas em português, sem devolver erros brutos do fornecedor. Removida a geração paga implícita como teste de credencial.
- Chaves cifradas e mascaradas. Revogação limpa todas as versões da configuração; provedores vinculados entre IA e mídia são revogados em transação. Falha na sincronização de rotação retorna erro para permitir nova tentativa.
- Histórico por organização mostra provedor, modelo, unidade e custo estimado ou desconhecido. Não apresenta custo desconhecido como gratuito. Eventos com identificador estável não duplicam o consumo.
- Sem nova migração nesta fase. Sem fallback de chave de IA do ambiente.

## Validação local executada

- Builds de produção do backend e frontend aprovados; tipagem dos testes do frontend aprovada.
- Casos locais de acesso, serviços, interface e credenciais aprovados nos arquivos selecionados após correções.
- Matriz simulada dos sete provedores, 35 casos aprovados. Não equivale à homologação com chave real.
- Integração PostgreSQL descartável aprovada, cobrindo revogação de associação/sessão, duas organizações, duas marcas, cifra, rotação, revogação entre versões e deduplicação concorrente.
- Fluxo de publicação manual validado com provedor simulado no teste existente.
- OpenAPI regenerado pelo gerador do projeto após a nova rota de consumo.

Logs da execução ficaram no contêiner org-f0-app em /tmp/f2-*.log — temporários e **não** são evidência (auditoria de docs D-12, 28/12/2026); este documento registra o escopo, sem credenciais. Evidência durável da Fase 2 ainda não foi gerada.

## Pendente

- Executar jornada completa no navegador e auditoria conjunta de permissões, caches, mídia, telemetria, filas e exportação na rodada final.
- Homologar os sete provedores com chaves BYOK de teste e executar uma copy real com custo autorizado. Nenhuma geração real foi realizada.
- Homologação Asaas continua adiada por decisão do usuário.

## Fluxo de trabalho acordado

Concluir a implementação do bloco antes da rodada consolidada de testes. Durante o desenvolvimento, verificar apenas riscos imediatos de dados, acesso e credenciais. Reexecutar somente falhas ou mudanças que justifiquem nova verificação. Regressão abrangente fica para o fechamento integrado antes da entrega como produto pronto. Relatórios curtos.

As fontes oficiais dos guias estão registradas em [byok-guides.ts](../libraries/nestjs-libraries/src/providers/byok-guides.ts).
