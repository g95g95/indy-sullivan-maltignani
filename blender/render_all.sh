#!/bin/bash
# Rigenera tutta la grafica in meno di un minuto. Serve: pip install bpy pillow scipy fonttools  (Blender 5.3 come modulo python)
# uso: blender/render_all.sh [python] [cartella di lavoro, dove finiscono anche le anteprime]
set -e; PY=${1:-python3}; W=${2:-/tmp/indy}; D=$(cd "$(dirname "$0")" && pwd); mkdir -p "$W"
$PY "$D/modelli.py" "$W"; $PY "$D/arte.py" "$W" "$W"; $PY "$D/font.py"
