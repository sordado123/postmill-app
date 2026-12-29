# Auditoria completa do Organicat — 28/12/2026

Revisão arquivo por arquivo de tudo que foi criado/alterado desde a base
`00652c2b` (Fases 1–8), a pedido do João: performance, bugs e melhorias.
Somente leitura — **nenhum código de produto foi alterado** nesta auditoria.

## Cobertura

- **319 arquivos** alterados/criados vs. base (172 modificados, 147 novos).
- Revisados individualmente em 8 frentes: billing/Asaas (47), auth/BYOK (~56),
  canais/estratégia, produção/piloto (35), comércio/agência (11 + schema),
  frontend (120, incl. 16 `translation.json` só em sanidade de chaves/tamanho),
  schema/migrações/infra (schema +514 linhas, 27 modelos, 8 migrações lidas
  integralmente) e docs/helpers/controllers misc (20 docs + evidências).
- Relatórios detalhados por frente, com file:line de cada achado:
  `~/workspace/organicat/audit-2026-12-28/{billing,auth-byok,channels-strategy,production-pilot,commerce-agency,frontend,schema-infra,docs-misc}.md`
- Limites: sem `node_modules` nesta cópia e instalação bloqueada pela política
  do repo — sem builds, typecheck completo, suítes ou planos de query ao vivo.
  Achados são de leitura de código verificada, salvo onde marcados "suspeito".

## Contagem (deduplicada entre frentes)

- **Críticos: 0**
- **Altos: ~28** (billing 8, produção/piloto 5, comércio 5, frontend 5,
  canais 3, schema 3, docs 3 — menos sobreposições)
- **Médios: ~70** — maioria corrigida localmente no pass de médios de
  28/12 à noite (ver § Status dos médios); subitens adiados listados lá
  não contam como corrigidos.
- **Baixos/info: ~50**

A arquitetura de segurança é forte onde foi desenhada: webhook fail-closed com
comparação em tempo constante, ledger de publicação com chave determinística,
reserva de verba atômica antes de chamada paga, token de portal só como hash,
isolamento por organização consistente, CPF/CNPJ fora de logs. Os problemas
concentram-se em **recuperação de erro, idempotência de borda, gates que só
existem na UI e truncamentos silenciosos**.

## Top 10 correções (antes de vender)

1. **Checkout repetido cria múltiplas assinaturas no Asaas** (billing H1) —
   sem checar assinatura viva nem chave de idempotência; duplicada só cancela
   após pagamento, sem estorno automático. Cobrança dupla real.
2. **Flags de troca de plano/proporcionalidade só escondem a UI** (billing H2)
   — API direta executa fluxo Asaas não homologado em sandbox.
3. **Cancelar duas vezes (ou race do webhook `SUBSCRIPTION_DELETED`) apaga o
   acesso já pago** (billing H4/H5) — viola a política D08 aprovada.
4. **`TRIAL_SIGNAL_SALT` com default público** e fora do `.env.example`
   (billing H3 / schema M5) — hash de CPF/e-mail atacável por dicionário.
   Falhar fechado sem a variável.
5. **Asaas "configurado" só com API key** (billing H6) — sem token de webhook
   vende, cliente paga e não ganha acesso; typo em `ASAAS_ENV` cai em produção.
6. **Consentimento envenenável + tracking antes do consentimento**
   (comércio H1/H3, frontend H4) — submit público com e-mail de terceiro
   reativa consentimento revogado; visitor ID gravado/enviado antes do opt-in.
   Risco LGPD direto.
7. **Vazamento entre clientes da agência** (comércio H2) — custos do painel
   são da organização inteira, exibidos como da marca e devolvidos no portal
   do cliente.
8. **Botão "Ativar" do piloto morto + workspace do piloto inteiro em inglês**
   (frontend H1/H2) — `Checkbox` emite `{value}`, código lê `checked`; 131
   chaves `pl_*` ausentes em todos os idiomas. Fase 7 inutilizável em pt-BR.
9. **`brandId` sem FK nos 9 modelos de piloto/comércio** (schema H1) —
   excluir marca orfana PII do CRM/vendas/portal e operação do piloto segue
   rodando para marca deletada.
10. **Lockfile e OpenAPI desatualizados** (schema H2/H3) — CI com
    `--frozen-lockfile` quebra pelo pacote Asaas novo; ~38 rotas
    `/commerce/*` e `/pilot/*` fora do `openapi.yml`.

## Outros altos relevantes

- Grace expirada nunca cancela no Asaas: assinatura segue gerando cobrança/
  dívida com a org read-only (billing H8).
- Race no trial claim do checkout e falha de registro engolida (billing H7).
- Revogar link público de calendário exige plano Agência+ e org ativa —
  após downgrade/vencimento o calendário segue legível até expirar (≤365d)
  (canais A1 / docs D-02).
- Post de campanha com `approvalStatus=null` publica sem aprovação; edição de
  thread pode trocar o conteúdo aprovado (canais A2).
- Calendário público sem teto de payload (92 dias, expansão 92×) (canais A3).
- Reconciliar gasto `SENT` em voo libera verba com a chamada paga rodando —
  único furo da reserva (piloto H1); runs `UNCERTAIN` sem saída (H2); tarefas
  de produção `UNKNOWN` travam build/render para sempre (H3); render >~40min
  encalha em `WAIT_EXPORT` (H4); tick re-despacha sem claim e take-50 global
  faminta outras orgs (H5).
- Métricas sobre amostras truncadas (500/2.000/5.000) apresentadas como
  totais, sem flag (comércio H4); dedupe de venda sem `brandId` perde venda
  de outra marca (H5).
- Formulário público de vendas se destrói em erro de envio, perdendo o que a
  pessoa digitou (frontend H3).
- URL `javascript:` aceita no catálogo da página pública (docs D-01 /
  comércio M / frontend M) — XSS armazenado por clique.

## Performance — hotspots

1. **Renderização sem teto no frontend**: comércio 500 contatos + 500
   interações + 100 QR; piloto 30×100 runs/eventos; produção 300 cards/1.000
   assets; modal de produção com até ~60 mil `<option>`. Paginar/virtualizar.
2. **Refetch do agregado inteiro a cada mutação** + regeneração de QR
   (comércio/piloto) — invalidar só a fatia alterada.
3. **N+1**: overview de agência, importação, sync social, promote de pauta,
   sweeps de billing (chamada externa por org), grace sem paginação (teto 200).
4. **Consultas sem teto**: reserva do piloto carrega todos os gastos não
   liquidados sob lock da org; calendário público sem `take`; observações de
   research sem teto total.
5. **Signup serializado globalmente** pelo lock de bootstrap em todo cadastro
   Organicat (auth A4) — quick win.
6. **Query de assinatura extra por mutação** sem cache (auth A10) — reusar a
   já carregada no resolver.
7. **Índices faltantes** (schema): FKs de delete (`brandId`, `contactId`,
   `pageId`, `campaignId`, `runId`), índices parciais de status para
   delivery/Post outcome desconhecido, lease de PilotRun, GIN em
   `PilotSpend.scopeKeys`. Tabela priorizada no relatório de schema.
8. **Migração com lock de escrita**: `CREATE UNIQUE INDEX` não-concorrente em
   `Post` dentro de transação Prisma + backfills sem índice (schema M3).
9. **PDF com Chromium por requisição** e logo HTTPS arbitrário (comércio M).
10. **Bundle**: chunk pt de tradução 628 KB raw; revisar imports pesados nos
    workspaces novos.

## Quick wins (baixo esforço, alto retorno)

1. Regenerar `pnpm-lock.yaml` e `openapi.yml`.
2. Bloco Organicat no `.env.example` (8 variáveis lidas no código e ausentes)
   + falhar fechado sem `TRIAL_SIGNAL_SALT`.
3. Corrigir leitura do `Checkbox` no piloto e registrar chaves `pl_*` em pt.
4. Gate das flags de plano também na API, não só na UI.
5. Isentar revogação de link externo de paywall/read-only.
6. Allowlist `https:` na URL do catálogo público.
7. Remover lock global do signup Organicat; gate de permissão do ByokUsage.
8. `sales: []` ⇒ zero conhecido, não "sem dados"; flag de truncamento nas
   métricas.
9. Cabeçalho do `projectstate.md` atualizado (parado na Fase 6) e registros
   F7/F8 em REGISTROS/PLAYBOOK/ACEITE/CHANGELOG.
10. `@CheckPolicies` de classe é decorativo (guard lê só o handler) — ou
    corrigir o guard, ou registrar a decisão de liberar F5–F8 em todos os
    planos (hoje é o comportamento real, sem decisão D06).

## Lacunas de teste

- Billing: sem testes novos do orquestrador (taxId/trial-claim/notify/resume),
  sem concorrência (checkout duplo, trial claim, ensureCustomer);
  `billing-lifecycle.spec` reimplementa a semântica à mão.
- Comércio/agência: só 14 testes de helpers puros; zero serviço/repo/
  controller/frontend/integração.
- Produção/piloto: 23 testes de regra com transação mockada; zero advance/
  gate/queue/attest, claim/lease, dispatch Inngest, concorrência em banco.
- Canais/estratégia: sem spec de publicationOnce, research, business-profile,
  reconcile/restore.
- Frontend: nenhum teste dos workspaces novos exceto payer-identity — foi
  assim que o botão morto do piloto e o formulário que se destrói passaram.

## Docs

Preços/cotas batem exatamente entre PLAYBOOK, FASE-1, projectstate, CHANGELOG
e `pricing.ts` (TBD de posts Agência/Agência+ marcado). D06a/D08 coerentes.
Docs de fase honestos sobre aceite aberto e migrações não aplicadas. Atrasos:
REGISTROS/PLAYBOOK/ACEITE/CHANGELOG/agents pararam na Fase 6; decisões
D06/D07/D09–D12 vencidas sem estado "adiada"; anual 10× sem ID de decisão.

## Status das correções top-10 (28/12/2026, noite)

A pedido do João ("Corrige os 10 mais graves agora"), implementado localmente
na cópia da VM, sem push/PC/contas/chaves reais, migrações escritas não
aplicadas, testes focados no Vitest emprestado (install segue bloqueado):

1. ✅ Checkout idempotente: reusa invoice viva do mesmo plano, plano pago não
   revende, leftover não pago cancelado antes, checkout serializado por org.
2. ✅ Flags planChange/proration com gate no serviço/API (fail closed).
3. ✅ Cancelar idempotente, `cancelAt` pré-gravado antes do DELETE, webhook
   infere período pago (D08).
4. ✅ `TRIAL_SIGNAL_SALT` sem default público, fail closed fora de dev/test,
   HMAC-SHA-256. Operacional: gerar segredo ≥16 chars antes de vender;
   trocar salt/algoritmo zera histórico anti-abuso.
5. ✅ Asaas só configurado com API key + webhook token + `ASAAS_ENV` válido;
   env inválido nunca cai em produção.
6. ✅ Submit público nunca concede/reativa consentimento (lead nasce UNKNOWN;
   double opt-in ainda não implementado — pendência registrada); tracking/
   visitor ID/UTM só após opt-in, server ignora sem consentimento.
7. ✅ Custos escopados por marca; portal do cliente com DTO mínimo sem
   custos internos.
8. ✅ Botão Ativar do piloto corrigido (`value`, não `checked`); 133 chaves
   `pl_*`/`cm_*` nos 16 catálogos, pt-BR no `pt`.
9. ✅ FK `brandId → AIBrandProfile ON DELETE CASCADE` + índice nos 9 modelos,
   migração `20261228230000_brand_fk_pilot_commerce` NOT VALID, não aplicada;
   follow-up: limpeza de órfãos + VALIDATE CONSTRAINT após aplicar.
10. ⚠️ Bloqueado neste ambiente (sem pnpm/node_modules, trust policy):
    lockfile sem provider-asaas e OpenAPI sem 39 rotas; comandos exatos no
    projectstate.md para rodar no PC/Kiri.

## Status dos altos restantes — frente frontend+schema/docs (28/12/2026, noite)

- ✅ Frontend H3: formulário público de vendas separa erro de carga de erro
  de envio (inline, sem perder o digitado nem o catálogo), bloqueia
  duplo-envio (`sending` + botão desabilitado), `required`/`aria-required`
  reais e erro de rede tratado. H5 (parcial): spec novo
  `public-pages.spec.tsx` (erro preserva input, rede, duplo-submit, link
  https) registrado no `vitest.config.ts` do frontend. H1/H2/H4 já estavam
  no top-10 (itens 8 e 6).
- ✅ Docs D-01 (defesa na renderização): catálogo público só renderiza link
  `https://`. O refine no schema do helper (`commerce.ts`, frente commerce)
  continua pendente para fechar na escrita.
- ✅ Docs D-02: `GET`/`DELETE /calendar-share` sem policy de plano (só
  `posts:update`); `PUT` segue Agência+ (`EXTERNAL_LINK`); revogação também
  isenta do bloqueio read-only no `PoliciesGuard`. Mesmo padrão no portal
  da Fase 8 fica para a frente commerce conferir.
- ✅ Docs D-03 / schema M5 (`.env.example`): bloco Organicat completo já
  presente (8 variáveis + salt), verificado nesta frente.
- ✅ Schema fora do top-10 (M1 mínimo/M7 parcial/índices P1-P2): FKs
  `organizationId` NOT VALID em PostVersion/PublicationDelivery/PilotSpend,
  `scopeKeys` com backfill+default, CHECKs NOT VALID de centavos/confiança,
  índices de FK-delete/sweep e índice parcial concorrente de
  `publishOutcome='unknown'` — migrações `20261229120000`/`20261229120100`,
  aditivas, escritas e **não aplicadas**; VALIDATE CONSTRAINT é follow-up
  por deployment. H2/H3 de schema (lockfile/OpenAPI) seguem bloqueados
  neste ambiente (top-10 item 10). FKs compostas de tenant (M1 completo),
  `productionKey` global (M6) e retenção de ledgers (M4) seguem abertos
  como decisão, registrados em `agents/database.md`.

## Status dos altos restantes — demais frentes (28/12/2026, noite)

- ✅ Billing H7: reserva atômica de trial claim antes do vendor, fail-closed.
  H8: sweep cancela assinatura no Asaas após grace expirada, com rails
  anti-cancelamento de pagante; adapter reporta past_due corretamente.
  Auth/BYOK não tinha HIGH. Testes focados 380/380.
- ✅ Canais A1 revogação de link sem paywall; A2 aprovação de campanha
  estrita (`not_required` explícito, migração `20261229140000` não
  aplicada); A3 tetos + flag `truncated` no calendário público. 260 testes.
- ✅ Piloto/produção H1–H5: reconcile não libera gasto em voo, saídas de
  UNCERTAIN (retomar/abandonar), UNKNOWN com reclaim/reset auditado,
  deadline WAIT_EXPORT, tick com claim + round-robin por org. Migração
  `20261229130000` não aplicada. 42/42 testes.
- ✅ Comércio H4 agregados SQL exatos + flags de truncamento; H5 dedupe
  por marca (migração `20261229110000` não aplicada); URL do catálogo só
  HTTPS na escrita e leitura (fecha D-01). 36/36 testes.
- ⚠️ Restam (naquele momento; médios tratados depois, ver § Status dos
  médios): lockfile/OpenAPI (ambiente), ~70 médios, ~50 baixos,
  performance (listas sem teto, N+1, índices restantes), i18n das chaves
  novas do piloto/produção nos 16 catálogos, revogação do portal Fase 8
  sem paywall (conferir), builds/suítes/aceite no PC.

## Status performance (28/12/2026, noite)

A pedido do João ("Agora ataca a performance"), 5 frentes locais na VM, sem
push/PC/contas, migrações escritas não aplicadas, testes focados no Vitest
emprestado (install bloqueado, sem builds/suítes completas):

- ✅ Frontend: janela de renderização "Mostrar mais" em comércio (500→30),
  piloto (runs 3.000→100 no DOM), produção (300 cards/1.000 assets→30);
  modal ~60 mil `<option>` → teto 50/select com busca (pior caso ~3,1 mil);
  QR com cache por URL, só visíveis, 0 regeneração em mutação sem mudança
  de página; patch local SWR em mutações simples de comércio; lote de
  produção com 1 refetch no fim. Payload do agregado segue inteiro
  (paginação de rede exige endpoint). Testes 5/5 + 1/1 + regressão 7/7.
- ✅ Backend N+1/sem teto: overview agência 100×4 queries → 4 groupBy;
  importação lookup em lote (1.000/chunk), regras 1×; sync social 200
  inserts → 1 createMany; promote 1 query IN + 1 de grupos, DTO máx 100;
  sweeps billing concorrência 5; grace paginado por cursor (antes teto 200
  único); reserva piloto agregado SQL 1 linha/scope sob o mesmo lock;
  research teto 5.000 obs/marca + totais/flags truncated. Testes focados
  comércio 18/18, piloto 27/27, research 4/4, promote 8/8, grace 36/36.
- ✅ Auth: signup sem lock global (só bootstrap + lock por sinal de trial,
  cadastros distintos em paralelo); mutação sem policies 0 query de
  assinatura, com policies 1 (antes 1–2). Testes 134/134 + 99/99 + adjacentes.
- ✅ Schema: índices da tabela já cobertos por migrações anteriores não
  aplicadas; adicionado GIN `PilotSpend.scopeKeys` e unique de
  `Post.productionKey` movido para CREATE UNIQUE INDEX CONCURRENTLY com
  procedimento de recuperação. `prisma validate` não rodou aqui — rodar no PC.
- ✅ PDF/bundle: pool de 1 Chromium, semáforo 2 (fila 16 → 503), timeout
  20s → 504, cache 60s + dedupe, logo com guards anti-SSRF embutido data
  URI, rede do Chromium bloqueada; i18n preload 16 locales (10,06 MiB) →
  só pt (622 KiB), ResearchCalendar/ByokUsage via next/dynamic. Testes 28/28 + 9/9.

Restam de performance: paginação de rede do agregado (endpoint), refetch em
mutações do piloto/produção dirigidas pelo servidor, `getCampaignDrafts/Posts`
sem take (decisão de API), cursor do sync social, PDF de campanha ainda
launch-por-request, índices P2 de ordenação, cache PDF por processo.

## Status dos médios (28/12/2026, noite) — fechamento do pass

Quatro frentes locais na VM, sem push/PC/contas/chaves reais. Migrações
escritas e **não aplicadas**; testes apenas focados, no ambiente/Vitest
emprestado (install segue bloqueado) — sem builds, typecheck completo ou
suítes inteiras neste pass.

Contagem honesta: a base deduplicada era **~70 médios**. Os IDs tratados
nas quatro frentes somam 72 antes da deduplicação entre frentes
(A 21 + B 19 + C 20 + D 12), ou seja, a maioria dos ~70 foi corrigida
localmente; os subitens adiados abaixo **não** contam como corrigidos e
alguns IDs foram fechados só parcialmente por causa deles.

- ✅ **A · Billing/auth**: M1–M16 e A1–A5 corrigidos. Adiados (decisão/
  conta do João): plano anual (yearly), cotas D06 e homologação no
  sandbox do Asaas.
- ✅ **B · Canais + piloto/produção**: canais M1–M12 e piloto/produção
  M1–M7 corrigidos. Adiados: gate de plano do research, formato (API
  shape) das flags de truncamento e precificação de provedores
  (provider pricing).
- ✅ **C · Comércio + frontend**: comércio M2–M12 e frontend M4–M12
  corrigidos (M1–M3 de cada um já haviam sido tratados nos altos/top-10).
  Adiados: ballot-stuffing nos testes A/B, retenção/double opt-in de
  leads e i18n completa das chaves novas.
- ✅ **D · Schema/docs**: schema M2/M6/M7 e docs D-05/D-09–D-16
  corrigidos (FKs de IDs soltos, `productionKey` único por organização,
  CHECKs/índices, guard mesclando `@CheckPolicies` de classe e
  consistência de docs F7–F9; migrações `20261229161000`–`20261229161200`
  não aplicadas). Adiados: FKs compostas de tenant (M1 completo),
  retenção de ledgers (M4) e gate de plano das Fases 5–8 / decisões
  D06–D14.

Restam fora deste pass: lockfile/OpenAPI (bloqueados neste ambiente,
comandos no `projectstate.md`), ~50 baixos/info, resíduos de performance
listados acima, aplicar as migrações escritas, builds/suítes/aceite
integrado no PC e as homologações externas (Asaas, OAuth).

## Status dos baixos/info (28/12/2026, noite) — fechamento da auditoria

Quatro frentes locais na VM, sem push/PC/contas/chaves reais. Migrações
aditivas escritas e **não aplicadas** (`20261229220000_audit_low_schema`,
`20261229221000_low_audit_channels_pilot`,
`20261229230000_commerce_low_hardening`); testes focados no ambiente
emprestado, sem builds/typecheck completo/suítes inteiras.

- ✅ **A · Billing/auth**: L1–L6 e A6–A8/A11/A12 corrigidos (datas ancoradas
  em America/Sao_Paulo, finishTrial determinístico, webhook eventId por hash
  do corpo + token sem vazar comprimento, CNPJ alfanumérico, copy pt-BR sem
  promessa "100% sem risco", gate único de baseURL anti-SSRF, replay de
  budget com custo na identidade, erros genéricos pt-BR). A5/A10 já fechados.
  Adiado: A9 (funil de publicação), preços de add-ons, anual, D06, sandbox.
- ✅ **B · Canais/piloto/produção**: B1–B10 e L1/L2 corrigidos (PDF
  fail-closed, revisão de aprovação obrigatória ponta a ponta, token de
  calendário criptografado + hash com rotação explícita, índices, medições
  do piloto pelo lado recente, perfil de negócio normalizado/auditado,
  lote de produção resiliente, polling condicional). Adiados: gate do
  research, formato de truncamento, precificação, gates F5–F8, retenção/TTL.
- ✅ **C · Comércio/frontend**: L1–L8 e 12 bullets de frontend corrigidos
  (portal noindex/no-referrer + teto de links + lastUsedAt, pageLink sem
  origin do chamador, slug por marca verificado no servidor, CHECKs de
  enum, sanitização CSV, JSON corrompido degrada sem 500, no-store,
  boundaries de rota, a11y/datas pt-BR, formulários controlados). Adiados:
  ballot-stuffing A/B, retenção/double opt-in, i18n completa.
- ✅ **D · Schema/docs**: L1–L4 e D-13–D-16 corrigidos (trigger de thread
  com snapshot + revisão 1×/transação, guard de upgrade preservando erro,
  createdAt em 3 modelos, helpers com bordas estritas, DTO de change-org,
  aliases exatos de teste). D-16/L3 já fechados. Adiados: FKs compostas de
  tenant, retenção de ledgers, lockfile/OpenAPI.

### Fechamento geral da auditoria

Com este pass, todos os níveis tratáveis localmente foram atacados:
top-10 (9/10), altos restantes, performance, maioria dos médios e
baixos/info viáveis. **Não** significa pronto para lançar. Restam:
lockfile/OpenAPI (PC), aplicar migrações + VALIDATE CONSTRAINT +
`prisma generate`, builds/typecheck/suítes/aceite integrado no PC,
homologação Asaas sandbox, reviews OAuth, VPS/domínio, jurídico aprovado,
segredo de produção do trial, double opt-in, resíduos de performance
(paginação de rede do agregado, PDF de campanha) e decisões do João
(anual, posts Agência, gate Inteligência/F5–F8, retenção, i18n, preços).
