#!/usr/bin/env sh
# Regenerates supabase/deploy/setup.sql from supabase/migrations (run after adding a migration).
set -e
out=supabase/deploy/setup.sql
{
  echo "-- DK Healing AI Office: full database setup for a NEW Supabase project."
  echo "-- Paste into Supabase → SQL Editor → New query → Run. Generated from supabase/migrations by"
  echo "-- scripts/bundle-migrations.sh (do not edit by hand)."
  for f in supabase/migrations/*.sql; do echo; echo "-- ===== $(basename "$f") ====="; cat "$f"; done
} > "$out"
echo "Wrote $out"
