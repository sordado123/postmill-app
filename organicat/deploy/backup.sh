#!/usr/bin/env bash
# Organicat — backup diário (F9-05): PostgreSQL (pg_dump -Fc) + mídia
# (uploads) + manifesto + SHA-256, com retenção e criptografia opcional.
# EXEMPLO operacional: revisar e ensaiar restore antes de confiar (DEPLOY.md).
#
# Configuração por variáveis de ambiente:
#   BACKUP_DIR          destino local (obrigatório; fora do volume da app)
#   COMPOSE_FILE        compose do deploy (padrão: ao lado deste script)
#   COMPOSE_PROJECT     projeto compose (padrão: organicat)
#   MEDIA_VOLUME        volume Docker de uploads (padrão: organicat_organicat-uploads)
#   MEDIA_DIR           alternativa: diretório host com a mídia (dispensa volume)
#   RETENTION_DAYS      retenção local em dias (padrão: 14)
#   BACKUP_AGE_RECIPIENT  se definido, criptografa com age (chave pública)
#   BACKUP_GPG_RECIPIENT  se definido (e sem age), criptografa com gpg
#   BACKUP_RSYNC_DEST   destino externo rsync (ex.: user@host:/backups/organicat/)
#                       — sem ele o backup fica só na VPS e NÃO cumpre o F9-05.
# Uso: ./backup.sh [--dry-run]
set -euo pipefail

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$SCRIPT_DIR/docker-compose.organicat.example.yaml}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-organicat}"
MEDIA_VOLUME="${MEDIA_VOLUME:-${COMPOSE_PROJECT}_organicat-uploads}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
: "${BACKUP_DIR:?defina BACKUP_DIR (destino do backup, fora dos volumes da app)}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$BACKUP_DIR/$STAMP"
run() { if [ "$DRY_RUN" = 1 ]; then echo "[dry-run] $*"; else "$@"; fi; }

# Um backup por vez.
if [ "$DRY_RUN" = 0 ]; then
  mkdir -p "$BACKUP_DIR"
  exec 9>"$BACKUP_DIR/.backup.lock"
  flock -n 9 || { echo "backup já em execução — abortando" >&2; exit 1; }
  mkdir -p "$DEST"
fi

echo "backup $STAMP -> $DEST (dry-run=$DRY_RUN)"

# 1) Banco: dump consistente via container do Postgres (sem porta publicada).
if [ "$DRY_RUN" = 1 ]; then
  echo "[dry-run] docker compose -p $COMPOSE_PROJECT -f $COMPOSE_FILE exec -T postgres pg_dump -U organicat -d organicat -Fc > $DEST/banco.dump"
else
  docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" exec -T postgres \
    pg_dump -U "${POSTGRES_USER:-organicat}" -d "${POSTGRES_DB:-organicat}" -Fc \
    > "$DEST/banco.dump"
  [ -s "$DEST/banco.dump" ] || { echo "ERRO: banco.dump vazio" >&2; exit 1; }
fi

# 2) Mídia: tar do volume de uploads (ou de MEDIA_DIR, se definido).
if [ -n "${MEDIA_DIR:-}" ]; then
  run tar -czf "$DEST/midia.tar.gz" -C "$MEDIA_DIR" .
else
  run docker run --rm -v "$MEDIA_VOLUME:/uploads:ro" -v "$DEST:/backup" \
    alpine:3 tar -czf /backup/midia.tar.gz -C /uploads .
fi

# 3) Manifesto: o que é, de quando, de qual revisão (sem segredos).
if [ "$DRY_RUN" = 0 ]; then
  {
    echo "criado_em_utc=$STAMP"
    echo "projeto=$COMPOSE_PROJECT"
    echo "compose=$COMPOSE_FILE"
    echo "git_rev=$(git -C "$SCRIPT_DIR/../.." rev-parse HEAD 2>/dev/null || echo desconhecida)"
    echo "conteudo=banco.dump (pg_dump -Fc) + midia.tar.gz (uploads)"
    echo "nota=segredos (.env/JWT/ENCRYPTION_KEY/TRIAL_SIGNAL_SALT) NAO vao no backup; guardar separados"
  } > "$DEST/manifesto.txt"
fi

# 4) Criptografia opcional (age preferido; gpg alternativo). Sem nenhuma das
#    duas, AVISA: backup com dados pessoais sem criptografia fora da VPS não
#    deve sair da máquina.
encrypt() { # arquivo
  if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
    run age -r "$BACKUP_AGE_RECIPIENT" -o "$1.age" "$1" && run rm -f "$1"
  elif [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
    run gpg --batch --yes --trust-model always -r "$BACKUP_GPG_RECIPIENT" -o "$1.gpg" -e "$1" && run rm -f "$1"
  fi
}
if [ -n "${BACKUP_AGE_RECIPIENT:-}" ] || [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  encrypt "$DEST/banco.dump"
  encrypt "$DEST/midia.tar.gz"
else
  echo "AVISO: sem BACKUP_AGE_RECIPIENT/BACKUP_GPG_RECIPIENT — backup SEM criptografia" >&2
fi

# 5) Checksums (depois da criptografia, sobre o que será transferido).
if [ "$DRY_RUN" = 0 ]; then
  (cd "$DEST" && sha256sum ./* > SHA256SUMS)
  cat "$DEST/SHA256SUMS"
fi

# 6) Cópia externa (o "externo" do F9-05). Sem destino, falha alto em vez de
#    fingir que backup local na mesma VPS protege contra perda da VPS.
if [ -n "${BACKUP_RSYNC_DEST:-}" ]; then
  run rsync -a --partial "$DEST/" "$BACKUP_RSYNC_DEST/$STAMP/"
else
  echo "AVISO: BACKUP_RSYNC_DEST não definido — backup só local, NÃO é cópia externa" >&2
fi

# 7) Retenção local (a retenção do destino externo é política separada).
if [ "$DRY_RUN" = 1 ]; then
  echo "[dry-run] find $BACKUP_DIR -maxdepth 1 -type d -mtime +$RETENTION_DAYS (removeria)"
else
  find "$BACKUP_DIR" -maxdepth 1 -type d -name '20*' -mtime "+$RETENTION_DAYS" -print -exec rm -rf {} +
fi

echo "backup $STAMP concluído"
