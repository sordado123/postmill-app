# Organicat · Fase 1 — primeira fatia (2026-12-26)

> **Diário histórico.** Estado vigente em [projectstate](../projectstate.md) e nos registros `FASE-*-KIRI.md`; preços, prazos e listas de pendências citados aqui valem para a data de cada seção e não devem ser usados para "corrigir" o código atual (auditoria de docs D-16, 28/12/2026).

Implementado localmente na VM (autorização do João em 26/12/2026, sem push,
sem contas, sem chaves reais). Base: fork `sordado123/postmill-app` em
`00652c2b38404d7bbf201c2ac85c2fb65245335f`, conferido no clone.

## F1-01 · Catálogo BRL como fonte única

`libraries/nestjs-libraries/src/database/prisma/subscriptions/pricing.ts`:

| Tier (schema/kernel) | Plano | R$/mês | R$/ano* | Canais | Posts/mês | Usuários | GB |
|---|---|---:|---:|---:|---:|---:|---:|
| STARTER | Essencial | 49 | 490 | 3 | 100 | 1 | 2 |
| PRO | Profissional | 149 | 1.490 | 10 | 1.000 | 3 | 20 |
| TEAM | Agência | 399 | 3.990 | 30 | **a definir (D06)** | 10 | 100 |
| AGENCY | Agência+ | 799 | 7.990 | 100 | **a definir (D06)** | 25 | 300 |

\* Anual = 10× mensal (herdado do fork) — confirmar antes de vender anual.

- `PLAN_CURRENCY = 'brl'`; `PaymentsService._plan/_addon` pararam de fixar
  `'usd'` e leem a constante. Preços de add-on seguem em centavos, agora BRL.
- Posts de Agência/Agência+ marcados com `posts_per_month_status: 'tbd'`;
  o valor numérico atual é placeholder de enforcement, nunca vendido como
  "ilimitado". Teste em `pricing.spec.ts` trava o contrato.
- `TRIAL_DAYS = 14`, `GRACE_PERIOD_DAYS = 5`; a graça do orquestrador
  (`_enterGracePeriod`) saiu de 7 para 5 dias lendo a constante.
- Recursos não decididos no contrato (brand kits, vídeo, competidores,
  retenção de analytics, add-ons) ficaram como estavam no fork.

## Adaptador Asaas (`libraries/providers/asaas`)

Atrás da interface `PaymentsCapability` existente, registrado no kernel
(`providers.generated.ts`, `tsconfig.base.json`, `apps/backend/package.json`),
na tabela de env (`PAYMENT_PROVIDER_ENV`) e no `.env.example`.
Env: `ASAAS_API_KEY` (liga o provedor), `ASAAS_WEBHOOK_TOKEN`,
opcionais `ASAAS_ENV=sandbox|production`, `ASAAS_USER_AGENT`.

- `ensureCustomer`: busca cliente por `externalReference = orgId`. **Não cria**
  cliente: o Asaas exige CPF/CNPJ e a entrada do kernel não carrega documento.
  Coletar CPF/CNPJ no checkout e criar o cliente com
  `externalReference = orgId` é o passo de produto que falta — o adaptador
  falha com mensagem explícita em vez de inventar documento.
- `createCheckout`: assinatura `billingType: UNDEFINED` (pagador escolhe
  Pix/boleto/cartão na fatura), valor em reais decimais a partir dos centavos,
  ciclo MONTHLY/YEARLY, marcador `organicat|org:…|id:…|tier:…|period:…`
  (+`|trial:…`) no `externalReference`; redireciona para a `invoiceUrl` da
  primeira cobrança. Trial empurra `nextDueDate` 14 dias.
- Webhook: verifica `asaas-access-token` em tempo constante antes de parsear
  (falha fechado sem token configurado); `evt_…` vira a chave de dedupe do
  ledger existente. `PAYMENT_CONFIRMED`/`PAYMENT_RECEIVED` →
  `subscription.updated` + `payment.succeeded` (centavos BRL);
  `PAYMENT_OVERDUE` → `subscription.past_due` (graça de 5 dias no
  orquestrador); `PAYMENT_REFUNDED`/`PARTIALLY` → `payment.refunded`;
  chargeback → `payment.disputed`; `PAYMENT_CREATED` do trial →
  `subscription.activated` trialing. Tráfego sem marcador Organicat →
  `skipRecord` (conta Asaas compartilhada não mexe em org nenhuma).
- `setCancelAtPeriodEnd(true)`: deleta a assinatura no Asaas e devolve o
  próximo vencimento como `cancelAt` (`periodEndCancel: false`; acesso até
  lá, dados preservados). Resume lança unsupported. `cancelNow`,
  `cancelSubscription`, `listCharges`, `refund`, `fetchSubscriptionState`,
  `checkoutStatus`, `pullSubscription`, `finishTrial` implementados.
- Flags honestas: `planChange/proration/portal/addons/promoCodes/cardCheck`
  desligadas — orquestrador responde 400 e a UI esconde. Troca de plano via
  `PUT value` existe no Asaas, mas upgrade sem cobrança imediata vazaria um
  ciclo; fica para a fatia de F1-08 com decisão de proporcionalidade (D08).

## Testes (26/12/2026, VM)

`pnpm install` no clone foi bloqueado pela política de confiança do próprio
repo (`trustPolicy: no-downgrade`, `semver@6.3.1` via frontend) — não
enfraqueci a política. Testes rodaram com o Vitest já instalado do ambiente
de 21/12 sobre o código novo:

- `libraries/providers` (asaas): 16/16 — adaptador mockado + conformidade.
- `pricing.spec.ts` + `payments-tiers.spec.ts`: 5/5.
- `payments.env.spec.ts` (helpers): 9/9.
- `payments-env-lockstep.spec.ts` (backend): 16/16.
- Typecheck focado (asaas + pricing + payments.env): limpo. Incluindo
  `payments.service.ts`, restam 51 erros pré-existentes de Prisma client
  desatualizado do ambiente antigo, nenhum nos arquivos tocados.

## O que falta na Fase 1

- F1-02: trial 14 dias sem repetição abusiva (anti-abuso por documento/e-mail).
- F1-03/F1-04: conferir enforcement de cotas novas (posts 1.000 no
  Profissional, storage) e autorizações por recurso (campanhas/aprovação/
  analytics/PDF/API/webhooks) contra o contrato.
- F1-05/F1-06: checkout coletando CPF/CNPJ + criação do cliente Asaas;
  homologação no sandbox (chave + webhook reais de sandbox); reconciliação.
- F1-07: avisos antes/no vencimento (quem envia: Asaas ou Organicat — decidir).
- F1-08: proporcionalidade na troca de plano (D08) e `changePlan`.
- F1-09/F1-10: validar cancelamento fim de período e bloqueio de mutações
  ponta a ponta com a org suspensa.
- Decisões do João: confirmar preços e anual; D06 (posts Agência/Agência+,
  exportações, recursos do trial); conta sandbox do Asaas (chave pelo cofre
  seguro, nunca no chat); e-mails de cobrança Asaas vs Organicat.

## Segunda fatia (2026-12-26, noite) — F1-02, F1-03/04, CPF/CNPJ

- **F1-02 trial anti-abuso**: nova tabela `TrialClaim` (migration
  `20261226000000_trial_claim`, escrita, não aplicada em banco real) guardando
  só hashes salgados (SHA-256, `TRIAL_SIGNAL_SALT`) do e-mail do checkout
  (normalizado, `+tag` removido) e do CPF/CNPJ. No `startCheckout`, sinal já
  reivindicado por outra org remove o trial (compra segue paga); claims são
  gravados na criação do checkout com trial (abandono conta, retry da mesma
  org não). Limites: e-mail+documento novos furam; documento compartilhado
  (contador pagando por clientes) pode negar trial indevidamente.
- **CPF/CNPJ no checkout (F1-05)**: DTO `payerName`/`taxId` (fora da metadata
  de atribuição), validação de dígito verificador em `payments/tax-id.ts`,
  documento nunca persistido nem logado sem máscara. Kernel `ensureCustomer`
  ganhou `payerName`/`taxId` opcionais; adaptador Asaas cria o cliente
  (`POST /customers`, `externalReference=orgId`) quando ausente. Sem documento
  e sem cliente existente, checkout Asaas responde 400 pedindo CPF/CNPJ.
  Falta a UI coletar os campos.
- **F1-03/F1-04 auditoria**: canais, posts/mês, usuários, webhooks, campanhas,
  API/MCP já tinham enforcement no `PermissionsService`; storage via
  `StorageService.assertWithinQuota`. Gaps corrigidos: catálogo ganhou
  `approvals` (Profissional+), `pdf_reports` e `external_link` (Agência+,
  herança assumida — D06 a confirmar); link externo de aprovação
  (`calendar-share`) saiu do gate de campanhas para `EXTERNAL_LINK`; relatório
  de campanha em PDF exige `pdf_reports` (json/csv livres). Divergências
  herdadas do fork mantidas e sinalizadas: API/MCP já no Profissional e
  webhooks desde o Essencial, embora o PLAYBOOK liste API/webhooks no
  Agência+ — decidir antes de vender. *(Resolvido em 26/12/2026: manter código e alinhar docs; ver adendo ao fim.)* `analytics_retention_days` segue sem
  enforcement (decisão de ciclo de vida de dados).
- **Testes**: Asaas 16/16, tax-id 3/3, pricing 5/5, trial-claim 2/2,
  payments-tiers 1/1 (Vitest do ambiente de 21/12 via symlink temporário de
  node_modules, removido depois). `payments.service.spec.ts` não carregou
  nesse ambiente (módulo `stream` via node_modules symlinkado) — limitação do
  ambiente, não do código; typecheck focado só com erros pré-existentes do
  kernel antigo. `pnpm install` segue bloqueado pela trustPolicy do repo.

## Adendo (2026-12-26) — decisão sobre API/webhooks

João decidiu: "Deixa como esta e melhore o playbook". O código fica como
está (API/MCP desde o Profissional, webhooks desde o Essencial com cotas
1/5/20 e Agência+ sem limite prático no catálogo; aprovação/campanhas no
Profissional+, PDF/link externo no Agência+) e os documentos foram
alinhados: tabela de planos do `PLAYBOOK.md`, decisão D06a em
`REGISTROS.md` e item F1-04 do `projectstate.md`. O registro acima da
divergência permanece como histórico da auditoria. Posts/mês de
Agência/Agência+ seguem TBD (D06).

## Terceira fatia (2026-12-26, noite) — UI do checkout coletando pagador

Fecha o "falta a UI coletar os campos" da fatia anterior (F1-05):

- Novo `apps/frontend/src/components/billing/payer-identity.tsx`:
  `PayerIdentityFields` (nome do pagador + CPF/CNPJ, textos em português,
  máscara progressiva CPF/CNPJ, `Input` do design system com `disableForm`),
  `payerIdentityError` reusando o validador puro do backend
  (`payments/tax-id.ts`, dígito verificador — backend segue autoridade) e
  `payerIdentityPayload` (nome aparado + documento só dígitos; vazio quando
  inválido/ausente). Documento vive só em estado do componente e no corpo da
  requisição: sem persistência, log, URL, metadata ou analytics.
- `first.billing.component.tsx` (primeira assinatura, hosted via
  `/billing/embedded`): campos aparecem só quando `payments.provider ===
  'asaas'`; clique sem nome/documento válido bloqueia antes da API com erro
  no campo + toast em português; payload ganha `payerName`/`taxId` só nesse
  caso. Stripe/PayPal/etc. inalterados.
- `main.billing.component.tsx` (`/billing/subscribe`): campos só quando o
  provedor da org é Asaas **e** é primeira compra (sem assinatura ou linha
  manual); troca de plano de cliente existente não pede documento de novo.
  Mesmo bloqueio/validação e payload condicional. Ressalva pré-existente:
  linha manual segue sem botão de compra aqui (`canPurchase` exige
  `planChange`, que o Asaas não tem) — não mexido nesta fatia.
- Testes (Vitest do ambiente de 21/12 via symlink temporário de
  `node_modules`, removido depois; `pnpm install` segue bloqueado pela
  trustPolicy, não enfraquecida): `payer-identity.spec.tsx` 4/4 (máscara,
  validação, payload, render PT); `first.billing.component.spec.tsx` 14/14
  (4 novos: bloqueio sem documento, CPF inválido, envio no payload, campos
  ocultos fora do Asaas); regressão `main.billing.component.spec.tsx` 48/48,
  `main.billing.user-self.spec.tsx` 2/2, `first.billing.gate.spec.tsx` 3/3.
- Typecheck: `tsc -p apps/frontend` estourou memória (OOM ~2 GB) antes de
  concluir — nenhum erro emitido até ali, mas **não** é um typecheck limpo
  comprovado. Rodar de novo com heap maior/ambiente instalado.

Continua pendente: homologação no sandbox do Asaas (conta/chave do João pelo
cofre seguro), F1-06 reconciliação, F1-07 avisos, F1-08 proporcionalidade
(D08), F1-09/F1-10 ponta a ponta; decisões do João: preços/anual, posts/mês
Agência/Agência+ (D06), recursos do trial, quem envia e-mails de cobrança.

## Terceira fatia (2026-12-27) — F1-07 avisos de vencimento

- Auditoria primeiro: o fork já tinha cron diário de lembretes
  (`payments-renewal-reminders`, 03:45 UTC) cobrindo fim de trial (3 dias)
  e renovação **anual** (7 dias), com claim idempotente no ledger
  `PaymentEvent`, e aviso único ao entrar em graça. Buracos: renovação
  **mensal** sem aviso prévio, textos em inglês com marca Postmill e
  nenhum aviso de fim da graça.
- Implementado reusando esse sistema (notificação com canal e-mail para o
  dono da org): renovação mensal avisada **3 dias** antes (anual segue 7,
  fim de trial segue 3); aviso no vencimento/inadimplência em pt-BR com a
  data do fim da graça de 5 dias; novo `sendGraceEndingReminders` no mesmo
  cron, um aviso **1 dia** antes de a graça acabar, idempotente via claim
  `reminder:grace_end:<sub>:<data>` (retry/redeploy não duplica; falha
  libera o claim). Templates pt-BR com nome do plano (Essencial/
  Profissional/Agência/Agência+) e valor formatado pt-BR.
- Avisos da Organicat são agnósticos de provedor. **Decisão aberta**:
  se o Asaas também manda e-mails de cobrança ao pagador, pode duplicar —
  decidir (desligar os do Asaas ou os da Organicat) antes de vender.
- Testes (Vitest do ambiente de 21/12 via symlink temporário, removido
  depois; `pnpm install` segue bloqueado pela trustPolicy, não
  enfraquecida): cron `payments-reminders.spec.ts` 2/2; regressão
  pricing 5/5 e tax-id 3/3. Dois testes novos em
  `payments.service.spec.ts` (renovação mensal pt-BR dentro/fora da
  janela; graça idempotente) **não executaram**: esse spec não carrega
  nesse ambiente emprestado (módulo `stream` via node_modules symlinkado)
  — limitação conhecida do ambiente, não evidência de quebra; sintaxe dos
  arquivos tocados conferida via transpile. Nenhum e-mail real enviado;
  nada testado contra Asaas real.

## Quarta fatia (2026-12-27) — F1-08 proporcionalidade e troca de plano

João: "Vamos para o proximo, ainda nao tenho conta asaas" — F1-06
(homologação sandbox) pulado por falta da conta; F1-08 implementado com
testes mockados. **Flags `planChange`/`proration` do Asaas seguem desligadas**
até a homologação: a UI esconde o fluxo e nada é vendido sobre comportamento
de fornecedor não testado. Prévia (`POST /billing/prorate`) e confirmação já
existiam no orquestrador/UI (rank-aware: upgrade imediato, downgrade diferido)
e passam a funcionar para o Asaas quando as flags ligarem.

Política (parâmetros em `libraries/providers/asaas/src/v1/proration.ts`),
**aprovada pelo João em 27/12/2026** ("A política de troca de plano está boa
assim") e registrada como decisão D08 em REGISTROS.md:

- Upgrade no mesmo período: cobrança proporcional hoje,
  `round(novo × restante/total) − round(atual × restante/total)`, centavos,
  arredondamento half-up por perna; o não usado do plano atual é o crédito,
  sem estorno. Contagem por tempo real, não mês de 30 dias.
- Mensal→anual: anual cheio menos crédito do não usado; ciclo reinicia no
  pagamento. Anual→mensal: diferido à renovação pelo orquestrador.
- Downgrade: diferido à renovação, sem cobrança nem crédito hoje; materiais
  preservados (playbook). Trial: sem cobrança hoje, preço novo da primeira
  cobrança. Valor devido nunca negativo (crédito não vira reembolso — D08).

Mecânica Asaas (sem proration nativo): upgrade gera **cobrança avulsa**
proporcional (`POST /payments`, vencimento hoje, marcador `prorate:<sub>`);
a assinatura fica intacta até essa cobrança confirmar — aí o webhook faz
`PUT` de valor/ciclo/marcador e emite o upgrade. Abandonar a fatura não muda
nada e a renovação segue no preço antigo. Vencimento/estorno da cobrança
proporcional **não** abre graça nem revoga o plano base. Downgrade faz `PUT`
do valor menor já com marcador `pending:<tier>:<period>` (estado reporta
`pendingTier`; orquestrador aplica na renovação e chama `commitPendingTier`
para o marcador concordar); undo restaura valor e limpa o marcador. Cobrança
pendente já gerada da renovação é sincronizada via `PUT /payments` (a
confirmar no sandbox). Troca recusada com cobrança vencida (graça) e sem
assinatura ativa (cancelamento pendente já deletou no fornecedor). Avisos
pt-BR de troca agendada/upgrade aguardando pagamento no orquestrador
(e-mail + in-app, não-fatal).

Testes (Vitest do ambiente de 21/12 via symlink temporário, removido depois;
`pnpm install` segue bloqueado pela trustPolicy, não enfraquecida): Asaas
**30/30** (adaptador 24, incl. 8 novos de F1-08: prévia, upgrade avulso,
confirmação via webhook, vencida proporcional sem graça, downgrade diferido,
trial, graça e cancelado; motor de cálculo 5/5; conformidade 1/1), regressão
pricing 5/5 e tax-id 3/3. Sintaxe dos arquivos tocados conferida via
transpile; `payments.service.spec.ts` segue sem carregar no ambiente
emprestado (limitação conhecida). **Nada testado contra o Asaas real**:
confirmar no sandbox `PUT` de assinatura/cobrança pendente, cobrança avulsa
`UNDEFINED` e valor mínimo de cobrança.

Resta na Fase 1: F1-06 homologação sandbox (conta do João) + ligar flags,
F1-09/F1-10 validação ponta a ponta de cancelamento/bloqueio. Decisões:
preços/anual, posts Agência (D06),
e-mails de cobrança Asaas vs Organicat.

## Quinta fatia (2026-12-27) — F1-09 cancelamento/retorno e F1-10 somente leitura

Auditoria de enforcement primeiro. Já existia e foi validado: publicação
agendada checa plano vivo antes e no ato de publicar (`post-publish` +
`postSocial`, post vencido vira ERROR, nunca despacha atrasado); API
key/OAuth sem assinatura viva retornam 401 (`PublicAuthMiddleware`);
MCP/agente via `checkAssistantAccess`; graça de 5 dias idempotente
(marcador existente não rearma, só pagamento confirmado ativo limpa);
estorno total/chargeback revogam só a assinatura base viva, parcial só
alerta; ledger de webhook deduplica por `evt_…`.

Gaps encontrados e corrigidos:

- **Org expirada virava Essencial grátis**: o fallback STARTER do fork
  (3 canais, 100 posts, 1 webhook, mídia livre) valia para org sem
  assinatura viva, e mutações sem `@CheckPolicies` (autopost, sets,
  assinaturas, edição/tags/comentários de post, webhook update/test/send)
  passavam. Agora `PoliciesGuard` (global) bloqueia **toda** mutação de
  org somente-leitura (billing ligado, sem assinatura viva: nunca
  assinou, trial/período acabou, graça venceu) com 402 pt-BR, incluindo
  GET que conecta canal. Leitura sempre passa; allowlist mantém
  regularização (`/billing`), conta/sessão, ciclo de vida e exclusão da
  org, notificações, **exportação** (`/org-portability`, importação
  bloqueada), admin/enterprise e webhooks de entrada do fornecedor.
- **Aprovação externa, dispatch de webhooks de saída e job de autopost**
  não checavam liveness: `reviewPost` responde 402 (calendário público
  segue legível), `dispatchEvent` não despacha e `startAutopost` não
  cria/agenda em org somente-leitura. Coleta de analytics/comentários e
  geração já em andamento concluem (preservam dados; geração nova é
  mutação HTTP e bloqueia).
- **`SUBSCRIPTION_DELETED` derrubaria o acesso no ato do cancelamento**:
  nosso cancelamento deleta no Asaas mantendo acesso até o fim do
  período, mas o webhook chegava sem `preservePaidTime` e o orquestrador
  apagava a linha na hora. Agora carrega `preservePaidTime: true` (sem
  `cancelAt` futuro local, delete do operador no painel Asaas continua
  encerrando na hora). Cancelar já vencido/em graça encerra na hora
  (`canceledNow`), sem tempo pago a preservar.
- **Desfazer cancelamento (resume) era unsupported no Asaas** e o botão
  nem aparecia. Agora o orquestrador passa os fatos locais
  (`PaymentsResumeContext`: plano, período, preço do catálogo, fim
  agendado, identifier), o adaptador **recria** a assinatura no Asaas
  cobrando no fim do período com o mesmo marcador, o novo
  `providerSubscriptionRef` é persistido (senão o próximo webhook leria
  como duplicata stale) e `cancelAt` limpa. Idempotente se já houver
  assinatura viva; após o fim do período, assinar de novo. Flag
  `resumeAfterCancel` no kernel/UI (tela de planos e painel de
  assinatura). Dados preservados: teardown só desabilita canais/membros
  acima do Essencial, nunca apaga conteúdo; reativação religa membros e
  canais voltam pela tela de canais dentro do limite.
- **`PAYMENT_CONFIRMED` com marcador só na cobrança não emitia
  `subscription.updated`** (payload sem objeto subscription): primeira
  compra sem trial nunca criaria a linha local e pagamento pós-graça não
  atualizaria período. Adaptador agora busca a assinatura nos eventos
  que precisam do estado (created/confirmed/received).

Testes (Vitest do ambiente de 21/12 via symlink temporário de
`node_modules`, removido depois; `pnpm install` segue bloqueado pela
trustPolicy, não enfraquecida): Asaas **37/37** (adaptador incl. 7 novos
F1-09/F1-10, proration, conformidade), guard **50/50** (28 novos de
somente-leitura), ciclo de vida ponta a ponta com Asaas mockado e
relógio falso **3/3** (`billing-lifecycle.spec.ts`: trial→pago→overdue→
graça→bloqueado→pago→restaurado; cancelar→acesso até o fim→bloqueado;
cancelar→desfazer), liveness 6/6, webhooks 18/18, calendar-share 27/27,
autopost 7/7, pricing 5/5, tax-id 3/3, permissions.service 72/72
(matriz stale do Profissional corrigida: 1.000 posts), lembretes 2/2,
main.billing 48/48. Limites ao lado das contagens: Asaas **mockado**
(nada contra sandbox/real — recriação no resume, `SUBSCRIPTION_DELETED`
de delete via API e formato do payload seguem a confirmar no F1-06);
`payments.service.spec.ts` segue sem carregar no ambiente emprestado
(módulo `stream`), então as transições do `applyEvent` no ciclo de vida
são espelhadas da semântica documentada, não executadas; sintaxe dos
arquivos tocados conferida via transpile, sem typecheck completo.

Resta na Fase 1: **só F1-06** homologação sandbox (conta/chave do João
pelo cofre seguro) + ligar flags `planChange`/`proration`. Decisões:
preços/anual, posts Agência/Agência+ (D06), e-mails de cobrança Asaas
vs Organicat.

## Revisão no Kiri em 27/12/2026

Conferidas as alterações locais feitas após a primeira implementação. A cópia de teste no container org-f0-app estava desatualizada e recebeu os arquivos atuais. Nenhum push ou publicação externa.

- Corrigidas referências ausentes a organicatBR, newOrganicatTrial e BillingPeriod. Preservada a tela de cobrança existente, incluindo a identificação do pagador.
- Trial local habilitado por NEXT_PUBLIC_ORGANICAT_BR=true, sem chamada ao Asaas. Catálogo segue os valores e recursos já decididos. Trial usa a constante TRIAL_DAYS.
- A criação da organização e o registro TrialClaim agora são atômicos no PostgreSQL. E-mail normalizado com alias não recebe novo trial, inclusive após excluir a organização. Documento continua sendo validado no checkout. Outro e-mail e outro documento ainda podem contornar esses sinais.
- Trial local vence no instante exato de trialEndsAt. A tolerância herdada de cancelamento pago permanece separada.
- Removido bloqueio duplicado no middleware de autenticação, preservando o guard global e suas exceções para cobrança, exportação e direitos de dados.
- Corrigidas expectativas antigas de testes para BRL, mensagens em português, aviso mensal e cinco dias de graça.

Validação na cópia de testes do Kiri, base 00652c2 + alterações locais sem commit
- [x] Prisma Client regenerado com o schema atual.
- [x] Asaas com HTTP simulado, 37 testes.
- [x] Guard, ciclo de cobrança, lembretes e registro de provedores, 71 testes.
- [x] Serviço de pagamentos e liveness, 294 testes após as correções.
- [x] Middleware de autenticação, 14 testes.
- [x] Telas de cobrança e identificação do pagador, 68 testes.
- [x] Cadastro com PostgreSQL real, 1 teste integrado incluindo criação sem cartão, limite exato e recusa de repetição por alias após exclusão.
- [x] Demais suítes selecionadas de biblioteca, 69 testes (pricing, tax-id, claims, calendar-share, webhooks e autopost).
- [ ] Typecheck completo. A execução apontou erros em várias áreas e testes. BillingPeriod foi corrigido nesta revisão. O conjunto completo ainda requer correção e nova execução.
- [ ] Migration TrialClaim no banco persistente da aplicação. O teste integrado usou banco descartável com schema atual, não comprova migração do banco existente.
- [ ] Build e aceite pela aplicação em execução. A cópia de código foi sincronizada para testes, o backend compilado anterior não comprova entrega da versão nova.
- [ ] Sandbox externo Asaas. Nenhuma chave disponível no ambiente inspecionado. Requer ASAAS_API_KEY de sandbox, ASAAS_ENV=sandbox, ASAAS_WEBHOOK_TOKEN e URL HTTPS que alcance o backend.
- [ ] Pix, boleto, cartão, renovação, cancelamento/retorno e proporcionalidade reais continuam pendentes. Flags de mudança/proporcionalidade permanecem desativadas.

A Fase 1 permanece aberta. As funções de pesquisa de virais, estúdio, piloto automático, CRM, atribuição e operação de agência continuam nas fases seguintes do produto completo.

## Continuação no banco persistente

A migração e os builds anteriormente pendentes foram executados no Kiri. O registro atual de evidências está em [FASE-1-KIRI](FASE-1-KIRI.md). Os itens históricos acima descrevem o estado de cada execução anterior.
