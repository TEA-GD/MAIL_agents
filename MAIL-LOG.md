# Endy Log for Thunderbird 140+

## Install the server

Use the Linux Endy PostgreSQL installation in ingestion/README.md. For a new installation run `bash ingestion/install-endy.sh` first with a running PostgreSQL server. From this checkout run the following as the Endy service user. Keep the same ENDY_PREFIX and LOG_DATABASE_URL overrides if used.

```bash
bash ingestion/install-mail-log.sh
export ENDY_DOMAINS="company.example,branch.company.example"
export ENDY_WRITE_KEY="$(openssl rand -hex 32)"
export ENDY_READ_KEY="$(openssl rand -hex 32)"
"${ENDY_PREFIX:-$HOME/.local}/bin/endy-mail-log"
```

Replace the example domains. Generate keys once and save both securely before closing the shell. For ongoing use supply these variables through a protected service environment and supervise the launcher. The launcher creates public.endy_mail_log automatically. Use a separate reader key and only give the upload key to authorized profiles.

Open http://127.0.0.1:8290/log on the server. Sign in as **endy** with ENDY_READ_KEY. The Web Forms **Log** link uses this local address by default. For other machines reverse proxy /log and /api/mail over trusted HTTPS to 127.0.0.1:8290, forward Authorization, restrict network access and set MailLogUrl in EndyFro.Portal/Web.config to the full HTTPS /log URL. The Web Forms demo and its LocalDB database are optional.

## Connect Thunderbird

1. In Add-ons and Themes use the gear menu, Install Add-on From File, then choose Endy-Mail-Log.xpi. To rebuild from the source root run `(cd thunderbird && zip ../Endy-Mail-Log.xpi manifest.json *.js *.html)`.
2. In the add-on preferences select the authorized receiving account. Enter the server origin such as https://endy.example.org or http://127.0.0.1:8290 on the same computer. Enter ENDY_WRITE_KEY and enable reporting. Approve access to the server. Use a dedicated hostname since host permissions cover all ports.
3. Receive a test message from an outside address and another from an internal address with two files. Refresh Log. Check External senders and With attachments. An internal message without files should not appear. Reopen preferences to check pending uploads or errors.

## Scope and handling

Only new mail surfaced by Thunderbird's default onNewMailReceived event for the selected account is covered. No history import. Thunderbird can skip junk and special folders. Use one reporting profile per mailbox to avoid duplicate reports. The time shown is server ingestion time in UTC. Sender is the reported From address, not a verified identity. Missing or ambiguous addresses count as external. Internal matches are exact, case insensitive and require listing subdomains separately. Recipients are visible To and Cc headers. A hidden delivery address may be unavailable.

The server receives metadata for all new messages and discards internal messages without attachments. Files are those returned by Thunderbird listAttachments, with reported MIME type and byte size. No body, subject or file payload is uploaded. Protect the Thunderbird profile (local key and pending metadata) and PostgreSQL backups. All viewers with the reader key see every logged account. Arrange retention and authorized monitoring before deployment. Records remain until removed by a database administrator.

Uploads retry every five minutes with the same event ID. Disabling clears pending data. Local storage exhaustion, unreadable mail or rejected reports can cause gaps. Limits include 512 KiB per request and 500 files per message. This is a client-side activity log, not a guaranteed delivery audit.

## Developer checks

Run `node tests/mail.js` with Node 22+ for simulated extension events. With Flask, psycopg[binary] and pgserver installed run `PYTHONPATH=. python tests/mail_log.py` for isolated PostgreSQL tests.
