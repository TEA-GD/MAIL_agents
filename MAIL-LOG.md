# Endy Log for Thunderbird 140+

## Install the server

Use the Linux Endy PostgreSQL installation in ingestion/README.md. For a new installation run `bash ingestion/install-endy.sh` first with a running PostgreSQL server. From this checkout run the following as the Endy service user. Keep the same ENDY_PREFIX and LOG_DATABASE_URL overrides if used.

```bash
bash ingestion/install-mail-log.sh
export ENDY_DOMAINS="company.example,branch.company.example"
export ENDY_KEYLESS=1
export ENDY_READ_KEY="$(openssl rand -hex 32)"
"${ENDY_PREFIX:-$HOME/.local}/bin/endy-mail-log"
```

Replace the example domains. Save the viewer password securely and supply it through a protected service environment on restart. The launcher creates public.endy_mail_log automatically. The service defaults to requiring ENDY_WRITE_KEY for older deployments. The fixed 1.2 client requires ENDY_KEYLESS=1 and sends no upload credentials.

## Publish only the upload endpoint

1. On 10.10.10.10 keep Waitress on 127.0.0.1:8290. Install nginx and use [endy-mail.conf](ingestion/mail_log/endy-mail.conf) in its http context. Bind nginx to the specified LAN IP only. Replace the documentation subnet with your managed workstation addresses. Restrict inbound TCP 8290 to those clients in the firewall too.
2. Install a server certificate with **IP subject alternative name 10.10.10.10** and its private key at the configured paths. Deploy the issuing CA to Thunderbird's trust store. Run `sudo nginx -t && sudo systemctl reload nginx`. There is no HTTP fallback. Any allowed client can submit forged events, so keep this endpoint private.
3. Open http://127.0.0.1:8290/log locally on the server as **endy** with ENDY_READ_KEY. The Web Forms link defaults to this local URL. For remote viewing publish /log separately through an access-controlled HTTPS proxy forwarding Authorization and set MailLogUrl in EndyFro.Portal/Web.config. The ingestion listener deliberately excludes /log.

## Connect Thunderbird

1. Install [Endy-Mail-Log.xpi](downloads/Endy-Mail-Log.xpi?raw=true) using the Add-ons and Themes gear menu or your approved deployment policy. Rebuild with `(cd thunderbird && zip ../Endy-Mail-Log.xpi manifest.json background.js)` into a fresh archive.
2. Reporting starts automatically for the Thunderbird profile's default account. No preferences or enable button are required. Verify that the default mailbox is authorized before installation, including on upgrades from previously disabled configurations. This follows the profile default even if it is a personal account. It does not identify the Windows login or follow the open folder. With no default, reporting pauses. All uploads go to **https://10.10.10.10:8290/api/mail** and redirects are refused. Drain old queues before upgrading. Version 1.0 reports and credentials are discarded on upgrade. Version 1.1 retries remain scoped to their original account.
3. Receive a test message from an outside address and another from an internal address with two files. Refresh Log. Check External senders and With attachments. An internal message without files should not appear. Check a second account produces no reports.

## Scope and handling

Only new mail surfaced by Thunderbird's default onNewMailReceived event for the default account is covered. No history import. Thunderbird can skip junk and special folders. Use one reporting profile per mailbox to avoid duplicate reports. The time shown is server ingestion time in UTC. Sender is the reported From address, not a verified identity. Missing or ambiguous addresses count as external. Internal matches are exact, case insensitive and require listing subdomains separately. Recipients are visible To and Cc headers. A hidden delivery address may be unavailable.

The server receives metadata for all new messages and discards internal messages without attachments. Files are those returned by Thunderbird listAttachments, with reported MIME type and byte size. No body, subject or file payload is uploaded. Protect the Thunderbird profile (pending metadata) and PostgreSQL backups. All viewers with the reader key see every logged account. Arrange retention and authorized monitoring before deployment. Records remain until removed by a database administrator.

Uploads retry every five minutes with the same event ID. Queued reports remain in local storage and retry only while their account is the default. Local storage exhaustion, unreadable mail or rejected reports can cause gaps. Limits include 512 KiB per request and 500 files per message. This is a client-side activity log, not a guaranteed delivery audit.

## Developer checks

Run `node tests/mail.js` with Node 22+ for simulated extension events. With Flask, psycopg[binary] and pgserver installed run `PYTHONPATH=. python tests/mail_log.py` for isolated PostgreSQL tests.
