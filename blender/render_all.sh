#!/bin/bash
# Rigenera tutte le immagini del gioco. Serve: pip install bpy pillow scipy  (Blender 5.3 come modulo python)
# uso: blender/render_all.sh [python] [cartella di lavoro]
set -e; PY=${1:-python3}; W=${2:-/tmp/indy}; D=$(cd "$(dirname "$0")" && pwd); mkdir -p "$W"
for l in corto giardino; do $PY "$D/ground_map.py" $l 1 "$W/$l"; done
for c in "corto giorno" "giardino giorno" "corto tramonto" "giardino notte"; do set -- $c; $PY "$D/scene.py" $1 $2 1 "$W/$1" "$W/$1_$2" 1600 48 0 bg,mask,shade; echo "FATTO $c"; done
$PY "$D/sprites.py" "$W/cars.png" 24; echo "FATTO sprite"
$PY "$D/pack.py" "$W" "$D/../game/assets"
