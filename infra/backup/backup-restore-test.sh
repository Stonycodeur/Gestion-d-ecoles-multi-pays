#!/usr/bin/env bash
# Sauvegarde logique de la base puis restauration dans une base jetable pour PROUVER que la sauvegarde est utilisable.
# Usage : DATABASE_ADMIN_URL=postgres://... SCRATCH_URL=postgres://.../scratch ./backup-restore-test.sh
# Aucune donnée n'est écrite dans la base source. SCRATCH_URL doit pointer une base vide dédiée aux tests.
set -euo pipefail
: "${DATABASE_ADMIN_URL:?DATABASE_ADMIN_URL requis}" "${SCRATCH_URL:?SCRATCH_URL requis (base vide jetable)}"
out="backup-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-privileges --file "$out" "$DATABASE_ADMIN_URL"
echo "Sauvegarde : $out ($(du -h "$out" | cut -f1))"
pg_restore --no-owner --no-privileges --exit-on-error --dbname "$SCRATCH_URL" "$out"
src=$(psql -Atc "select count(*) from public.tenants" "$DATABASE_ADMIN_URL"); dst=$(psql -Atc "select count(*) from public.tenants" "$SCRATCH_URL")
[ "$src" = "$dst" ] && echo "OK : restauration vérifiée ($dst établissement(s) retrouvé(s))." || { echo "ÉCHEC : $src établissements en source, $dst après restauration" >&2; exit 1; }
