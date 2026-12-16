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
  const {config, pending = []} = await storage.get(null);
  if (!config) return;
  while (pending.length) {
    try {
      const response = await fetch(config.origin + "/api/mail", {
        method:"POST", redirect:"error", credentials:"omit", signal:AbortSignal.timeout(15000),
        headers:{"Content-Type":"application/json", Authorization:"Bearer " + config.token},
        body:JSON.stringify(pending[0])
      });
      if ([400,413].includes(response.status)) {
        await storage.set({error:"A report was rejected for format or size."});
      } else if (response.status !== 204) throw Error();
    } catch {
      console.warn("Endy upload paused. Check server and key.");
      return;
    }
    pending.shift();
    await storage.set({pending});
  }
}

async function receive(folder, page) {
  const {config} = await storage.get("config");
  if (!config || config.account !== folder.accountId) return;
  while (page) {
    for (const message of page.messages) {
      try {
        const item = await report(message);
        const {pending = []} = await storage.get("pending");
        pending.push(item);
        await storage.set({pending});
      } catch {
        await storage.set({error:"A message could not be read or queued."});
      }
    }
    page = page.id ? await messenger.messages.continueList(page.id) : null;
  }
  await flush();
}

// Serialize changes so a retry cannot overwrite a newly queued message.
let tail = Promise.resolve();
function schedule(task) {
  const result = tail.then(task);
  tail = result.catch(() => console.warn("Endy mail processing failed"));
  return result;
}
messenger.messages.onNewMailReceived.addListener((folder, page) => schedule(() => receive(folder, page)));
messenger.alarms.onAlarm.addListener(() => schedule(flush));
messenger.alarms.create("retry", {periodInMinutes:5});
messenger.runtime.onMessage.addListener(({config}) => schedule(async () => {
  if (!config) return storage.clear();
  const old = await storage.get(null);
  if (old.pending?.length && (old.config.origin !== config.origin || old.config.account !== config.account))
    return "Pending reports exist. Retry or disable before changing account or server.";
  await storage.set({config});
  await flush();
}));
