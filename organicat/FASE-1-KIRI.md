# Fase 1 no Kiri

Revisão de 27/12/2026 sobre 00652c2 e as alterações locais do projeto. Este registro complementa o histórico em FASE-1.md. Não houve publicação externa ou push.

## Banco persistente

- [x] Confirmado o volume organicat-f0-pg e o banco organicat.
- [x] Backup anterior à migração criado e restaurado em banco descartável. Conferidas cinco organizações e oito usuários. Banco de restauração removido após a conferência.
- [x] Guard de SQL aprovado e migration 20261226000000_trial_claim aplicada com prisma migrate deploy.
- [x] Prisma confirmou 147 migrations aplicadas e nenhuma execução incompleta. Dados existentes preservados.
- [x] TrialClaim consultável pelo cliente Prisma da aplicação.
- A comparação do banco inteiro com schema.prisma também encontra tabelas e colunas mastra adicionais. Elas foram preservadas. Nenhum SQL de remoção dessa comparação foi aplicado.
- Backup privado no diretório temporário organicat-f0-00652c2, arquivo organicat-pre-f1.dump. SHA-256 992c6f2852f6adeb1e055dbb650dc2578cf57b7adfc6b505f8065ac77dcccea4.

## Tipos e builds

- [x] Backend checado com apps/backend/tsconfig.build.json, a mesma configuração usada pelo Nest.
- [x] Frontend checado com apps/frontend/tsconfig.json.
- [x] Dez pacotes de provedores aprovados pelo comando typecheck:providers.
- [x] Builds de produção do backend e frontend aprovados, inclusive pelo comando agregado pnpm run build.
- [x] Typecheck dos testes do frontend aprovado após os novos casos de checkout do trial.
- Adicionados os comandos typecheck, typecheck:backend e typecheck:frontend. O agregado também inclui os dois gates existentes de provedores e testes do frontend. Nenhuma regra de tipagem foi relaxada.
- Removida a tela alternativa de cobrança sem uso. A tela existente mantém a identificação do pagador.

## Correções encontradas nos testes

- TrialClaim excluída da seleção automática de exportação e importação. O histórico local contra reutilização do trial não integra arquivos portáveis.
- Trial local permite a primeira compra, inclusive do mesmo plano, antes ou depois da expiração. Sem exigir suporte do provedor a mudança de plano ou proporcionalidade.
- Preços das telas de planos, prévia e assinatura exibem R$. O painel identifica o trial de 14 dias sem cartão.
- Novos textos incluídos nos 16 catálogos de tradução.
- Fixtures de armazenamento usam as cotas atuais do catálogo. O teste de cadastro limpa seus usuários sintéticos.
- Teste do calendário atualizado para a permissão external_link do contrato atual.
- O runner de testes de commands resolve todos os provedores na árvore de fontes, como o backend.

## Testes e aplicação

Os testes herdados que verificam modo sem cobrança usam NEXT_PUBLIC_ORGANICAT_BR=false. Os cenários de trial ativam a flag explicitamente. A aplicação persistente do Kiri usa a flag true e um TRIAL_SIGNAL_SALT privado. Nenhuma chave Asaas foi usada.

- [x] API compilada respondeu 200 em health/live.
- [x] Cadastro real pela API emitiu sessão e criou trial manual PRO sem cartão.
- [x] Edição no trial retornou 201. Após expirar apenas o trial sintético, escrita retornou 402, leitura e cobrança permaneceram em 200. Trial restaurado ao fim.
- [x] Catálogo pela API retornou Essencial de R$49.
- [x] Navegador fez login e abriu settings/subscription com HTTP 200 e sem erros JavaScript. O onboarding da organização sintética foi preparado como fixture.
- [x] Conferência final no navegador com Profissional · R$149, texto do trial correto e zero erros JavaScript.
- [x] Suíte integrada com PostgreSQL concluída, 280 aprovados. Os dois casos inicialmente ignorados de Qdrant também passaram em execução local separada.
- Duas tentativas da suíte integrada em threads abortaram no componente nativo do Prisma durante testes de reaplicação das migrations. A execução aprovada usou processos separados e limites de tempo maiores, agora adotados em vitest-integration.config.ts. O banco persistente não foi usado por esses testes.

## Dependências externas e decisões abertas

Asaas Sandbox continua necessário para homologar Pix, boleto, cartão, renovação, webhooks, cancelamento, retorno e proporcionalidade reais. Faltam ASAAS_API_KEY de sandbox, ASAAS_ENV=sandbox, ASAAS_WEBHOOK_TOKEN e uma URL HTTPS alcançável. Flags de proporcionalidade e troca de plano continuam desligadas.

Permanecem as decisões comerciais já registradas sobre cotas em aberto e anual. A Fase 1 não recebe aceite integral apenas pelos testes locais. As fases de virais, estúdio, piloto automático, CRM e atribuição continuam no projectstate.md.


## Bateria ampliada

Os resultados combinam execuções completas dos pacotes com reexecuções dos arquivos corrigidos. As primeiras falhas e os abortos motivaram as correções descritas acima.

| Pacote | Evidência |
|---|---|
| Helpers | 486 testes aprovados |
| Provedores | 5.502 aprovados e 10 opcionais ignorados |
| Bibliotecas NestJS | 13.565 aprovados na primeira execução; as 58 falhas foram resolvidas, com 363 casos aprovados na reexecução de 13 arquivos |
| Backend | 2.730 aprovados inicialmente; os três casos de contrato desatualizado foram corrigidos e a reexecução de calendário aprovou 14 casos |
| Frontend | 9.223 aprovados na bateria completa; novos casos de compra no trial aprovados na reexecução de 50 testes do componente |
| CLI | 51 aprovados após ajuste dos aliases de provedores |
| SDK | 28 aprovados |
| Extensão | 14 aprovados |
| Integração com serviços locais | 280 casos PostgreSQL e dois Qdrant aprovados em lotes separados |

Os 14 casos inicialmente ignorados nas bibliotecas também foram executados, com dois testes Redis e 12 de Chromium/FFmpeg aprovados. Os dez casos live de Matrix e GoToSocial continuam sem execução por dependerem de serviços e contas dessas redes. As simulações de provedores não comprovam integração com contas externas.

[Evidência da API](evidencias/fase-1-api.json) · [Evidência do navegador](evidencias/fase-1-navegador.json) · [Tela compilada](evidencias/fase-1-assinatura.png)

O padrão atualizado de `pnpm run test:int` foi conferido novamente com os casos de migração completa, cadastro e exportação, todos aprovados. Os testes usam processos isolados, um worker, limite de 60 segundos por teste e 120 segundos nos hooks.

Os quatro bancos descartáveis deixados pelos abortos anteriores foram removidos após conferir ausência de conexões. O banco persistente e o backup foram preservados. A API e o frontend foram reiniciados com os artefatos finais de produção e responderam HTTP 200.

Para repetir as verificações de tipos e compilação, usar `pnpm run typecheck` e `pnpm run build`. Os testes gerais usam `pnpm run test`. No Kiri, os testes herdados de modo sem cobrança usam a flag pública false, enquanto os cenários do trial e a aplicação usam true.
