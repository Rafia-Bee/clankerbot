// The bot's database: which character each verified member linked, plus the ticket, voice, /count and /hidegifs tables.
// Verifications and settings are kept per Discord server.
//   addManualRolesColumn        adds the column for mod-picked roles to databases made before it existed
//   hasColumn                   whether a table exists and has a column
//   moveToMainServer            rebuilds a table from before servers were kept apart, giving its rows to the main server
//   openStore                   opens (or creates) the database file and returns the functions below, the ticket, voice, /count,
//                               /hidegifs and joined/left server ones
//   getVerification             a member's saved character in one server
//   findClaimOwner              which member of a server a character is linked to, by character ID or confirmed name
//   saveVerification            links a character to a member, replacing their old one (and any mod-picked roles); false if someone else in that server has it
//   removeVerification          unlinks a member's character in one server
//   listConfirmedVerifications  every member of a server whose character was found in the game
//   updateCharacter             saves a character's current name and legion after /recheck; false if someone else in that server has that name
//   getServerSettings           the settings admins picked with /settings in one server, by their old .env name
//   setServerSetting            saves one of a server's settings, or removes it when the value is empty
//   importServerSettingsOnce    copies settings from the old .env lines into a server the first time only (once per flag); null after that
//   close                       closes the database
//   getStore                    the shared database, opened on first use from CLANKER_DB_PATH

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { TICKET_SCHEMA, createTicketStore } = require("./tickets/store");
const { VOICE_SCHEMA, createVoiceStore } = require("./voice/store");
const { COUNTER_SCHEMA, createCounterStore } = require("./counters/store");
const { HIDE_GIFS_SCHEMA, createHideGifsStore } = require("./hideGifs/store");
const { LEFT_GUILDS_SCHEMA, createGuildStore } = require("./guilds/store");

const DEFAULT_DB_PATH = path.join(__dirname, "..", "data", "clanker.db");

const VERIFICATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS verifications (
  guild_id         TEXT NOT NULL,
  discord_id       TEXT NOT NULL,
  char_name        TEXT NOT NULL,
  char_name_lower  TEXT NOT NULL,
  character_id     TEXT,
  legion           TEXT,
  manual_roles     TEXT,
  confirmed        INTEGER NOT NULL,
  verified_at      INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  PRIMARY KEY (guild_id, discord_id)
);`;

const SETTINGS_TABLE = `
CREATE TABLE IF NOT EXISTS server_settings (
  guild_id         TEXT NOT NULL,
  key              TEXT NOT NULL,
  value            TEXT NOT NULL,
  updated_by       TEXT,
  updated_at       INTEGER NOT NULL,
  PRIMARY KEY (guild_id, key)
);`;

const SCHEMA = `
${VERIFICATIONS_TABLE}
CREATE UNIQUE INDEX IF NOT EXISTS verifications_confirmed_name_by_server
  ON verifications (guild_id, char_name_lower) WHERE confirmed = 1;
CREATE UNIQUE INDEX IF NOT EXISTS verifications_character_id_by_server
  ON verifications (guild_id, character_id) WHERE character_id IS NOT NULL;
${SETTINGS_TABLE}

CREATE TABLE IF NOT EXISTS bot_state (
  key              TEXT PRIMARY KEY,
  value            TEXT NOT NULL
);
`;

const VERIFICATION_COLUMNS = [
  "discord_id", "char_name", "char_name_lower", "character_id", "legion",
  "manual_roles", "confirmed", "verified_at", "updated_at",
];
const SETTING_COLUMNS = ["key", "value", "updated_by", "updated_at"];

let shared = null;

function isUniqueError(error) {
  return error?.code === "SQLITE_CONSTRAINT_UNIQUE";
}

function addManualRolesColumn(db) {
  const columns = db.prepare("PRAGMA table_info(verifications)").all().map((row) => row.name);
  if (!columns.includes("manual_roles")) db.exec("ALTER TABLE verifications ADD COLUMN manual_roles TEXT");
}

function hasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

function moveToMainServer(db, table, createTable, columns, mainGuildId) {
  const tableExists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  if (!tableExists || hasColumn(db, table, "guild_id")) return;
  const rows = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  if (rows > 0 && !mainGuildId) {
    throw new Error(`GUILD_ID must be set to move the saved ${table} to the main server`);
  }
  const list = columns.join(", ");
  db.transaction(() => {
    db.exec(`ALTER TABLE ${table} RENAME TO ${table}_old`);
    db.exec(createTable);
    db.prepare(`INSERT INTO ${table} (guild_id, ${list}) SELECT ?, ${list} FROM ${table}_old`).run(mainGuildId ?? "");
    db.exec(`DROP TABLE ${table}_old`);
  })();
}

function openStore(dbPath = process.env.CLANKER_DB_PATH || DEFAULT_DB_PATH, { mainGuildId = process.env.GUILD_ID } = {}) {
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  if (hasColumn(db, "verifications", "discord_id")) addManualRolesColumn(db);
  moveToMainServer(db, "verifications", VERIFICATIONS_TABLE, VERIFICATION_COLUMNS, mainGuildId?.trim());
  moveToMainServer(db, "server_settings", SETTINGS_TABLE, SETTING_COLUMNS, mainGuildId?.trim());
  db.exec(SCHEMA);
  db.exec(TICKET_SCHEMA);
  db.exec(VOICE_SCHEMA);
  db.exec(COUNTER_SCHEMA);
  db.exec(HIDE_GIFS_SCHEMA);
  db.exec(LEFT_GUILDS_SCHEMA);

  const statements = {
    get: db.prepare("SELECT * FROM verifications WHERE guild_id = ? AND discord_id = ?"),
    ownerById: db.prepare("SELECT discord_id FROM verifications WHERE guild_id = ? AND character_id = ?"),
    ownerByName: db.prepare(
      "SELECT discord_id FROM verifications WHERE guild_id = ? AND confirmed = 1 AND char_name_lower = ?"
    ),
    upsert: db.prepare(`
      INSERT INTO verifications
        (guild_id, discord_id, char_name, char_name_lower, character_id, legion, manual_roles, confirmed, verified_at, updated_at)
      VALUES
        (@guildId, @discordId, @charName, @charNameLower, @characterId, @legion, @manualRoles, @confirmed, @now, @now)
      ON CONFLICT (guild_id, discord_id) DO UPDATE SET
        char_name = excluded.char_name,
        char_name_lower = excluded.char_name_lower,
        character_id = excluded.character_id,
        legion = excluded.legion,
        manual_roles = excluded.manual_roles,
        confirmed = excluded.confirmed,
        verified_at = excluded.verified_at,
        updated_at = excluded.updated_at
    `),
    remove: db.prepare("DELETE FROM verifications WHERE guild_id = ? AND discord_id = ?"),
    listConfirmed: db.prepare("SELECT * FROM verifications WHERE guild_id = ? AND confirmed = 1 ORDER BY verified_at"),
    updateCharacter: db.prepare(
      "UPDATE verifications SET char_name = ?, char_name_lower = ?, legion = ?, updated_at = ? WHERE guild_id = ? AND discord_id = ?"
    ),
    serverSettings: db.prepare("SELECT key, value FROM server_settings WHERE guild_id = ?"),
    serverSetting: db.prepare("SELECT value FROM server_settings WHERE guild_id = ? AND key = ?"),
    setServerSetting: db.prepare(`
      INSERT INTO server_settings (guild_id, key, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (guild_id, key) DO UPDATE SET
        value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `),
    deleteServerSetting: db.prepare("DELETE FROM server_settings WHERE guild_id = ? AND key = ?"),
    state: db.prepare("SELECT value FROM bot_state WHERE key = ?"),
    setState: db.prepare(`
      INSERT INTO bot_state (key, value) VALUES (?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value
    `),
  };

  function findClaimOwner(guildId, { characterId, name }) {
    if (characterId) {
      const byId = statements.ownerById.get(guildId, characterId);
      if (byId) return byId.discord_id;
    }
    return statements.ownerByName.get(guildId, name.toLowerCase())?.discord_id ?? null;
  }

  const save = db.transaction((row) => {
    if (row.confirmed) {
      const owner = findClaimOwner(row.guildId, { characterId: row.characterId, name: row.charName });
      if (owner && owner !== row.discordId) return false;
    }
    statements.upsert.run({
      guildId: row.guildId,
      discordId: row.discordId,
      charName: row.charName,
      charNameLower: row.charName.toLowerCase(),
      characterId: row.confirmed ? row.characterId ?? null : null,
      legion: row.legion ?? null,
      manualRoles: row.manualRoles ?? null,
      confirmed: row.confirmed ? 1 : 0,
      now: Date.now(),
    });
    return true;
  });

  return {
    ...createTicketStore(db),
    ...createVoiceStore(db),
    ...createCounterStore(db),
    ...createHideGifsStore(db),
    ...createGuildStore(db),
    getVerification: (guildId, discordId) => statements.get.get(guildId, discordId),
    findClaimOwner,
    saveVerification(row) {
      try {
        return save(row);
      } catch (error) {
        if (isUniqueError(error)) return false;
        throw error;
      }
    },
    removeVerification: (guildId, discordId) => statements.remove.run(guildId, discordId).changes > 0,
    listConfirmedVerifications: (guildId) => statements.listConfirmed.all(guildId),
    updateCharacter(guildId, discordId, { name, legion }) {
      try {
        const now = Date.now();
        return statements.updateCharacter.run(name, name.toLowerCase(), legion ?? null, now, guildId, discordId).changes > 0;
      } catch (error) {
        if (isUniqueError(error)) return false;
        throw error;
      }
    },
    getServerSettings(guildId) {
      return Object.fromEntries(statements.serverSettings.all(guildId).map((row) => [row.key, JSON.parse(row.value)]));
    },
    setServerSetting(guildId, key, value, updatedBy, now = Date.now()) {
      if (value == null) statements.deleteServerSetting.run(guildId, key);
      else statements.setServerSetting.run(guildId, key, JSON.stringify(value), updatedBy, now);
    },
    importServerSettingsOnce(guildId, entries, { flag = "server_settings_imported", now = Date.now() } = {}) {
      return db.transaction(() => {
        if (statements.state.get(flag)) return null;
        const imported = [];
        for (const { key, value } of entries) {
          if (statements.serverSetting.get(guildId, key)) continue;
          statements.setServerSetting.run(guildId, key, JSON.stringify(value), "imported from .env", now);
          imported.push(key);
        }
        statements.setState.run(flag, String(now));
        return imported;
      })();
    },
    close: () => db.close(),
  };
}

function getStore() {
  shared ??= openStore();
  return shared;
}

module.exports = { openStore, getStore };
