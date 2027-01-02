#!/usr/bin/env bash
# Install as root. Never source the application env in the deployment shell.
set -Eeuo pipefail
umask 077
cd /opt/organicat-deploy
exec 9>/run/lock/organicat-release.lock
if [[ ${1:-} == backup ]]; then flock -w 1200 9; else flock -n 9 || exit 75; fi
state=/var/lib/organicat-release
vault=/srv/organicat-backups
repo=sordado123/postmill-app
mkdir -p "$state"
dc=(docker compose -p organicat -f docker-compose.yaml)
log(){ echo "$(date -u +%FT%TZ) $*"; }
fail(){ log "$*" >&2; exit 1; }
mounted(){ mountpoint -q "$vault" && [[ $(findmnt -no LABEL --target "$vault") == oc-backups ]]; }
free_mb(){ df -Pm "$1" | awk 'NR==2 {print $4}'; }
ready(){
  local id
  id=$("${dc[@]}" ps -q app) || return 1
  [[ -n "$id" && $(docker inspect -f '{{.Image}}' "$id") == "$1" ]] || return 1
  # Docker updates its health state asynchronously after HTTP becomes ready.
  [[ $(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id") == healthy ]] || return 1
  docker exec "$id" sh -ec 'for path in /api/health/live /api/health/ready /auth/login; do
    test "$(curl --max-time 5 -so /dev/null -w "%{http_code}" "http://127.0.0.1:5000$path")" = 200
  done' 2>/dev/null
}
wait_ready(){
  local streak=0 i
  for ((i=0; i<$2; i++)); do
    if ready "$1"; then
      streak=$((streak+1))
      if ((streak>=3));then return 0;fi
    else streak=0;fi
    sleep 3
  done
  return 1
}
backup(){
  mounted || fail 'backup disk missing'
  (( $(free_mb "$vault") > 2048 )) || fail 'backup disk low'
  local b
  b=$(mktemp -d "$vault/release-$(date -u +%Y%m%dT%H%M%S)-XXXXXX")
  docker exec organicat-postgres-1 sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$b/db.dump"
  docker exec -i organicat-postgres-1 pg_restore -l < "$b/db.dump" > /dev/null
  docker exec organicat-redis-1 sh -ec 'redis-cli --rdb /tmp/oc-release.rdb && redis-check-rdb /tmp/oc-release.rdb' >/dev/null
  docker cp organicat-redis-1:/tmp/oc-release.rdb "$b/redis.rdb"
  tar czf "$b/files.tgz" -C /opt organicat-deploy -C /var/lib/docker/volumes \
    organicat_organicat-uploads/_data organicat_organicat-config/_data organicat_caddy-data/_data organicat_caddy-config/_data
  tar tzf "$b/files.tgz" >/dev/null
  docker inspect -f '{{.Image}}' organicat-app-1 > "$b/image"
  (cd "$b"; sha256sum db.dump redis.rdb files.tgz image > SHA256SUMS; sha256sum -c SHA256SUMS)
  log "backup verified $b"
}
fingerprint(){
  docker run --rm --network none --read-only --cap-drop ALL --entrypoint sh "$1" -ec '
    cd /app/libraries/nestjs-libraries/src/database/prisma
    test -f schema.prisma && test -d migrations
    find migrations -name migration.sql | LC_ALL=C sort | xargs sha256sum
    sha256sum schema.prisma' | sha256sum
}
pin(){
  printf 'services:\n  app:\n    image: "%s"\n' "$1" > "$override.tmp" &&
  mv "$override.tmp" "$override" &&
  "${dc[@]}" -f "$override" up -d --no-deps --pull never --no-build app
}
recover(){
  local old
  old=$(cat "$pending")
  log "rollback $old"
  pin "$old" && wait_ready "$old" 42 || fail 'rollback failed, manual intervention needed'
  mv "$pending" "$work/recovered"
  log 'rollback healthy'
}
switch_app(){
  printf '%s\n' "$old" > "$pending.tmp"
  mv "$pending.tmp" "$pending"
  if pin "$new" && wait_ready "$new" "$1"; then
    mv "$pending" "$work/previous"
    log "healthy $new"
  else
    recover
    return 1
  fi
}
monitor(){
  local avail
  avail=$(awk '/MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
  log "root_mb=$(free_mb /) available_mb=$avail load=$(cut -d' ' -f1 /proc/loadavg)"
  mounted || fail 'backup disk unavailable'
  (( avail > 400 && $(free_mb /) > 4096 && $(free_mb "$vault") > 2048 )) || fail 'resources low'
  for c in app redis postgres; do
    [[ $(docker inspect -f '{{.State.Health.Status}}' "organicat-$c-1") == healthy ]] || fail "$c unhealthy"
  done
  [[ $(docker inspect -f '{{.State.Running}}' organicat-caddy-1) == true ]] || fail 'proxy stopped'
  ready "$(docker inspect -f '{{.Image}}' organicat-app-1)" || fail 'readiness failed'
}
work=$state
override=$PWD/docker-compose.override.yaml
pending=$state/pending
if [[ -s $pending ]];then recover; exit 1;fi
case ${1:-} in
  backup) backup; exit;;
  monitor) monitor; exit;;
  verify) wait_ready "$(docker inspect -f '{{.Image}}' organicat-app-1)" 45 && monitor; exit $?;;
  poll)
    [[ ! -e "$state/paused" ]] || exit 0
    sha=$(curl --max-time 15 -fsS "https://api.github.com/repos/$repo/actions/workflows/deploy.yml/runs?branch=main&per_page=1" |
      python3 -c 'import sys,json
r=json.load(sys.stdin)["workflow_runs"][0]
if r["conclusion"]=="success" and r["event"] in ("push","workflow_dispatch") and r["head_repository"]["full_name"]==sys.argv[1]:
 print(r["head_sha"])' "$repo")
    [[ -n "$sha" && "$sha" != "$(cat "$state/attempt" 2>/dev/null || true)" ]] || exit 0
    [[ $sha =~ ^[0-9a-f]{40}$ ]] || exit 1
    head=$(curl --max-time 15 -fsS "https://api.github.com/repos/$repo/commits/main" | python3 -c 'import sys,json;print(json.load(sys.stdin)["sha"])')
    [[ $sha == "$head" ]] || exit 0
    ref="ghcr.io/$repo:sha-$sha"
    monitor
    (( $(free_mb /) > 7168 )) || fail 'not enough room for pull'
    docker pull "$ref"
    ;;
  local)
    sha=${2:?revision}
    [[ $sha =~ ^[0-9a-f]{40}$ ]] || exit 2
    ref="organicat-ci:sha-$sha";;
  rollback)
    ref=$(cat "$state/previous")
    touch "$state/paused"
    sha=rollback;;
  drill)
    mounted || fail 'backup disk missing'
    source_dir=$(find "$vault" -mindepth 1 -maxdepth 1 -type d -name 'release-*' | sort | tail -n1)
    [[ -n "$source_dir" ]] || fail 'run backup first'
    (cd "$source_dir"; sha256sum -c SHA256SUMS)
    [[ -z $(docker ps -aq --filter label=com.docker.compose.project=ocdrill) ]] || fail 'a drill already exists'
    work=$(mktemp -d)
    override=$work/test.yaml
    pending=$work/pending
    dc=(docker compose -p ocdrill -f "$work/compose.yaml")
    trap '"${dc[@]}" down --volumes --timeout 5; rm -f "$work"/{compose.yaml,test.yaml,recovered,previous,pending}; rmdir "$work"' EXIT
    cat > "$work/compose.yaml" <<'YAML'
services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_HOST_AUTH_METHOD: trust
    mem_limit: 256m
    tmpfs: [/var/lib/postgresql/data:size=160m]
  redis:
    image: redis:7-alpine
    mem_limit: 96m
  app:
    image: organicat-test
    mem_limit: 1500m
    environment:
      DATABASE_URL: postgresql://postgres@postgres:5432/postgres
      REDIS_URL: redis://redis:6379
      FRONTEND_URL: http://localhost:5000
      NEXT_PUBLIC_BACKEND_URL: http://localhost:5000/api
      MAIN_URL: http://localhost:5000
      BACKEND_INTERNAL_URL: http://127.0.0.1:3000
      UPLOAD_DIRECTORY: /uploads
      NODE_OPTIONS: --max-old-space-size=1024
      JWT_SECRET: ${DRILL_SECRET:?}
      ENCRYPTION_KEY: ${DRILL_KEY:?}
      TRIAL_SIGNAL_SALT: ${DRILL_SECRET:?}
      IS_GENERAL: "true"
networks:
  default:
    internal: true
YAML
    export DRILL_SECRET=$(openssl rand -hex 32) DRILL_KEY=$(openssl rand -hex 32)
    "${dc[@]}" up --pull never -d postgres redis
    for i in {1..30}; do "${dc[@]}" exec -T postgres pg_isready -h 127.0.0.1 -U postgres && break; sleep 1; done
    "${dc[@]}" exec -T postgres pg_restore -e --no-owner --no-acl -U postgres -d postgres < "$source_dir/db.dump"
    if [[ -z ${2:-} ]];then
      old=$(docker inspect -f '{{.Image}}' organicat-app-1)
      pin "$old"
      wait_ready "$old" 35 || { "${dc[@]}" logs --tail 15 app; exit 1; }
      new=$(docker image inspect -f '{{.Id}}' redis:7-alpine)
      if switch_app 2; then fail 'accepted invalid candidate'; fi
      ready "$old" || fail 'rollback test failed'
    else
      [[ $2 =~ ^[0-9a-f]{40}$ ]] || exit 2
      new=$(docker image inspect -f '{{.Id}}' "organicat-ci:sha-$2")
      pin "$new"
      wait_ready "$new" 50 || { "${dc[@]}" logs --tail 20 app; exit 1; }
      log 'candidate healthy in isolation'
    fi
    exit 0;;
  *) fail 'expected poll, monitor, backup, local SHA, rollback or drill [SHA]';;
esac
old=$(docker inspect -f '{{.Image}}' organicat-app-1)
new=$(docker image inspect -f '{{.Id}}' "$ref")
if [[ $sha != rollback ]];then
  [[ $(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$new") == "$sha" ]] || fail 'revision mismatch'
fi
if [[ $old == "$new" ]];then echo "$sha" > "$state/attempt"; log 'already running'; exit 0;fi
monitor
a=$(fingerprint "$old")
b=$(fingerprint "$new")
[[ "$a" == "$b" ]] || fail 'schema or migrations changed, review required'
backup
docker image tag "$old" organicat:previous
docker image tag "$new" organicat:candidate
echo "$sha" > "$state/attempt"
switch_app 50
docker image tag "$new" organicat:current
monitor
