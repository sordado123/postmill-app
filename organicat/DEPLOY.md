# Deploy e backup da Organicat (F9-04 + F9-05)

> **Estado: documentação e exemplos. Nada foi deployado.** Não há VPS,
> domínio, conta Asaas de produção nem autorização de gasto. Este documento é
> o roteiro para quando isso existir; cada passo marcado *ensaio* deve ser
> executado primeiro numa VPS de teste descartável. Complementa
> [OPERACAO.md](OPERACAO.md) e o guia upstream em
> `docs/operations-guide/` (docker, backup-and-retention, upgrading).

Arquivos deste slice, em [`deploy/`](deploy/):

| Arquivo | O que é |
|---|---|
| `docker-compose.organicat.example.yaml` | Compose de produção (app do fork + Postgres + Redis + Caddy) |
| `Caddyfile.example` | HTTPS automático (ACME) + proxy para a app |
| `.env.organicat.example` | `.env` mínimo de produção (referência completa: `../.env.example`) |
| `validar-env.sh` | Validação fail-closed do `.env` antes de subir |
| `backup.sh` / `restore.sh` | Backup diário e restore (dry-run por padrão no restore) |
| `organicat-backup.cron.example` | Agendamento via cron |
| `organicat-backup.service.example` + `.timer.example` | Agendamento via systemd (alternativa ao cron) |

## O que já existia (e por que não basta)

- `Dockerfile` da raiz: imagem all-in-one boa (não-root, nginx `:5000` →
  backend `:3000` + frontend `:4200`, healthcheck em `/api/health/live`,
  entrypoint roda `prisma migrate deploy` antes de servir e substitui
  `NEXT_PUBLIC_BACKEND_URL` em runtime). **Reaproveitada como está.**
- `docker-compose.yaml` da raiz: é o quick-start do Postmill upstream —
  puxa a imagem pública `ghcr.io/postmill-ai/postmill-app` (**sem o código
  Organicat**), publica a app direto em `4007` sem TLS, traz Spotlight de
  debug, espera Redis externo e tem segredos de exemplo. Serve para conhecer
  o upstream; **não** é o deploy da Organicat.
- `docs/operations-guide/backup-and-retention.md`: explica o que copiar
  (banco, uploads, `JWT_SECRET`/`ENCRYPTION_KEY`), mas o exemplo de
  automação é genérico, sem checksum, criptografia, cópia externa nem
  restore testado. Os scripts daqui fecham essas lacunas.

## Arquitetura do exemplo

```
internet ──443/80──> Caddy (TLS ACME, único com portas publicadas)
                        │ rede interna organicat-net
                        └──> app :5000 (nginx interno: /api, /uploads, frontend)
                                ├──> postgres:5432 (sem porta publicada)
                                └──> redis:6379   (sem porta publicada)
volumes: organicat-postgres, organicat-uploads, organicat-config,
         organicat-redis, caddy-data (certificados), caddy-config
```

Decisões e porquês:

- **Build do fork, tag por revisão.** `image: organicat:${ORGANICAT_IMAGE_TAG}`
  com a tag = SHA do commit deployado. Rollback = voltar a tag anterior e
  `up -d`, sem rebuild. Nunca usar a imagem upstream.
- **Só o Caddy publica portas.** Postgres/Redis/app só na rede interna;
  administração do banco via `docker compose exec postgres psql`.
- **URLs derivadas de `ORGANICAT_DOMAIN`** no Compose (`MAIN_URL`,
  `FRONTEND_URL`, `NEXT_PUBLIC_BACKEND_URL=https://domínio/api`), para não
  divergirem entre si. `DATABASE_URL`/`REDIS_URL` internos sobrescrevem o
  `.env`, para a app nunca apontar por engano para banco de dev/externo.
  (Redis gerenciado externo é alternativa válida: remover o serviço e a
  sobrescrita, pôr `rediss://...` no `.env`.)
- **Persistência**: banco, uploads e certificados em volumes nomeados com
  prefixo fixo (`name: organicat`). `docker compose down` **sem** `-v`
  preserva; `down -v` apaga tudo — nunca em produção. O volume
  `caddy-data` evita pedir certificado novo a cada recreate (rate-limit do
  Let's Encrypt).
- **Migrações no boot** pelo entrypoint (`prisma migrate deploy`, nunca
  `db push`). Backup antes de subir versão com migração nova.
- **Logs com rotação** (`json-file`, 10 MB × 3) em todos os serviços.
- Sem Spotlight/debug em produção.

## Passo a passo (quando houver VPS + domínio)

Pré-requisitos fora deste repo: VPS com Docker + Compose v2, DNS `A/AAAA` do
domínio para a VPS, firewall só com 22 (SSH, idealmente restrito), 80 e 443,
usuário de deploy sem login root direto, atualizações de segurança do SO.

1. Clonar o fork na revisão escolhida; registrar o SHA.
2. `cp organicat/deploy/.env.organicat.example .env`, preencher tudo
   (segredos com `openssl rand -hex 32`), `chmod 600 .env`.
3. `./organicat/deploy/validar-env.sh .env` — **fail-closed**: domínio real,
   URLs https, segredos ≥ 32 e distintos, `TRIAL_SIGNAL_SALT` presente,
   marca/jurídico preenchidos, Asaas coerente com o modo, e-mail + Inngest
   ligados. Não sobe se falhar. (`--sandbox` só para ensaio.)
4. Trocar o e-mail ACME no `Caddyfile.example` e o caminho do volume de
   mídia se necessário; conferir com
   `docker compose -f organicat/deploy/docker-compose.organicat.example.yaml config`
   (expande e valida o Compose sem subir nada).
5. `ORGANICAT_IMAGE_TAG=<sha> docker compose -f ... up -d --build`.
6. Verificar: `docker compose ps` (healthchecks verdes),
   `curl -I https://<domínio>` (TLS válido, redirect de http),
   cadastro fechado (`DISABLE_REGISTRATION=true` até o lançamento),
   login do admin, upload de mídia de teste, job de teste no Inngest,
   webhook Asaas sandbox chegando. *Ensaio completo antes em VPS de teste.*
7. Instalar o backup (abaixo) e **ensaiar um restore** antes de abrir
   cadastro. Sem restore ensaiado, não há lançamento (ver
   [LANCAMENTO.md](LANCAMENTO.md)).

Atualização de versão: backup → build com tag nova → `up -d` → smoke tests →
manter a imagem anterior para rollback. Migração destrutiva exige plano
próprio (ver `docs/operations-guide/schema-rollback.md`); não retroceder
banco sem avaliar escritas posteriores.

## Variáveis de ambiente — completude

Conferência automática código × `.env.example` (28/12/2026): 307 nomes
`process.env.*` em `apps/`+`libraries/`, 282 documentados (incl. comentados).
As variáveis Organicat/Asaas que faltavam (`NEXT_PUBLIC_ORGANICAT_BR`,
`..._LOGO_PATH`, `..._FAVICON_PATH`, `ORGANICAT_TERMS_URL`,
`ORGANICAT_PRIVACY_URL`, `ORGANICAT_SUPPORT_EMAIL`, `ASAAS_USER_AGENT`)
foram acrescentadas ao fim do `.env.example`. O restante não documentado é
interno/CI/teste/dev (ex.: `CI`, `GITHUB_SHA`, `*_E2E_*`, `DEV_SEED_*`,
`NEXT_PUBLIC_ADDON_*` de add-ons Stripe) — não é exigência de deploy, mas
vale uma passada de documentação upstream um dia.

Obrigatórias na prática (o `validar-env.sh` cobra): `ORGANICAT_DOMAIN`,
`POSTGRES_PASSWORD`, `JWT_SECRET`, `ENCRYPTION_KEY` (desde o primeiro
deploy — introduzir depois torna segredos `v2:` ilegíveis),
`TRIAL_SIGNAL_SALT` (≥ 32; sem ele o código desativa o trial, fail-closed),
`NEXT_PUBLIC_ORGANICAT_BR=true`, URLs de termos/privacidade, e-mail de
suporte, `ASAAS_API_KEY` + `ASAAS_WEBHOOK_TOKEN` + `ASAAS_ENV`,
`EMAIL_PROVIDER`/`EMAIL_FROM_ADDRESS`/`EMAIL_FROM_NAME`,
`USE_INNGEST=true` + `INNGEST_EVENT_KEY`/`INNGEST_SIGNING_KEY`.
Confirmar no ensaio: `TRUST_PROXY_HOPS` (Caddy = 1 camada) e o
comportamento de IP real/rate-limit atrás do proxy.

## Backup diário externo (F9-05)

`deploy/backup.sh` faz, nesta ordem: trava anti-concorrência (`flock`) →
`pg_dump -Fc` via container do Postgres → tar do volume de uploads (ou de
`MEDIA_DIR`) → manifesto (data, projeto, revisão git; **sem segredos**) →
criptografia opcional (`age` com `BACKUP_AGE_RECIPIENT`, ou `gpg` com
`BACKUP_GPG_RECIPIENT`) → `SHA256SUMS` → cópia externa via rsync
(`BACKUP_RSYNC_DEST`) → retenção local (`RETENTION_DAYS`, padrão 14).

Regras que o script impõe ou denuncia:

- Sem `BACKUP_RSYNC_DEST`, avisa alto: backup só na VPS **não** é cópia
  externa e não cumpre o F9-05. O destino externo (outro host/storage) e
  sua retenção são decisão de lançamento.
- Sem criptografia configurada, avisa: dump com dados pessoais não deve
  sair da VPS em claro. A chave privada (`age` identity) fica **fora** da
  VPS e fora do backup.
- Segredos (`.env`, `JWT_SECRET`, `ENCRYPTION_KEY`, `TRIAL_SIGNAL_SALT`)
  **não** vão no backup — guardar separados, em cofre. Sem eles o restore
  sobe mas segredos cifrados no banco ficam ilegíveis.
- Redis não entra: fila/cache efêmeros, fonte da verdade é o Postgres.
  Jobs agendados vivem no Inngest; após restore, reconciliar (abaixo).

Agendamento: cron (`organicat-backup.cron.example`) **ou** systemd timer
(`organicat-backup.{service,timer}.example`), um dos dois, diário ~03:17,
com log e alerta em falha (o alerta em si é item de lançamento). Definir
antes de lançar: RPO/RTO alvo, retenção externa e quem recebe o alerta.

## Restore — runbook

`deploy/restore.sh <dir-do-backup>` sem `--confirmar` só lista e verifica
`SHA256SUMS` (dry-run seguro). Restore de verdade exige
`RESTORE_ACK=entendo ... --confirmar` e faz `pg_restore --clean --if-exists`
+ extração da mídia no volume (descriptografando `.age`/`.gpg` se preciso).

Ensaio obrigatório (e repetido após mudanças relevantes):

1. Ambiente isolado, **sem saída** para redes sociais, Asaas, e-mail ou IA
   (chaves de sandbox/ausentes, registro fechado, automações pausadas).
2. Restaurar o backup mais recente; cronometrar (é o RTO real).
3. Validar: login, contagens de orgs/usuários/posts, mídia por amostragem,
   permissões, abertura de projetos, segredos decifráveis (sem exibi-los).
4. Registrar data, duração, diferenças e falhas; corrigir o roteiro.

Num incidente real, além disso: parar app/Caddy antes, confirmar que o alvo
e os segredos são os da época do backup, e depois do restore **reconciliar**
antes de reativar — pagamentos no Asaas, publicações nas redes, exclusões
posteriores ao backup — sem disparar tarefas atrasadas em massa. Reativar
gradualmente.

## Limites deste slice

- Nada foi executado em VPS/Docker de verdade: sem Docker neste ambiente, a
  validação foi sintática (YAML, `bash -n`) e dry-run dos scripts. O
  primeiro `docker compose config`/`up` real é parte do ensaio.
- Imagens `caddy:2-alpine`, `postgres:17-alpine`, `redis:7-alpine`,
  `alpine:3` por tag móvel: fixar por digest na versão de lançamento.
- Sem decisão de provedor de VPS, storage externo, monitoramento/alerta ou
  WAF — itens do [LANCAMENTO.md](LANCAMENTO.md).
