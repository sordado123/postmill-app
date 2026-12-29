#!/usr/bin/env bash
# Organicat — validação fail-closed do .env de produção (F9-04).
# Uso: ./validar-env.sh [arquivo.env] [--sandbox]
#   --sandbox  aceita ASAAS_ENV=sandbox e domínio de exemplo (ensaio local).
# Sai != 0 se qualquer item obrigatório falhar. Nunca imprime valores de
# segredos — só nomes de variáveis e o motivo.
set -u

ENV_FILE="${1:-.env}"
MODE="producao"
[ "${2:-}" = "--sandbox" ] && MODE="sandbox"
[ "${1:-}" = "--sandbox" ] && { ENV_FILE=".env"; MODE="sandbox"; }

if [ ! -f "$ENV_FILE" ]; then
  echo "ERRO: arquivo não encontrado: $ENV_FILE" >&2
  exit 2
fi

# Permissão: .env com segredo legível por outros é erro em produção.
PERMS="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || stat -f '%Lp' "$ENV_FILE" 2>/dev/null || echo '?')"
case "$PERMS" in
  600|400) ;;
  *) echo "AVISO: permissão $PERMS em $ENV_FILE — esperado 600 (chmod 600 $ENV_FILE)" >&2
     [ "$MODE" = "producao" ] && FAIL_PERMS=1 || FAIL_PERMS=0 ;;
esac
FAIL_PERMS="${FAIL_PERMS:-0}"

# Parser seguro: lê KEY=VALUE sem `source` (nada do arquivo é executado).
get() {
  local key="$1" line
  line="$(grep -E "^${key}=" "$ENV_FILE" | tail -n 1 || true)"
  [ -z "$line" ] && { printf ''; return; }
  local val="${line#*=}"
  val="${val%$'\r'}"
  val="${val%\"}"; val="${val#\"}"; val="${val%\'}"; val="${val#\'}"
  printf '%s' "$val"
}

FAIL=0
err()  { echo "ERRO: $*" >&2; FAIL=1; }
warn() { echo "AVISO: $*" >&2; }

require() { # nome
  local v; v="$(get "$1")"
  if [[ "$v" =~ ^[[:space:]]*$ ]]; then
    err "$1 ausente ou vazio"
    return 1
  fi
  printf '%s' "$v"
}

require_min() { # nome minimo
  local v; v="$(require "$1")" || FAIL=1
  if [ -n "$v" ] && [ "${#v}" -lt "$2" ]; then
    err "$1 curto demais (${#v} < $2 caracteres) — gerar com: openssl rand -hex 32"
  fi
  case "$v" in
    *troque*|*change-me*|*changeme*|*exemplo*|*placeholder*|*postmill-local*)
      err "$1 parece valor de exemplo/placeholder" ;;
  esac
}

# --- Domínio e URLs públicas ---
DOMAIN="$(require ORGANICAT_DOMAIN)" || FAIL=1
case "$DOMAIN" in
  *://*|*/*|*" "*) err "ORGANICAT_DOMAIN deve ser só o host, sem esquema/caminho: '$DOMAIN'" ;;
  *exemplo*|*example*|localhost|127.0.0.1)
    [ "$MODE" = "producao" ] && err "ORGANICAT_DOMAIN é de exemplo/local em modo produção" \
                             || warn "ORGANICAT_DOMAIN de exemplo (ok em --sandbox)" ;;
esac
for k in FRONTEND_URL MAIN_URL NEXT_PUBLIC_BACKEND_URL; do
  v="$(get "$k")"
  case "$v" in
    "") ;; # o Compose de exemplo deriva do domínio
    https://*) ;;
    *) err "$k deve começar com https:// em produção (valor atual não é https)" ;;
  esac
  case "$v" in *localhost*|*127.0.0.1*) err "$k aponta para localhost" ;; esac
done

# --- Segredos centrais ---
require_min JWT_SECRET 32
require_min ENCRYPTION_KEY 32
# Código exige >= 16 e desativa o trial sem ele; produção pede >= 32.
require_min TRIAL_SIGNAL_SALT 32
require_min POSTGRES_PASSWORD 24
PGPASS="$(get POSTGRES_PASSWORD)"
case "$PGPASS" in
  *[!A-Za-z0-9_-]*) err "POSTGRES_PASSWORD com caracteres que quebram a DATABASE_URL montada pelo Compose — usar hex/alfanumérico" ;;
esac
# Segredos iguais entre si anulam a separação de chaves.
[ -n "$(get JWT_SECRET)" ] && [ "$(get JWT_SECRET)" = "$(get ENCRYPTION_KEY)" ] \
  && err "JWT_SECRET e ENCRYPTION_KEY são iguais — gerar valores distintos"
[ -n "$(get JWT_SECRET)" ] && [ "$(get JWT_SECRET)" = "$(get TRIAL_SIGNAL_SALT)" ] \
  && err "JWT_SECRET e TRIAL_SIGNAL_SALT são iguais — gerar valores distintos"

# --- Marca / jurídico ---
[ "$(get NEXT_PUBLIC_ORGANICAT_BR)" = "true" ] \
  || err "NEXT_PUBLIC_ORGANICAT_BR deve ser 'true' (senão sobe como Postmill, sem planos BRL)"
for k in ORGANICAT_TERMS_URL ORGANICAT_PRIVACY_URL; do
  v="$(require "$k")" || FAIL=1
  case "$v" in https://*) ;; *) [ -n "$v" ] && err "$k deve ser URL https pública" ;; esac
  case "$v" in *exemplo*|*example*)
    [ "$MODE" = "producao" ] && err "$k ainda é URL de exemplo" || warn "$k de exemplo (ok em --sandbox)" ;;
  esac
done
SUPPORT="$(require ORGANICAT_SUPPORT_EMAIL)" || FAIL=1
case "$SUPPORT" in *@*.*) ;; *) [ -n "$SUPPORT" ] && err "ORGANICAT_SUPPORT_EMAIL não parece um e-mail" ;; esac

# --- Asaas ---
ASAAS_ENV="$(get ASAAS_ENV)"
case "$ASAAS_ENV" in
  production)
    [ "$MODE" = "sandbox" ] && err "ASAAS_ENV de produção em ensaio --sandbox — risco de cobrança real" ;;
  sandbox)
    [ "$MODE" = "producao" ] && err "ASAAS_ENV=sandbox em modo produção — homologar e trocar só no lançamento (ver LANCAMENTO.md)" ;;
  *) err "ASAAS_ENV deve ser sandbox ou production" ;;
esac
require ASAAS_API_KEY >/dev/null
require ASAAS_WEBHOOK_TOKEN >/dev/null

# --- E-mail + jobs (sem os dois, cadastro não confirma e-mail) ---
require EMAIL_PROVIDER >/dev/null
require EMAIL_FROM_ADDRESS >/dev/null
require EMAIL_FROM_NAME >/dev/null
[ "$(get USE_INNGEST)" = "true" ] \
  || err "USE_INNGEST deve ser 'true' (e-mail e jobs dependem dele)"
require INNGEST_EVENT_KEY >/dev/null
require INNGEST_SIGNING_KEY >/dev/null
case "$(get INNGEST_DEV)" in
  1|true) err "Desative INNGEST_DEV em produção" ;;
esac

# --- Armadilhas conhecidas ---
[ "$(get DISABLE_REGISTRATION)" = "true" ] \
  && warn "DISABLE_REGISTRATION=true — cadastro fechado (esperado até liberar o lançamento)"
case "$(get DATABASE_URL)" in
  *localhost*|*127.0.0.1*) warn "DATABASE_URL local no .env — o Compose de exemplo sobrescreve para o Postgres interno; confirmar que é intencional" ;;
esac
[ -n "$(get STRIPE_SECRET_KEY)" ] \
  && warn "STRIPE_SECRET_KEY presente — billing Organicat é Asaas; confirmar que Stripe não deve estar ativo"

if [ "$FAIL" -ne 0 ] || [ "$FAIL_PERMS" -ne 0 ]; then
  echo "validar-env: FALHOU ($ENV_FILE, modo $MODE) — não subir." >&2
  exit 1
fi
echo "validar-env: OK ($ENV_FILE, modo $MODE)"
