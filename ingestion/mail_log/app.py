import os
import re
import secrets
from pathlib import Path

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from flask import Flask, request, abort, render_template

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 512 * 1024


def connect():
    return psycopg.connect(os.environ["LOG_DATABASE_URL"], row_factory=dict_row)


def setup():
    global domains, writer, reader
    domains = {d.strip().lower() for d in os.environ["ENDY_DOMAINS"].split(",")}
    writer = None if os.getenv("ENDY_KEYLESS") == "1" else os.environ["ENDY_WRITE_KEY"]
    reader = os.environ["ENDY_READ_KEY"]
    if not all(re.fullmatch(r"[a-z0-9.-]+", d) for d in domains):
        raise ValueError("Supply comma-separated ASCII domains")
    if writer == reader or not all(re.fullmatch(r"[!-~]{32,128}", k) for k in ([reader] if writer is None else [writer, reader])):
        raise ValueError("Use two distinct random keys of 32–128 printable ASCII characters")
    with connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS public.endy_mail_log (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            event_id uuid UNIQUE NOT NULL,
            logged_at timestamptz NOT NULL DEFAULT now(),
            sender text NOT NULL, recipients text NOT NULL,
            external boolean NOT NULL, files jsonb NOT NULL
        )""")


def valid(value, limit):
    return isinstance(value, str) and 0 < len(value) <= limit and all(
        ord(c) >= 32 and not 0xd800 <= ord(c) <= 0xdfff for c in value)


@app.post("/api/mail")
def ingest():
    if writer is not None and not secrets.compare_digest(request.headers.get("Authorization", "").encode(),
                                  ("Bearer " + writer).encode()):
        abort(401)
    data = request.get_json()
    if not isinstance(data, dict) or set(data) != {"id", "sender", "recipients", "files"}:
        abort(400)
    sender, files = data["sender"], data["files"]
    if not (valid(data["id"], 36) and re.fullmatch(r"[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}", data["id"])
            and valid(sender, 512) and valid(data["recipients"], 32768)
            and isinstance(files, list) and len(files) <= 500):
        abort(400)
    for f in files:
        if not (isinstance(f, dict) and set(f) == {"name", "mime", "bytes"}
                and valid(f["name"], 1024) and valid(f["mime"], 256)
                and type(f["bytes"]) is int and 0 <= f["bytes"] < 2**53):
            abort(400)
    external = not (re.fullmatch(r"[^@\s<>]+@[^@\s<>]+", sender)
                    and sender.rsplit("@", 1)[1].lower() in domains)
    if external or files:
        with connect() as db:
            db.execute("""INSERT INTO public.endy_mail_log
                (event_id, sender, recipients, external, files)
                VALUES (%s,%s,%s,%s,%s) ON CONFLICT (event_id) DO NOTHING""",
                       (data["id"], sender, data["recipients"], external, Jsonb(files)))
    return "", 204


@app.get("/log")
def log():
    auth = request.authorization
    if not (auth and auth.type == "basic" and auth.username == "endy"
            and secrets.compare_digest((auth.password or "").encode(), reader.encode())):
        return "Sign in to Endy", 401, {"WWW-Authenticate": 'Basic realm="Endy Log"'}
    view = request.args.get("view", "")
    clause = {"external": "AND external", "files": "AND files <> '[]'::jsonb"}.get(view, "")
    cursor = request.args.get("before", 2**63-1, type=int)
    with connect() as db:
        rows = db.execute(f"""SELECT id, logged_at AT TIME ZONE 'UTC' AS stamp,
            sender, recipients, external, files FROM public.endy_mail_log
            WHERE id < %s {clause} ORDER BY id DESC LIMIT 51""", (cursor,)).fetchall()
    return render_template("log.html", rows=rows[:50], more=len(rows)>50, view=view), {
        "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}


if __name__ == "__main__":
    from waitress import serve
    setup()
    serve(app, host="127.0.0.1", port=8290)
