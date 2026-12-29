#!/usr/bin/env bash
# Organicat — restore de backup (F9-05). PADRÃO SEGURO: sem --confirmar, só
# lista e verifica checksums (dry-run). Restaurar por cima de produção é
# destrutivo: ensaiar antes em ambiente isolado, sem saída para redes
# sociais/cobrança/e-mail/IA (ver DEPLOY.md, runbook de restore).
#
# Uso:
#   ./restore.sh /caminho/do/backup/20261228T030000Z              # verifica
#   RESTORE_ACK=entendo ./restore.sh <dir> --confirmar            # restaura
# Variáveis: COMPOSE_FILE, COMPOSE_PROJECT, MEDIA_VOLUME ou MEDIA_DIR,
#   BACKUP_AGE_IDENTITY (arquivo de chave privada age) quando .age,
#   POSTGRES_USER/POSTGRES_DB (padrão organicat).
set -euo pipefail

BACKUP_SRC="${1:?uso: restore.sh <diretorio-do-backup> [--confirmar]}"
CONFIRMAR=0
[ "${2:-}" = "--confirmar" ] && CONFIRMAR=1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$SCRIPT_DIR/docker-compose.organicat.example.yaml}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-organicat}"
MEDIA_VOLUME="${MEDIA_VOLUME:-${COMPOSE_PROJECT}_organicat-uploads}"

[ -d "$BACKUP_SRC" ] || { echo "ERRO: diretório não existe: $BACKUP_SRC" >&2; exit 2; }
echo "== conteúdo de $BACKUP_SRC"
ls -la "$BACKUP_SRC"
[ -f "$BACKUP_SRC/manifesto.txt" ] && { echo "== manifesto"; cat "$BACKUP_SRC/manifesto.txt"; }

echo "== verificando SHA-256"
(cd "$BACKUP_SRC" && sha256sum -c SHA256SUMS)

# Localiza artefatos (criptografados ou não).
find_artifact() { # base
  for ext in "" ".age" ".gpg"; do
    [ -f "$BACKUP_SRC/$1$ext" ] && { printf '%s' "$BACKUP_SRC/$1$ext"; return; }
  done
  printf ''
}
BANCO="$(find_artifact banco.dump)"
MIDIA="$(find_artifact midia.tar.gz)"
[ -n "$BANCO" ] || { echo "ERRO: banco.dump[.age|.gpg] não encontrado" >&2; exit 1; }
[ -n "$MIDIA" ] || { echo "ERRO: midia.tar.gz[.age|.gpg] não encontrado" >&2; exit 1; }

if [ "$CONFIRMAR" = 0 ]; then
  echo "dry-run OK: checksums válidos. Para restaurar de verdade:"
  echo "  RESTORE_ACK=entendo $0 $BACKUP_SRC --confirmar"
  echo "ANTES: parar a app (docker compose stop app caddy), confirmar que o"
  echo "alvo é o ambiente certo e que segredos (.env) são os da época do backup."
  exit 0
fi

[ "${RESTORE_ACK:-}" = "entendo" ] || {
  echo "ERRO: defina RESTORE_ACK=entendo para confirmar o restore destrutivo" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

decrypt() { # origem destino
  case "$1" in
    *.age) : "${BACKUP_AGE_IDENTITY:?defina BACKUP_AGE_IDENTITY (chave privada age)}"
           age -d -i "$BACKUP_AGE_IDENTITY" -o "$2" "$1" ;;
    *.gpg) gpg --batch --yes -o "$2" -d "$1" ;;
    *)     cp "$1" "$2" ;;
  esac
}
decrypt "$BANCO" "$WORK/banco.dump"
decrypt "$MIDIA" "$WORK/midia.tar.gz"

echo "== restaurando banco (pg_restore --clean --if-exists)"
docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" exec -T postgres \
  pg_restore -U "${POSTGRES_USER:-organicat}" -d "${POSTGRES_DB:-organicat}" \
  --clean --if-exists --no-owner < "$WORK/banco.dump"

echo "== restaurando mídia"
if [ -n "${MEDIA_DIR:-}" ]; then
  case "$MEDIA_DIR" in /|/etc|/usr|/var) echo "ERRO: MEDIA_DIR perigoso: $MEDIA_DIR" >&2; exit 1;; esac
  mkdir -p "$MEDIA_DIR"
  tar -xzf "$WORK/midia.tar.gz" -C "$MEDIA_DIR"
else
  docker run --rm -v "$MEDIA_VOLUME:/uploads" -v "$WORK:/backup:ro" \
    alpine:3 sh -c 'tar -xzf /backup/midia.tar.gz -C /uploads'
fi

cat <<'EOF'
Restore aplicado. NÃO religar tudo de uma vez:
1. Subir só a app com registro fechado e automações pausadas.
2. Conferir login, contagens, mídia por amostragem, permissões.
3. Reconciliar pagamentos (Asaas) e publicações com registros externos;
   reaplicar exclusões posteriores ao backup.
4. Só então reativar jobs/publicação/cobrança, gradualmente.
EOF
