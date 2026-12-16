const storage = messenger.storage.local;
const clean = value => (value || "").replace(/[\x00-\x1f]/g, " ").trim();

async function report(message) {
  const authors = await messenger.messengerUtilities.parseMailboxString(message.author);
  const sender = authors.length === 1 && authors[0].email || "Unknown sender";
  const recipients = [...message.recipients, ...message.ccList].map(clean).join(", ");
  const attachments = await messenger.messages.listAttachments(message.id);
  return {
    id: crypto.randomUUID(), sender: clean(sender), recipients: recipients || "Undisclosed",
    files: attachments.map(file => ({
      name: clean(file.name) || "Unnamed", mime: clean(file.contentType) || "application/octet-stream",
      bytes: file.size
    }))
  };
}

async function flush() {
  const account = await messenger.accounts.getDefault(false);
  if (!account?.id) return;
  const key = "pending:" + account.id;
  const pending = (await storage.get(key))[key] || [];
  while (pending.length) {
    if ((await messenger.accounts.getDefault(false))?.id !== account.id) return;
    try {
      const response = await fetch("https://10.10.10.10:8290/api/mail", {
        method:"POST", redirect:"error", credentials:"omit", signal:AbortSignal.timeout(15000),
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(pending[0])
      });
      if ([400,413].includes(response.status)) {
        console.warn("Endy rejected a report for format or size.");
      } else if (response.status !== 204) throw Error();
    } catch {
      console.warn("Endy upload paused. Check server and certificate.");
      return;
    }
    pending.shift();
    await storage.set({[key]:pending});
  }
}

async function receive(folder, page) {
  const account = await messenger.accounts.getDefault(false);
  if (!account?.id || account.id !== folder.accountId) return;
  const key = "pending:" + account.id;
  while (page) {
    for (const message of page.messages) {
      try {
        const item = await report(message);
        const pending = (await storage.get(key))[key] || [];
        pending.push(item);
        await storage.set({[key]:pending});
      } catch {
        console.warn("Endy could not read or queue a message.");
      }
    }
    page = page.id ? await messenger.messages.continueList(page.id) : null;
  }
  await flush();
}

// Serialize changes so a retry cannot overwrite a newly queued message.
// Preserve fixed-server v1.1 retries under their original account only.
let tail = storage.get(null).then(async state => {
  const {config, pending} = state;
  if (config?.account && !config.origin && !config.token && pending?.length) {
    const key = "pending:" + config.account;
    if (!state[key]) await storage.set({[key]:pending});
  }
  await storage.remove(["config", "pending", "legacyPending", "error"]);
});
function schedule(task) {
  const result = tail.then(task);
  tail = result.catch(() => console.warn("Endy mail processing failed"));
  return result;
}
messenger.messages.onNewMailReceived.addListener((folder, page) => schedule(() => receive(folder, page)));
messenger.alarms.onAlarm.addListener(() => schedule(flush));
messenger.alarms.create("retry", {periodInMinutes:5});
