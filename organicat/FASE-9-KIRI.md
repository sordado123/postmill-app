# Fase 9 — registro Kiri

> Atualização de 28/12/2026 · [Revisão no PC e no Kiri](evidencias/revisao-muse-kiri.json). Builds e OpenAPI concluídos. [Migrações aplicadas e atualização funcional no Kiri](evidencias/fechamento-funcional-kiri.json). O registro abaixo corresponde à entrega anterior à revisão.

## Slice C — F9-04 deploy/compose + F9-05 backup/restore + F9-07 README/lançamento (28/12/2026)

Somente docs/scripts/exemplos. **Nada deployado**: sem VPS, domínio, contas,
gasto, push ou escrita no PC.

### F9-04 — Compose, HTTPS, persistência

- Existente conferido: `Dockerfile` da raiz reaproveitável (all-in-one
  não-root, nginx `:5000`, healthcheck `/api/health/live`, entrypoint com
  `prisma migrate deploy`); `docker-compose.yaml` da raiz é quick-start
  upstream (imagem pública sem código Organicat, sem TLS, Spotlight,
  Redis externo) — documentado como não-usável para a Organicat.
- Novos em `organicat/deploy/`: `docker-compose.organicat.example.yaml`
  (build do fork com tag por revisão, Caddy único publicando 80/443,
  Postgres/Redis/app só na rede interna, volumes nomeados incl.
  `caddy-data`, segredos `${VAR:?}` fail-closed, URLs derivadas do domínio,
  logs com rotação, sem Spotlight), `Caddyfile.example` (ACME automático),
  `.env.organicat.example` (mínimo de produção) e `validar-env.sh`
  (fail-closed: domínio/https, segredos ≥ 32 distintos,
  `TRIAL_SIGNAL_SALT`, marca/jurídico, Asaas × modo, e-mail+Inngest,
  permissão 600; `--sandbox` para ensaio; nunca imprime segredo).
- Roteiro completo em `organicat/DEPLOY.md` (arquitetura, passo a passo,
  atualização/rollback, limites).
- Validação local: YAML parseado (PyYAML — 4 serviços, só Caddy com portas),
  `bash -n` nos 3 scripts. `validar-env.sh`: exemplo falha como esperado;
  `.env` sintético sandbox passa em `--sandbox` e é barrado em produção
  (domínio de exemplo + `ASAAS_ENV=sandbox`). Sem Docker neste ambiente:
  `docker compose config`/`up` reais ficam para o ensaio em VPS de teste.

### Env — completude `.env.example` × código

- 307 nomes `process.env.*` em `apps/`+`libraries/`; 282 documentados.
  Acrescentadas ao fim do `.env.example` as que faltavam do fork:
  `NEXT_PUBLIC_ORGANICAT_BR`, `..._LOGO_PATH`, `..._FAVICON_PATH`,
  `ORGANICAT_TERMS_URL`, `ORGANICAT_PRIVACY_URL`,
  `ORGANICAT_SUPPORT_EMAIL`, `ASAAS_USER_AGENT`. Restante não documentado é
  interno/CI/teste/dev/add-ons Stripe (registrado no DEPLOY.md).

### F9-05 — Backup diário externo + restore

- `organicat/deploy/backup.sh`: `flock`, `pg_dump -Fc` via container, tar do
  volume de uploads (ou `MEDIA_DIR`), manifesto sem segredos, criptografia
  opcional `age`/`gpg` por env, `SHA256SUMS`, cópia externa rsync
  (`BACKUP_RSYNC_DEST` — sem ele avisa que não é cópia externa), retenção
  local (padrão 14 dias), `--dry-run`.
- `organicat/deploy/restore.sh`: padrão dry-run (lista + verifica checksum);
  restore real só com `--confirmar` + `RESTORE_ACK=entendo`, descriptografa
  `.age`/`.gpg`, `pg_restore --clean --if-exists`, mídia no volume; runbook
  de ensaio isolado e reconciliação pós-restore no DEPLOY.md.
- Agendamento de exemplo: `organicat-backup.cron.example` e
  `organicat-backup.{service,timer}.example` (usar um dos dois).
- Validação: `bash -n` OK; `backup.sh --dry-run` OK (avisos de sem
  criptografia/sem destino externo disparando); `restore.sh` dry-run sobre
  backup falso verificou checksums e **rejeitou** arquivo adulterado
  (exit 1). Backup/restore reais com Postgres/Docker: não executados
  (sem Docker aqui) — ensaio obrigatório antes do lançamento.

### F9-07 — README + lançamento

- `README.md`: nova seção "Organicat (fork brasileiro)" antes de License
  (instalação dev, produção via DEPLOY.md, fonte correspondente AGPL-3.0 da
  revisão deployada, avisos OAuth/Asaas/segredos).
- `organicat/LANCAMENTO.md`: checklist com bloqueantes — VPS/domínio/HTTPS,
  ensaio e restore ensaiado, imagens por digest, `TRIAL_SIGNAL_SALT`,
  Asaas sandbox→produção (conta ainda inexistente), reviews OAuth por canal,
  jurídico/LGPD, double opt-in pendente, fonte AGPL pública, lockfile
  `--frozen-lockfile`, OpenAPI regenerado, rollback e ordem do dia D.

### Limites

Exemplos não executados em infraestrutura real; tags de imagem móveis a
fixar por digest no lançamento; provedor de VPS/storage externo,
monitoramento/alerta e RPO/RTO são decisões pendentes do checklist.

## Slice A — F9-01 operação admin + F9-02 anti-abuso (28/12/2026)

Implementação local, sem push/PC/contas/gasto/chaves reais. Migração escrita,
**não aplicada**.

### Auditoria do existente (reaproveitado, não duplicado)

- Super-admin: `SuperAdminGuard` + `User.isSuperAdmin`; concessão de plano já
  existia (`POST /billing/add-subscription` → `grantSubscription`, cancela a
  assinatura do vendor antes, recusa lifetime, intent de recuperação,
  auditoria), códigos lifetime (`/admin/lifetime-codes`), overrides de limite
  e desconto do vendor. Impersonação existia só com cookie de 24h e auditoria
  best-effort de início (sem motivo, sem fim, sem expiração no servidor).
- Anti-abuso: verificação de e-mail já existia (solicitar/confirmar,
  `emailVerified`) e o trial já é limitado por `TrialClaim` (hash de
  e-mail/documento, sobrevive à exclusão da org). Faltava detectar/conter
  publicação em massa. Jobs já registram em `InngestFunctionRun`/`Errors`.

### F9-01 — operar organizações, receita, assinaturas, inadimplência, jobs, concessões e cupons

- Novas rotas `/admin/ops/*` (`AdminOpsController`, no
  `authenticatedController`, `SuperAdminGuard` + checagem por handler;
  operador comum recebe 403 — testado): `GET overview` (totais por
  status/plano, MRR só de pagante vivo — trial/concessão/lifetime/
  inadimplente fora —, valor inadimplente e orgs em graça, usuários sem
  e-mail verificado, jobs recentes/falhos 24h/travados >30min, erros de
  publicação 24h, cupons, concessões ativas, casos de abuso, impersonações
  ativas, trial claims), `GET organizations` (busca/paginação, status da
  assinatura, contagens), concessão/expiração, cupons, impersonações e
  casos de abuso.
- Concessão com motivo obrigatório e prazo opcional (`PlanGrant`
  PENDING→ACTIVE/FAILED): aplica pelo caminho existente, agenda o fim na
  assinatura manual (`cancelAt`/`trialEndsAt`) e audita
  (`admin.plan_grant`). Expirar (`POST /admin/ops/grants/:id/expire`, motivo
  obrigatório) encerra a assinatura manual na hora sem tocar plano pago
  comprado depois, e audita (`admin.plan_grant_expire`).
- Cupons (`AdminCoupon`/`AdminCouponRedemption`): criar/listar/desativar/
  resgatar por org, percentual ou fixo em centavos, plano opcional, janela
  de validade, teto de resgates com claim atômico, um resgate por org,
  desconto calculado sobre o preço mensal do catálogo e auditado.
- Impersonação com motivo (≥10 caracteres), prazo 5–240min (padrão 60) e
  sessão persistida (`ImpersonationSession`): início auditado fail-closed
  (sem auditoria, sem cookie), fim auditado (`POST /user/impersonate/end` e
  no logout) e expiração/fim conferidos no servidor a cada requisição
  (`AuthContextResolver` exige sessão ativa) — cookie sozinho não impersona.

### F9-02 — verificar e-mail, limitar trial, detectar publicação em massa

- E-mail/trial: já existiam (acima); o overview expõe os contadores para
  operação. Nenhum fluxo novo duplicado.
- Detecção (`POST /admin/ops/organizations/:orgId/abuse/evaluate`): sinais
  da última hora (org, canal mais ativo, maior grupo de conteúdo idêntico;
  importados fora) contra limiares que escalam com a cota do plano — pico
  legítimo de agência (agendar o mês) não dispara. `WARN` avisa a org;
  `CONTAIN` pausa novos agendamentos/publicações por 60min, só no canal que
  inundou quando o resto da org está normal (repetição idêntica é org-wide).
  Rascunho continua livre; a contenção é conferida no `PostsService.createPost`
  (schedule/now). Caso (`AbuseCase`) com motivos/sinais, aviso in-app+e-mail
  à org, auditoria de detecção e revisão/liberação pelo operador com nota
  obrigatória (`admin.abuse_review`/`admin.abuse_release`).

### Migração e verificação

- `20261229090000_admin_ops_anti_abuse`: aditiva (5 tabelas novas), aprovada
  no `schema-destructive-guard` (nenhum comando destrutivo), `prisma validate`
  OK com o Prisma emprestado. **Não aplicada** em banco algum.
- Testes focados aprovados: **22** (núcleo puro 9 em
  `libraries/helpers/src/organicat/admin-ops.spec.ts`; serviço 10; controller
  3), com o Vitest emprestado de `~/workspace/postmill-test` e aliases
  temporários, como nas Fases 7/8. Transpile dos arquivos tocados OK.
  Isso é indicativo, não aceite integrado.

### Limites

- Sem builds/typecheck completo/OpenAPI regenerado (rotas `/admin/ops/*`
  fora do `openapi.yml`), sem jornada no navegador e sem UI nova — a
  superfície é API para o app admin separado; a tela de impersonação desse
  app precisa passar `reason`/`minutes` (contrato mudou de `{id}` para
  `{id, reason, minutes?}`).
- Cupom registra o direito ao desconto; aplicar na cobrança do vendor
  (Asaas) não foi ligado nesta fatia (sem conta/sandbox) — reconciliação
  manual até a homologação. MRR é estimado pelo catálogo BRL, não receita
  conciliada do provedor.
- Avaliação anti-abuso é disparada pelo operador (endpoint), não por cron/
  gatilho automático na publicação; contenção vale para schedule/now via
  `createPost` (posts já na fila não são retirados). Limiares são hipótese
  inicial a calibrar com uso real.

## Slice B — F9-03 privacidade + F9-06 observabilidade (28/12/2026)

Auditoria primeiro: já existiam exportação de acesso (`GET /user/me/export`,
sem segredos, auditada), exportação de portabilidade da organização cifrada,
exclusão completa de conta/organização (`DeletionService`: banco filho→pai,
mídia via fila de storage pós-commit, spool de exportação, cancelamento no
provedor, tombstone de auditoria), aceite único `tosVersion`, health
live/ready (banco+Redis) + inngest, `x-request-id` e scrubber do Sentry.
Lacunas preenchidas abaixo; nada de push/PC/contas/gasto/chaves reais.

### F9-03 — Consentimentos, exportação, exclusão, tombstone

- **Consentimentos versionados** (`ConsentRecord`, append-only): finalidades
  TERMOS/PRIVACIDADE (obrigatórias) e MARKETING/RASTREAMENTO (opcionais),
  versão corrente `2026-12-28.1`; último registro vence; versão antiga =
  desatualizado com reaceite; obrigatório não revoga com conta ativa
  (caminho é excluir a conta); aceite legado `tosVersion` conta como versão
  antiga. IP só como hash. Rotas `GET/POST /privacy/consents`, sem gate de
  billing/RBAC (direito LGPD vale em organização somente-leitura/expirada —
  `/privacy` entrou nos prefixos permitidos do guard).
- **Exportação**: histórico de consentimentos entrou no export de acesso;
  portabilidade cifrada da organização permanece a via completa.
- **Exclusão com identidade/escopo** (`POST /privacy/erasure` +
  `GET /privacy/erasure-plan`): reautenticação por senha (ou e-mail digitado
  em conta sem senha), confirmação `EXCLUIR`, conta só pelo titular,
  organização só pelo owner, impersonação recusada. Executa o
  `DeletionService` existente (banco/mídia/filas/cancelamento) e devolve o
  plano com as **retenções justificadas** (tombstone sem PII, fiscal,
  hash antiabuso de trial, logs de segurança 180d, backups em rotação).
- **Tombstone + reaplicação após restauração** (`ErasureTombstone`, sem FK e
  sem dado pessoal, hash com pepper `ORGANICAT_TOMBSTONE_PEPPER`): gravado
  antes de apagar em todos os caminhos de exclusão (inclusive os antigos
  `DELETE /user/me` e de organização), concluído após. Operador exporta a
  lista (`GET /privacy/tombstones`, superadmin) e **guarda fora do backup**;
  após restore, `POST /privacy/tombstones/reapply` apaga de novo quem
  voltou — idempotente, ausente não é erro. Sem a migração aplicada, a
  exclusão prossegue e avisa no log (fail-open registrado, não silencioso).
- **Jurídico rascunho** em `organicat/legal/` (termos, privacidade, DPA +
  README), pt-BR, marcados **RASCUNHO pendente de revisão jurídica do
  João**, com placeholders e nota de fonte correspondente AGPL-3.0
  (seção 13). Páginas `/termos` e `/privacidade` seguem mostrando
  "documento não disponibilizado" até aprovação/configuração — de propósito.

### F9-06 — Saúde, logs, alertas, correlação

- `GET /health` agora avalia banco, Redis, disco (`statfs`,
  `ORGANICAT_DATA_DIR`), memória, fila (job cron mais antigo em execução) e
  falhas na última hora (funções cuja última execução falhou), com status
  `ok|degradado|indisponivel`, sinais, alertas e `correlationId`
  (do `x-request-id`). Live/ready inalterados; desconhecido é `null`, nunca
  zero nem alerta. Limites no núcleo puro (`HEALTH_THRESHOLDS`).
- **Alertas** (`ObservabilityAlert`): disparo, cooldown de 60 min antes de
  renotificar e resolução notificada uma vez; log estruturado sempre e
  webhook **opcional** `ORGANICAT_ALERT_WEBHOOK_URL` via `safeFetch`
  (vazio = só log; nada é enviado por padrão).
- **Logs estruturados sem segredos**: `structuredLog`/`redactSecrets` no
  núcleo (chaves sensíveis, Bearer, `sk-`, query token, CPF) usados nos
  eventos novos de privacidade/observabilidade, sempre com correlação
  quando há request. Logs legados do Nest não foram migrados nesta fatia.

### Migração e verificação

- `20261229100000_privacy_observability` aditiva (3 tabelas novas), guard de
  destrutivas limpo e `prisma validate` aprovado. **Não aplicada.**
- Núcleo puro `libraries/helpers/src/organicat/privacy-observability.ts` com
  **14 testes focados aprovados** (consentimento/reaceite/revogação,
  identidade/escopo, plano/retenções, tombstone idempotente, redação/log,
  saúde/alertas/cooldown/resolução) via Vitest emprestado de
  `~/workspace/postmill-test`, como nas fases anteriores. Sintaxe
  (transpile) dos arquivos novos/alterados conferida.
- Não executados: instalação (bloqueada), builds, typecheck completo,
  suítes existentes de health/export/exclusão (dependências ausentes nesta
  cópia — falha de import, não de asserção), migração aplicada, jornada no
  navegador, webhook real, OpenAPI regenerado (rotas `/privacy/*` fora do
  `openapi.yml`). Aceite F9-03/F9-06 continua aberto: exportar/excluir em
  ambiente real conferindo banco/mídia/filas, restaurar backup e reaplicar
  tombstones, simular job falho/fila atrasada/disco/memória e conferir
  alerta+resolução+correlação sem segredos.
