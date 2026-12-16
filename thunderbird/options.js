const byId = id => document.getElementById(id);
const storage = messenger.storage.local;
async function show() {
  const {config, pending = [], error} = await storage.get(null);
  byId("state").textContent = config
    ? "Enabled · " + pending.length + " pending. " + (error || "")
    : "Disabled";
}
async function init() {
  const {config} = await storage.get("config");
  for (const account of await messenger.accounts.list()) {
    byId("account").add(new Option(account.name, account.id));
  }
  if (config) {
    byId("server").value = config.origin;
    byId("account").value = config.account;
    byId("token").value = config.token;
  }
  await show();
}
document.querySelector("form").onsubmit = async event => {
  event.preventDefault();
  try {
    const url = new URL(byId("server").value);
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "127.0.0.1"))
        || url.href !== url.origin + "/") throw Error("Enter an HTTPS origin or local http://127.0.0.1:8290");
    if (!await messenger.permissions.request({origins:[url.protocol + "//" + url.hostname + "/*"]}))
      throw Error("Server permission denied");
    const result = await messenger.runtime.sendMessage({config:{
      account:byId("account").value, origin:url.origin, token:byId("token").value
    }});
    if (result) throw Error(result);
    await show();
  } catch (e) { byId("state").textContent = e.message; }
};
byId("stop").onclick = async () => {
  await messenger.runtime.sendMessage({config:null});
  byId("token").value = "";
  await show();
};
init();
