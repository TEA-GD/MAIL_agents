#!/usr/bin/env bash
set -euo pipefail
prefix=${ENDY_PREFIX:-"$HOME/.local"}
app="$prefix/lib/endy"
source_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
"$app/venv/bin/python" -m pip install 'Flask>=3.1,<4' 'waitress>=3.0.2,<4'
install -Dm644 "$source_dir/mail_log/app.py" "$app/mail_log/app.py"
install -Dm644 "$source_dir/mail_log/templates/log.html" "$app/mail_log/templates/log.html"
cat > "$prefix/bin/endy-mail-log" <<'RUN'
#!/usr/bin/env bash
set -euo pipefail
app=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../lib/endy
if [[ -z ${LOG_DATABASE_URL:-} ]]; then
    export LOG_DATABASE_URL="$(cat "$app/local-database")"
fi
exec "$app/venv/bin/python" "$app/mail_log/app.py"
RUN
chmod 755 "$prefix/bin/endy-mail-log"
