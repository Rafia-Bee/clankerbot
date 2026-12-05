// Tests for each server's verification settings, read from a database kept in memory.
process.env.CLANKER_DB_PATH = ":memory:";
process.env.GUILD_ID = "1";
process.env.GUILD_ROLE_ID = "11";
process.env.PLAYNC_SERVER_ID = "1101";
process.env.VERIFY_LEGION = "Aegis";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getStore } = require("../src/store");
const { getVerifyConfig, clearVerifyConfig, missingSettings, importSettingsFromEnv } = require("../src/verify/config");

test("each server reads its own roles, and a change in one only refreshes that one", () => {
  const store = getStore();
  store.setServerSetting("2", "GUILD_ROLE_ID", "21", "admin");
  store.setServerSetting("3", "GUILD_ROLE_ID", "31", "admin");
  assert.equal(getVerifyConfig("2").guildRoleId, "21");
  assert.equal(getVerifyConfig("3").guildRoleId, "31");

  store.setServerSetting("2", "GUILD_ROLE_ID", "22", "admin");
  store.setServerSetting("3", "GUILD_ROLE_ID", "32", "admin");
  clearVerifyConfig("2");
  assert.equal(getVerifyConfig("2").guildRoleId, "22");
  assert.equal(getVerifyConfig("3").guildRoleId, "31");
});

test("missing settings are counted per server", () => {
  const store = getStore();
  for (const key of ["GAME_SERVER", "LEGION", "GUILD_ROLE_ID", "TRUSTED_ROLE_ID", "GUEST_ROLE_ID"]) {
    store.setServerSetting("4", key, key === "GAME_SERVER" ? "2301" : "1", "admin");
  }
  assert.deepEqual(missingSettings("4"), []);
  assert.deepEqual(missingSettings("5"), ["Game server", "Legion", "Guild role", "Trusted role", "Guest role"]);
});

test("the old .env roles, game server and legion are copied into the main server only", () => {
  importSettingsFromEnv();
  const main = getStore().getServerSettings("1");
  assert.equal(main.GUILD_ROLE_ID, "11");
  assert.equal(main.GAME_SERVER, "1101");
  assert.equal(main.LEGION, "Aegis");
  assert.equal(getVerifyConfig("1").gameServer.name, "Siel");
  assert.deepEqual(getStore().getServerSettings("6"), {});
});
