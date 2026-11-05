#!/usr/bin/env bash
# Production deploy: pull latest code, rebuild, migrate the DB, restart the
# prod stack. One command does everything needed for a deploy.
# Usage: ./deploy.sh              (deploys whatever branch is currently checked
#                                  out on the VPS — no merge-to-main required)
#        ./deploy.sh some-branch  (checks out and deploys that branch instead)
#   Run from the repo root on the VPS.
#
# Do NOT run this as `sh deploy.sh` or `sh ./deploy.sh` — explicitly naming a
# shell that way ignores the #!/usr/bin/env bash line above and forces `sh`
# to interpret it. On Debian/Ubuntu, `sh` is dash, which doesn't support
# `set -o pipefail` below and will fail immediately with
# "Illegal option -o pipefail". This guard re-execs under bash automatically
# if that happens anyway, so the script self-heals even if invoked wrong.
if [ -z "${BASH_VERSION:-}" ]; then
  exec bash "$0" "$@"
fi
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
mkdir -p backups

# --env-file makes Compose read ${DOMAIN}/${MYSQL_*} substitutions from
# .env.production instead of auto-loading a plain .env (Compose's default,
# and easy to confuse with the filename the example template actually
# produces — see .env.production.example).
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"

# Deploys whatever branch is already checked out here by default — so merging
# a feature branch into main is no longer a precondition for deploying it.
# Pass a branch name as $1 to check out and deploy a specific one instead.
DEPLOY_BRANCH="${1:-$(git rev-parse --abbrev-ref HEAD)}"
if [ "$DEPLOY_BRANCH" = "HEAD" ]; then
  echo "ERROR: repo is in a detached-HEAD state — checkout a branch first, or pass one as \$1."
  exit 1
fi

echo "==> Deploying branch: $DEPLOY_BRANCH"
git fetch origin "$DEPLOY_BRANCH"
git checkout "$DEPLOY_BRANCH"
git pull origin "$DEPLOY_BRANCH"

echo "==> Checking .env.production"
required_vars=(DOMAIN ACME_EMAIL SERVER_IP MYSQL_DATABASE MYSQL_USER MYSQL_PASSWORD MYSQL_ROOT_PASSWORD)
missing=()
for var in "${required_vars[@]}"; do
  if ! grep -qE "^${var}=.+" .env.production 2>/dev/null; then
    missing+=("$var")
  fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "ERROR: .env.production is missing or has empty values for: ${missing[*]}"
  echo "Set these in .env.production before deploying (see .env.production.example)."
  exit 1
fi

# Load the actual values (MYSQL_ROOT_PASSWORD etc.) as real shell variables —
# used later for the direct `mysql`/`mysqldump` calls in the geography-seed
# step. Safer than repeatedly grep|cut-parsing the file, which breaks if a
# password contains "=".
set -a
source .env.production
set +a

# Full logical backup of every database in the MySQL instance (mysqldump --all-
# databases, same approach already proven below for the geography seed step),
# before each operation that changes the schema or bulk-inserts data. The mysql
# container's `mysqldata` volume is never deleted by this script either way —
# this is a second, independent line of defense: a point-in-time file you can
# restore from even if a migration or seed goes wrong mid-way.
# Restore with:
#   $COMPOSE exec -T db mysql -u root -p"$MYSQL_ROOT_PASSWORD" < backups/<file>.sql
# Keeps only the most recent BACKUP_RETENTION dumps so repeated deploys don't
# silently fill the disk.
BACKUP_RETENTION=10
backup_database() {
  local label="$1"
  local backup_file="backups/${label}_$(date +%Y%m%d_%H%M%S).sql"
  echo "    Backing up database to $backup_file"
  $COMPOSE exec -T db mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" --all-databases > "$backup_file"
  if [ ! -s "$backup_file" ]; then
    echo "ERROR: backup file is empty — aborting, nothing was changed in the database."
    rm -f "$backup_file"
    exit 1
  fi
  echo "    Backup saved ($(du -h "$backup_file" | cut -f1))"
  # Prune oldest backups beyond the retention count — ls -t sorts newest first.
  ls -t backups/*.sql 2>/dev/null | tail -n "+$((BACKUP_RETENTION + 1))" | xargs -r rm -f --
}

echo "==> Checking backend/.env.production"
backend_required_vars=(DATABASE_URL REDIS_URL JWT_SECRET PII_ENCRYPTION_KEY CORS_ORIGINS)
backend_missing=()
for var in "${backend_required_vars[@]}"; do
  if ! grep -qE "^${var}=.+" backend/.env.production 2>/dev/null; then
    backend_missing+=("$var")
  fi
done
if [ "${#backend_missing[@]}" -gt 0 ]; then
  echo "ERROR: backend/.env.production is missing or has empty values for: ${backend_missing[*]}"
  echo "Set these before deploying (see backend/.env.production.example)."
  echo "PII_ENCRYPTION_KEY: python3 -c \"from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())\""
  echo "JWT_SECRET:         openssl rand -hex 32"
  exit 1
fi

echo "==> Building images"
$COMPOSE build

echo "==> Starting database + redis first"
$COMPOSE up -d db redis

echo "==> Waiting for database to be healthy"
for i in $(seq 1 30); do
  status=$($COMPOSE ps db --format '{{.Health}}' 2>/dev/null || true)
  [ "$status" = "healthy" ] && break
  sleep 2
done
if [ "$status" != "healthy" ]; then
  echo "ERROR: database did not become healthy in time — check '$COMPOSE logs db'"
  exit 1
fi

echo "==> Starting backend + caddy"
$COMPOSE up -d

echo "==> Waiting for backend container to be running"
for i in $(seq 1 30); do
  running=$($COMPOSE ps backend --format '{{.State}}' 2>/dev/null || true)
  [ "$running" = "running" ] && break
  sleep 2
done

echo "==> Backing up database before migrations"
backup_database "pre_migration"

echo "==> Running database migrations"
# The DB is originally created by database/schema.sql (via docker-entrypoint-
# initdb.d on first boot), which is kept in sync with the latest migration —
# not just migration 001. So a database that has never been touched by
# Alembic already has the head-state schema; baseline it at head, not 001,
# or "upgrade head" will try to re-add columns schema.sql already created.
if $COMPOSE exec -T backend alembic current 2>/dev/null | grep -q '.'; then
  echo "    Alembic already initialized on this database."
else
  echo "    No Alembic revision stamped yet — baselining at head (schema.sql already created this state)."
  $COMPOSE exec -T backend alembic stamp head || echo "WARNING: could not stamp baseline revision — check '$COMPOSE logs backend'"
fi

if $COMPOSE exec -T backend alembic upgrade head; then
  echo "    Migrations applied successfully."
else
  echo "WARNING: 'alembic upgrade head' failed. The backend's built-in startup"
  echo "         fallback (app/main.py) will still attempt to self-heal missing"
  echo "         columns/tables on every restart, but check 'alembic history'"
  echo "         and '$COMPOSE logs backend' to fix the underlying migration."
fi

echo "==> Seeding Maharashtra districts/talukas/villages (if not already applied)"
# Idempotency check, not just INSERT IGNORE: the villages table has no unique
# constraint, so re-running the seed file unconditionally on every deploy would
# duplicate all ~43,700 village rows each time. Only run it the first time.
# This file only ever INSERTs into states/districts/talukas/villages — never
# farmers or users — see database/seed_maharashtra_full_lgd.sql's own header.
district_count=$($COMPOSE exec -T db mysql -N -u root -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE" \
  -e "SELECT COUNT(*) FROM districts WHERE state_id = (SELECT id FROM states WHERE code='MH');" 2>/dev/null || echo 0)
village_count=$($COMPOSE exec -T db mysql -N -u root -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE" \
  -e "SELECT COUNT(*) FROM villages;" 2>/dev/null || echo 0)

if [ "${district_count:-0}" -ge 36 ] && [ "${village_count:-0}" -ge 40000 ]; then
  echo "    Already seeded (districts=$district_count, villages=$village_count) — skipping."
else
  echo "    Backing up database before seeding (districts=$district_count, villages=$village_count)"
  backup_database "pre_geography_seed"

  echo "    Running database/seed_maharashtra_full_lgd.sql"
  $COMPOSE exec -T db mysql -u root -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE" \
    < database/seed_maharashtra_full_lgd.sql
  echo "    Seed applied."
fi

echo "==> Restarting backend (picks up any schema the migration step just applied)"
$COMPOSE restart backend

echo "==> Container status"
$COMPOSE ps

echo "==> Recent caddy logs"
$COMPOSE logs --tail 20 caddy

echo "==> Recent backend logs"
$COMPOSE logs --tail 20 backend

echo "==> Local HTTP check"
if curl -sf -o /dev/null http://localhost; then
  echo "OK: localhost:80 responded"
else
  echo "WARNING: localhost:80 did not respond — check the logs above"
fi

echo "==> Done — deployed branch: $DEPLOY_BRANCH"
echo "    Backups for this run are in ./backups/ (last $BACKUP_RETENTION kept)."
