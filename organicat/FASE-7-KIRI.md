# Fase 7 · Piloto automático e agente

> Atualização de 28/12/2026 · [Revisão no PC e no Kiri](evidencias/revisao-muse-kiri.json). Builds e OpenAPI concluídos. [Migrações aplicadas e atualização funcional no Kiri](evidencias/fechamento-funcional-kiri.json). O registro abaixo corresponde à entrega anterior à revisão.

28/12/2026 · Kiri · a partir do código iniciado no PC do João e sincronizado para esta cópia. Sem publicação externa, sem chamada paga e sem gasto executados.

## Auditoria do código recebido

O backend já estava substancialmente implementado: políticas, operações, execuções com lease, eventos de auditoria, reservas de gasto, revisões de qualidade, aprendizado, controller, funções Inngest (tick/execução/aprendizado), trava de envio no fluxo de publicação e formulários do frontend. Faltavam quatro peças para a fase ficar coerente:

1. **Migração** — os modelos `PilotPolicy/PilotOperation/PilotRun/PilotEvent/PilotSpend` estavam no schema sem pasta de migração.
2. **Tela** — os formulários existiam, mas nenhuma rota/página os montava nem havia aba na marca.
3. **Fonte por receita (STRATEGY)** — o esquema aceitava receita + geração de roteiro, mas nada executava: a fila só enfileirava peças e `PilotQualityService.write` nunca era chamado.
4. **Testes** — nenhum teste do piloto.

## Entrega

A aba **Piloto automático**, dentro de cada marca, concentra políticas, operações, simulação, execuções, verba e aprendizado.

- **F7-01:** manual, copiloto e automático por organização, marca, campanha e destino; prevalece a restrição mais forte e pausa em qualquer escopo impede novos gastos e envios. Sem política da organização, o padrão é manual com teto zero. Ativar exige simulação sem gasto conferida (amostra, chamadas máximas, custo declarado, destinos) e executor Inngest ligado; conectar um canal não autoriza publicação — destino e ação de publicar são explícitos por operação.
- **F7-02:** toda chamada paga (geração de roteiro ou revisão com IA) reserva atomicamente antes do envio, sob trava da organização, contando reservas pendentes e incertas contra tetos diário/mensal (janelas UTC) de cada escopo. Tarifa vencida ou ausente bloqueia em vez de virar zero; custo desconhecido nunca é tratado como zero. Resultado conhecido aguarda conciliação com comprovante; liberação só com ausência de cobrança confirmada; gasto acima da reserva pausa o piloto da organização. Chamada já enviada nunca é repetida cegamente — o resultado salvo é reaproveitado.
- **F7-03:** revisões técnica, visual, editorial e comercial por execução. Bloqueio crítico não é liberado por média nem por parecer de IA; dúvida vai para revisão humana dos quatro controles, vinculada à impressão digital da versão, das políticas e do horário — qualquer mudança invalida a aprovação. O arquivo exportado é conferido contra as páginas revisadas antes da agenda.
- **F7-04:** rotina diária via Inngest, lote manual e regra visual acionada explicitamente, com limite de peças por execução e antecedência de agendamento. Fontes: peças autorizadas do estúdio ou receita com geração de roteiro (reserva prévia, peça criada de forma idempotente, uma geração paga por execução/dia). Sequência fixa e limitada; sem comandos livres nem ciclos ilimitados.
- **F7-05:** histórico de decisões por operação (configuração, simulação, ativação, fila, etapas, aprovações, conciliações, bloqueios), pausa de operação e de execução, retomada seletiva com horário futuro e notificação ao responsável. Pausa não cancela chamada já aceita pelo provedor; isso fica explícito na tela e no histórico. O envio à rede reconfere política, revisão, destino e horário no momento da publicação.
- **F7-06:** medição em 48 horas e 7 dias contra a mediana de posts comparáveis (mesmo destino, formato e idade de medição, mínimo de três referências). Dado ausente nunca vira zero e nenhuma alegação causal é feita. Aplicar a hipótese altera só o horário das próximas execuções, desativa a rotina e exige nova simulação/ativação; reverter também é possível, com um experimento ativo por vez.

## Migração

`20261228210000_pilot_autopilot` é aditiva (cinco tabelas novas, índices e chaves para `Organization`/`PilotOperation`/`PilotRun`), gerada por `prisma migrate diff` entre o schema sem e com os modelos do piloto e aprovada no guard de alterações destrutivas. **Ainda não foi aplicada** em banco persistente nem descartável nesta entrega — aplicar e conferir faz parte do fechamento.

## Verificação e estado

Testes unitários focados do núcleo aprovados: 23 testes (resolução de política, tarifa/custo desconhecido, guardas de configuração, reserva sob teto com incertos, bloqueio manual/pausado, conciliação/liberação/estouro, pausa com auditoria, bloqueio crítico não liberado pela IA e guarda de aprendizado). Como o `node_modules` desta cópia está vazio e a instalação segue bloqueada pela política de confiança, os testes rodaram com o Vitest emprestado de `~/workspace/postmill-test` apontando para o código desta cópia; os arquivos de teste ficaram nos lugares convencionais (`libraries/helpers/src/organicat/pilot.spec.ts` e `libraries/nestjs-libraries/src/pilot/pilot.spec.ts`) para rodar nas suítes normais.

Uma conferência de tipos dos arquivos do piloto com o `tsc` emprestado não apontou erros no workspace novo nem no serviço, mas as dependências emprestadas são mais antigas que as do repositório (react-hook-form, zod e client Prisma divergem), então ela é apenas indicativa. Não foram executados: builds de produção, suítes completas, typecheck completo, regeneração do OpenAPI (as rotas `/pilot/...` ainda não estão em `openapi.yml`), aplicação da migração, ativação real do Inngest, nenhuma chamada paga de IA, nenhuma publicação. Portanto esta entrega **não declara aceite integrado nem homologação externa**.

Limites conhecidos: a regra visual é acionada manualmente na tela (não há editor visual de automações com condições livres); o seletor de materiais da receita está presente no código recebido, com aceite visual pendente; a semântica de vídeo exige revisão humana integral; tetos usam janelas UTC, não o fuso da operação.

## Dependências

- Aplicar a migração e conferir em banco descartável; builds, OpenAPI e suítes completas no fechamento integrado.
- Chave BYOK, tarifa declarada e tetos da organização para homologar geração/revisão pagas reais — nenhuma foi executada.
- Apps, contas, permissões OAuth e HTTPS da Fase 4 para publicar efetivamente; o piloto agenda apenas destinos explicitamente autorizados e reconfere tudo no envio.
- Métricas reais de posts publicados para validar o aprendizado além das guardas testadas.
