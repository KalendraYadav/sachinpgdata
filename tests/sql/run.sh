#!/usr/bin/env bash
# Runs migrations + RLS tests on a throwaway local Postgres. Usage: bash tests/sql/run.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"; ROOT="$DIR/../.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DATA=/tmp/pgtest; PORT=54399
pkill -u postgres postgres 2>/dev/null || true; sleep 1
rm -rf $DATA; mkdir -p $DATA; chown postgres $DATA
su postgres -c "$PGBIN/initdb -D $DATA >/dev/null"
su postgres -c "$PGBIN/pg_ctl -D $DATA -o '-p $PORT -k /tmp' -l /tmp/pgtest.log -w start >/dev/null"
P="psql -h /tmp -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
su postgres -c "$P -d postgres -c 'create database t'" 
run(){ su postgres -c "$P -d t -f $1"; }
chmod -R a+rX "$ROOT" 2>/dev/null || true
run "$DIR/00_supabase_stubs.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do echo "migrate: $(basename $f)"; run "$f"; done
run "$DIR/10_rls_tests.sql"
su postgres -c "$PGBIN/pg_ctl -D $DATA -m fast stop >/dev/null"
echo "ALL SQL TESTS PASSED"
