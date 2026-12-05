// Tests for joining and leaving servers on the Discord side, with a fake client and a database kept in memory.
process.env.CLANKER_DB_PATH = ":memory:";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getStore } = require("../src/store");
const { handleJoin, handleLeave, forgetDueGuilds, startGuildTracking } = require("../src/guilds/lifecycle");

const DAY_MS = 24 * 60 * 60 * 1000;
const quiet = () => test.mock.method(console, "log", () => {});

function fakeGuild(id, { canWrite = true, available = true } = {}) {
  const sent = [];
  const systemChannel = {
    permissionsFor: () => ({ has: () => canWrite }),
    send: async (message) => sent.push(message.content),
  };
  return { id, name: `Server ${id}`, available, systemChannel, members: { me: {} }, sent };
}

test("joining says hello where it can, and coming back keeps the old settings", async () => {
  quiet();
  const store = getStore();
  store.setServerSetting("10", "LEGION", "Entropy", "admin");
  store.markGuildLeft("10", 1);

  const guild = fakeGuild("10");
  await handleJoin(guild);
  assert.equal(guild.sent.length, 1);
  assert.match(guild.sent[0], /\/settings/);
  assert.deepEqual(store.listLeftGuilds(), []);
  assert.equal(store.getServerSettings("10").LEGION, "Entropy");

  const quietGuild = fakeGuild("11", { canWrite: false });
  await handleJoin(quietGuild);
  assert.deepEqual(quietGuild.sent, []);
});

test("leaving is remembered, an outage isn't, and the data goes after 30 days", () => {
  quiet();
  const store = getStore();
  store.setServerSetting("20", "LEGION", "Gone", "admin");
  handleLeave(fakeGuild("20", { available: false }));
  assert.deepEqual(store.listLeftGuilds(), []);

  handleLeave(fakeGuild("20"));
  const [{ leftAt }] = store.listLeftGuilds();
  forgetDueGuilds(leftAt + 29 * DAY_MS);
  assert.equal(store.getServerSettings("20").LEGION, "Gone");
  forgetDueGuilds(leftAt + 30 * DAY_MS);
  assert.deepEqual(store.getServerSettings("20"), {});
  assert.deepEqual(store.listLeftGuilds(), []);
});

test("on startup, servers left or rejoined while the bot was off are caught up", () => {
  quiet();
  const store = getStore();
  store.setServerSetting("30", "LEGION", "Here", "admin");
  store.setServerSetting("31", "LEGION", "Gone while off", "admin");
  store.markGuildLeft("32", Date.now());
  const client = { guilds: { cache: new Map([["30", {}], ["32", {}]]) } };

  startGuildTracking(client);

  const left = store.listLeftGuilds().map((row) => row.guildId);
  assert.ok(left.includes("31"), "left while off");
  assert.ok(!left.includes("30"), "still here");
  assert.ok(!left.includes("32"), "added back while off");
  assert.equal(store.getServerSettings("31").LEGION, "Gone while off");
});
