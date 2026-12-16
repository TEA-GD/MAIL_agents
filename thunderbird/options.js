const byId = id => document.getElementById(id);
const storage = messenger.storage.local;
async function show() {
  const {config, pending = [], error, legacyPending} = await storage.get(null);
  byId("state").textContent = config
    ? "Enabled · " + pending.length + " pending. " + (error || "")
    : legacyPending?.length ? "Disabled. Old reports are held locally. Disable and clear to erase them." : "Disabled";
}
async function init() {
  const {config} = await storage.get("config");
  for (const account of await messenger.accounts.list()) {
    byId("account").add(new Option(account.name, account.id));
  }
  if (config) {
    byId("account").value = config.account;
  }
  await show();
}
document.querySelector("form").onsubmit = async event => {
  event.preventDefault();
  try {
    const result = await messenger.runtime.sendMessage({config:{account:byId("account").value}});
    if (result) throw Error(result);
    await show();
  } catch (e) { byId("state").textContent = e.message; }
};
byId("stop").onclick = async () => {
  await messenger.runtime.sendMessage({config:null});
  await show();
};
init();
