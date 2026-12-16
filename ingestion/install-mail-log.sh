#!/usr/bin/env bash
set -euo pipefail
prefix=${ENDY_PREFIX:-"$HOME/.local"}
app="$prefix/lib/endy"
source_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
"$app/venv/bin/python" -m pip install 'Flask>=3.1,<4' 'gunicorn>=23,<27'
install -Dm644 "$source_dir/mail_log/app.py" "$app/mail_log/app.py"
cat > "$prefix/bin/endy-mail-log" <<'RUN'
#!/usr/bin/env bash
set -euo pipefail
app=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../lib/endy
if [[ -z ${LOG_DATABASE_URL:-} ]]; then
    export LOG_DATABASE_URL="$(cat "$app/local-database")"
fi
export ENDY_KEYLESS="${ENDY_KEYLESS:-1}"
exec "$app/venv/bin/python" -m gunicorn --chdir "$app/mail_log" \
    --bind 10.10.10.10:8290 --threads 4 --access-logfile - \
    --certfile "${ENDY_CERT:?Set ENDY_CERT}" --keyfile "${ENDY_TLS_KEY:?Set ENDY_TLS_KEY}" 'app:create_app()'
RUN
chmod 755 "$prefix/bin/endy-mail-log"
