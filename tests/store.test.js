// Tests for the saved characters in the database.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Database = require("better-sqlite3");
const { openStore } = require("../src/store");

const kfc = (extra = {}) => ({
  guildId: "1",
  discordId: "100",
  charName: "KFC",
  characterId: "abc=",
  legion: "Entropy",
  confirmed: true,
  ...extra,
});

let store;
test.beforeEach(() => {
  store = openStore(":memory:");
});

test("saves and reads back a verification", () => {
  assert.equal(store.saveVerification(kfc()), true);
  const saved = store.getVerification("1", "100");
  assert.equal(saved.discord_id, "100");
  assert.equal(saved.char_name, "KFC");
  assert.equal(saved.character_id, "abc=");
  assert.equal(saved.legion, "Entropy");
  assert.equal(saved.confirmed, 1);
  assert.ok(saved.verified_at > 0);
  assert.equal(store.getVerification("1", "999"), undefined);
});

test("finds who owns a character by ID, or by name when there's no ID", () => {
  store.saveVerification(kfc());
  store.saveVerification(kfc({ discordId: "200", charName: "Shugo", characterId: null }));
  assert.equal(store.findClaimOwner("1", { characterId: "abc=", name: "Renamed" }), "100");
  assert.equal(store.findClaimOwner("1", { characterId: null, name: "kfc" }), "100");
  assert.equal(store.findClaimOwner("1", { characterId: null, name: "SHUGO" }), "200");
  assert.equal(store.findClaimOwner("1", { characterId: "zzz=", name: "Nobody" }), null);
});

test("names that weren't found on the server don't block anyone", () => {
  store.saveVerification(kfc({ confirmed: false, characterId: null }));
  assert.equal(store.findClaimOwner("1", { characterId: null, name: "KFC" }), null);
  assert.equal(store.saveVerification(kfc({ discordId: "200" })), true);
});

test("a confirmed character can't be saved for a second member", () => {
  store.saveVerification(kfc());
  assert.equal(store.saveVerification(kfc({ discordId: "200" })), false);
  assert.equal(store.saveVerification(kfc({ discordId: "200", characterId: null })), false);
  assert.equal(store.getVerification("1", "200"), undefined);
});

test("verifying again replaces the member's old character and frees it", () => {
  store.saveVerification(kfc());
  const first = store.getVerification("1", "100").verified_at;
  assert.equal(store.saveVerification(kfc({ charName: "Other", characterId: "zzz=", legion: null })), true);
  const saved = store.getVerification("1", "100");
  assert.equal(saved.char_name, "Other");
  assert.equal(saved.legion, null);
  assert.ok(saved.verified_at >= first);
  assert.equal(store.findClaimOwner("1", { characterId: "abc=", name: "KFC" }), null);
});

test("the same member can verify the same character again", () => {
  store.saveVerification(kfc());
  assert.equal(store.saveVerification(kfc({ legion: "Other" })), true);
  assert.equal(store.getVerification("1", "100").legion, "Other");
});

test("removes a verification", () => {
  store.saveVerification(kfc());
  assert.equal(store.removeVerification("1", "100"), true);
  assert.equal(store.removeVerification("1", "100"), false);
  assert.equal(store.getVerification("1", "100"), undefined);
});

test("lists confirmed verifications only", () => {
  store.saveVerification(kfc());
  store.saveVerification(kfc({ discordId: "200", charName: "Typo", characterId: null, confirmed: false }));
  assert.deepEqual(
    store.listConfirmedVerifications("1").map((row) => row.discord_id),
    ["100"]
  );
});

test("updates the saved name and legion after a recheck", () => {
  store.saveVerification(kfc());
  assert.equal(store.updateCharacter("1", "100", { name: "Kfc", legion: "Aegis" }), true);
  const saved = store.getVerification("1", "100");
  assert.equal(saved.char_name, "Kfc");
  assert.equal(saved.legion, "Aegis");
  assert.equal(store.findClaimOwner("1", { characterId: null, name: "kfc" }), "100");
});

test("a recheck rename to a name someone else has is refused", () => {
  store.saveVerification(kfc());
  store.saveVerification(kfc({ discordId: "200", charName: "Other", characterId: "zzz=" }));
  assert.equal(store.updateCharacter("1", "200", { name: "kfc", legion: null }), false);
  assert.equal(store.getVerification("1", "200").char_name, "Other");
});

test("remembers roles a mod picked by hand until the member verifies again", () => {
  store.saveVerification(kfc({ manualRoles: "guild" }));
  assert.equal(store.getVerification("1", "100").manual_roles, "guild");
  store.updateCharacter("1", "100", { name: "KFC", legion: "Aegis" });
  assert.equal(store.getVerification("1", "100").manual_roles, "guild");
  store.saveVerification(kfc());
  assert.equal(store.getVerification("1", "100").manual_roles, null);
});

test("an older database gets the column for mod-picked roles", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "clanker-")), "old.db");
  const old = new Database(file);
  old.exec(`CREATE TABLE verifications (
    discord_id TEXT PRIMARY KEY, char_name TEXT NOT NULL, char_name_lower TEXT NOT NULL, character_id TEXT,
    legion TEXT, confirmed INTEGER NOT NULL, verified_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
  old.prepare("INSERT INTO verifications VALUES ('100', 'KFC', 'kfc', 'abc=', 'Entropy', 1, 1, 1)").run();
  old.close();

  const upgraded = openStore(file, { mainGuildId: "1" });
  assert.equal(upgraded.getVerification("1", "100").manual_roles, null);
  upgraded.saveVerification(kfc({ manualRoles: "guest" }));
  assert.equal(upgraded.getVerification("1", "100").manual_roles, "guest");
  upgraded.close();
});

test("each server has its own verifications", () => {
  assert.equal(store.saveVerification(kfc()), true);
  assert.equal(store.saveVerification(kfc({ guildId: "2" })), true);
  assert.equal(store.saveVerification(kfc({ guildId: "2", discordId: "200" })), false);
  assert.equal(store.getVerification("2", "100").char_name, "KFC");
  assert.equal(store.findClaimOwner("2", { characterId: "abc=", name: "KFC" }), "100");
  assert.equal(store.findClaimOwner("3", { characterId: "abc=", name: "KFC" }), null);

  store.updateCharacter("2", "100", { name: "Renamed", legion: null });
  assert.equal(store.getVerification("1", "100").char_name, "KFC");
  assert.equal(store.removeVerification("2", "100"), true);
  assert.equal(store.getVerification("1", "100").char_name, "KFC");
  assert.deepEqual(store.listConfirmedVerifications("2"), []);
  assert.equal(store.listConfirmedVerifications("1").length, 1);
});

function oldDatabase() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "clanker-")), "old.db");
  const old = new Database(file);
  old.exec(`
    CREATE TABLE verifications (
      discord_id TEXT PRIMARY KEY, char_name TEXT NOT NULL, char_name_lower TEXT NOT NULL, character_id TEXT,
      legion TEXT, manual_roles TEXT, confirmed INTEGER NOT NULL, verified_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE UNIQUE INDEX verifications_confirmed_name ON verifications (char_name_lower) WHERE confirmed = 1;
    CREATE UNIQUE INDEX verifications_character_id ON verifications (character_id) WHERE character_id IS NOT NULL;
    CREATE TABLE server_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL);
  `);
  return { file, old };
}

test("an older database's verifications and settings move to the main server", () => {
  const { file, old } = oldDatabase();
  old.prepare("INSERT INTO verifications VALUES ('100', 'KFC', 'kfc', 'abc=', 'Entropy', 'guild', 1, 5, 6)").run();
  old.prepare(`INSERT INTO server_settings VALUES ('GUILD_ROLE_ID', '"7"', 'admin', 1)`).run();
  old.close();

  const upgraded = openStore(file, { mainGuildId: "1" });
  const saved = upgraded.getVerification("1", "100");
  assert.equal(saved.char_name, "KFC");
  assert.equal(saved.manual_roles, "guild");
  assert.equal(saved.verified_at, 5);
  assert.deepEqual(upgraded.getServerSettings("1"), { GUILD_ROLE_ID: "7" });
  assert.deepEqual(upgraded.getServerSettings("2"), {});
  assert.equal(upgraded.saveVerification(kfc({ guildId: "2" })), true);
  upgraded.close();

  const again = openStore(file, { mainGuildId: "9" });
  assert.equal(again.getVerification("1", "100").char_name, "KFC");
  again.close();
});

test("an older database with saved rows needs the main server's ID to move them", () => {
  const { file, old } = oldDatabase();
  old.prepare(`INSERT INTO server_settings VALUES ('GUILD_ROLE_ID', '"7"', 'admin', 1)`).run();
  old.close();
  assert.throws(() => openStore(file, { mainGuildId: "" }), /GUILD_ID/);
  const fixed = openStore(file, { mainGuildId: "1" });
  assert.deepEqual(fixed.getServerSettings("1"), { GUILD_ROLE_ID: "7" });
  fixed.close();
});

test("an older database with nothing saved upgrades without the main server's ID", () => {
  const { file, old } = oldDatabase();
  old.close();
  const upgraded = openStore(file, { mainGuildId: "" });
  assert.equal(upgraded.saveVerification(kfc()), true);
  upgraded.close();
});
