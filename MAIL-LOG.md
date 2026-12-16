# Mail logs in the Endy portal

The existing Linux Endy Log Browser handles sign-in. The upload service needs no dashboard password or nginx.

## Install on 10.10.10.10

Run as the original Endy service user from MAIL_agents. Reuse ENDY_PREFIX and LOG_DATABASE_URL if your installation overrides the defaults.

```bash
bash ingestion/install-mail-log.sh
mkdir -p ~/.config/endy
nano ~/.config/endy/mail-log.env
```

Replace these examples with your actual settings.

```ini
ENDY_DOMAINS=company.example
ENDY_CLIENT_NETWORKS=any
```

Domains classify From addresses. Set ENDY_CLIENT_NETWORKS=any to accept any source that can reach the listener. No workstation registration is required. Keep TCP 8290 accessible only inside your corporate network. Any reachable client can submit fabricated records without a plugin. For application filtering, replace any with a comma-separated list of CIDRs such as 10.10.10.0/24.

On an existing 1.3 installation run `bash ingestion/install-mail-log.sh --receiver-only` instead of a full install to preserve the customized listener. Edit mail-log.env and restart endy-mail-log. The plugin still requires 10.10.10.10:8290 to route to that listener.

Version 1.3 uses plain HTTP without TLS. Anyone on the traffic path can read or modify addresses and attachment metadata. Upgrade both the receiver and the extension together. Earlier HTTPS clients cannot connect. Clear the old certificate settings from the service environment. Drain pending uploads before switching if they must remain encrypted.

```bash
chmod 600 ~/.config/endy/mail-log.env
sudo tee /etc/systemd/system/endy-mail-log.service >/dev/null <<EOF
[Unit]
Description=Endy mail receiver
After=network-online.target postgresql.service
Wants=network-online.target
[Service]
User=$(whoami)
EnvironmentFile=$HOME/.config/endy/mail-log.env
ExecStart=${ENDY_PREFIX:-$HOME/.local}/bin/endy-mail-log
Restart=on-failure
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable endy-mail-log
sudo systemctl restart endy-mail-log
sudo journalctl -u endy-mail-log -n 20
```

## Enable Mail logs in the existing portal

The receiver creates public.endy_mail_log at startup. In the database used by BROWSER_DATABASE_URL run as table owner, replacing endy_reader with the portal database role. All authenticated portal users sharing this role can then see mail metadata.

```sql
GRANT USAGE ON SCHEMA public TO endy_reader;
GRANT SELECT ON public.endy_mail_log TO endy_reader;
```

Apply only the portal changes. The patch targets TEA-GD/Endy_Fro add-archive-browser commit 30fceb4 and the same browser on add-windows-analyser. Adjust paths as needed.

```bash
cd ~/Endy_Fro
git apply --check ~/MAIL_agents/downloads/Endy-portal.patch &&
git apply ~/MAIL_agents/downloads/Endy-portal.patch
```

Restart the existing browser process with its current service manager and credentials. If the check fails, compare your installed browser with the browser directory in MAIL_agents before merging. The unpatched browser can already show raw endy_mail_log rows after the grant.

Open **Endy Log Browser → Tables → public → Mail logs**. Use Show to filter by external sender or attachment, then Search. The relative URL is `/?schema=public&table=endy_mail_log`. CSV preserves files as JSON. For the optional Windows demo set MailLogUrl to the full portal URL in Web.config.

## Connect Thunderbird

1. Install [Endy-Mail-Log.xpi](downloads/Endy-Mail-Log.xpi?raw=true) using the Add-ons and Themes gear menu or your approved deployment policy. Rebuild with `(cd thunderbird && zip ../Endy-Mail-Log.xpi manifest.json background.js)` into a fresh archive.
2. Reporting starts automatically for the Thunderbird profile's default account. No preferences or enable button are required. Verify that the default mailbox is authorized before installation, including on upgrades from previously disabled configurations. This follows the profile default even if it is a personal account. It does not identify the Windows login or follow the open folder. With no default, reporting pauses. All uploads go to **http://10.10.10.10:8290/api/mail** and redirects are refused. Drain old queues before upgrading. Version 1.0 reports and credentials are discarded on upgrade. Version 1.1 retries remain scoped to their original account.
3. Receive a test message from an outside address and another from an internal address with two files. Refresh Mail logs. Check External senders and With attachments. An internal message without files should not appear. Check a second account produces no reports.

## Scope and handling

Only new mail surfaced by Thunderbird's default onNewMailReceived event for the default account is covered. No history import. Thunderbird can skip junk and special folders. Use one reporting profile per mailbox to avoid duplicate reports. The time shown is server ingestion time in UTC. Sender is the reported From address, not a verified identity. Missing or ambiguous addresses count as external. Internal matches are exact, case insensitive and require listing subdomains separately. Recipients are visible To and Cc headers. A hidden delivery address may be unavailable.

The server receives metadata for all new messages and discards internal messages without attachments. Files are those returned by Thunderbird listAttachments, with reported MIME type and byte size. No body, subject or file payload is uploaded. Protect the Thunderbird profile (pending metadata) and PostgreSQL backups. All viewers with the reader key see every logged account. Arrange retention and authorized monitoring before deployment. Records remain until removed by a database administrator.

Uploads retry every five minutes with the same event ID. Queued reports remain in local storage and retry only while their account is the default. Local storage exhaustion, unreadable mail or rejected reports can cause gaps. Limits include 512 KiB per request and 500 files per message. This is a client-side activity log, not a guaranteed delivery audit.

## Developer checks

Run `node tests/mail.js` with Node 22+ for simulated extension events. With Flask, psycopg[binary] and pgserver installed run `PYTHONPATH=.:browser python tests/mail_log.py` for isolated PostgreSQL tests.

### Troubleshoot a missing report in 1.3.1

Open Thunderbird's Error Console (Ctrl+Shift+J on Windows), enable information and warnings, and filter for [Endy]. Restart the add-on by disabling and enabling it. Confirm the listening line, then receive a fresh external message in the default Inbox. The console shows event delivery, account skips, metadata failures and HTTP status without printing addresses or filenames. A 204 indicates acceptance. Internal mail without files is discarded by design. Use an external test message with a small attachment to check storage. A different account or special folder can prevent reporting. Previously received messages are not scanned.
