#!/usr/bin/env bash
# Runs the migration + SQL tests against a THROWAWAY local Postgres (not Supabase).
# usage: PGHOST=/tmp/pgsock PGPORT=5544 PGUSER=postgres ./run.sh
set -euo pipefail
cd "$(dirname "$0")"
P="psql -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists bxh_test" -c "create database bxh_test"
$P -d bxh_test -f 00_local_auth_stub.sql
$P -d bxh_test -f ../migrations/20261129000000_init.sql
$P -d bxh_test -f 01_beta_and_rls.sql >/dev/null
$P -d bxh_test -f 02_admin_and_invites.sql | grep ALL_TESTS_PASSED
