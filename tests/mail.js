const assert = require("node:assert/strict");
const data = {config:{origin:"https://old.test",token:"old"},pending:[{id:"old"}]};
let receive, retry, configure;
global.messenger = {
  storage:{local:{
    get:async () => structuredClone(data),
    set:async value => Object.assign(data, structuredClone(value)),
    clear:async () => Object.keys(data).forEach(k => delete data[k])
  }},
  messengerUtilities:{parseMailboxString:async () => [{email:"a@external.test"}]},
  messages:{
    onNewMailReceived:{addListener:f => receive=f},
    listAttachments:async id => id===1 ? [{name:"a.pdf",contentType:"application/pdf",size:123}] : [],
    continueList:async () => ({messages:[{...msg,id:2}]})
  },
  alarms:{create(){},onAlarm:{addListener:f => retry=f}},
  runtime:{onMessage:{addListener:f => configure=f}}
};
const msg = {id:1,author:"A <a@external.test>",recipients:["b@corp.test"],ccList:["c@corp.test"],subject:"private"};
const sent = [];
global.fetch = async (url, options) => {
  assert.equal(url,"https://10.10.10.10:8290/api/mail");
  assert.equal(options.headers.Authorization,undefined);
  assert.equal(options.redirect,"error");
  sent.push(JSON.parse(options.body));
  return {status:sent.length === 1 ? 503 : 204};
};
require("../thunderbird/background.js");
(async () => {
  await configure({config:{account:"x"}});
  assert.deepEqual(data.config,{account:"x"});
  assert.equal(data.legacyPending.length,1);
  await receive({accountId:"other"},{messages:[msg]});
  assert.equal(sent.length,0);
  await receive({accountId:"x"},{messages:[msg],id:"next"});
  assert.equal(data.pending.length,2);
  await retry();
  assert.deepEqual(sent[0],sent[1]);
  assert.deepEqual(sent[1],{id:sent[0].id,sender:"a@external.test",recipients:"b@corp.test, c@corp.test",
    files:[{name:"a.pdf",mime:"application/pdf",bytes:123}]});
  assert.deepEqual(sent[2].files,[]);
  assert.equal(data.pending.length,0);
  await configure({config:null});
  assert.deepEqual(data,{});
  console.log("Simulated Thunderbird checks passed");
})();
