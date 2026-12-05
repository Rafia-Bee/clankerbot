// The database side of joining and leaving servers: when the bot left each server, and wiping a server's data.
//   LEFT_GUILDS_SCHEMA  the table, created on startup if it doesn't exist yet
//   createGuildStore    the functions below, for an open database
//   markGuildLeft       remembers when the bot left a server (keeps the first time if it's already there)
//   markGuildBack       forgets that the bot left a server; false if it wasn't marked
//   listLeftGuilds      every server the bot left and hasn't been forgotten yet, with when it left
//   knownGuildIds       every server that has anything saved
//   forgetGuild         deletes everything saved for one server, in one go

const LEFT_GUILDS_SCHEMA = `
CREATE TABLE IF NOT EXISTS left_guilds (
  guild_id         TEXT PRIMARY KEY,
  left_at          INTEGER NOT NULL
);
`;

const PER_SERVER_TABLES = [
  "server_settings",
  "verifications",
  "counters",
  "tickets",
  "ticket_panels",
  "setup_drafts",
  "voice_hubs",
  "voice_channels",
  "hide_gif_channels",
];

function createGuildStore(db) {
  const s = {
    markLeft: db.prepare("INSERT OR IGNORE INTO left_guilds (guild_id, left_at) VALUES (?, ?)"),
    markBack: db.prepare("DELETE FROM left_guilds WHERE guild_id = ?"),
    listLeft: db.prepare("SELECT guild_id AS guildId, left_at AS leftAt FROM left_guilds ORDER BY left_at"),
    known: db.prepare(PER_SERVER_TABLES.map((table) => `SELECT guild_id FROM ${table}`).join(" UNION ")),
    forget: PER_SERVER_TABLES.map((table) => db.prepare(`DELETE FROM ${table} WHERE guild_id = ?`)),
  };

  const forgetGuild = db.transaction((guildId) => {
    for (const statement of s.forget) statement.run(guildId);
    s.markBack.run(guildId);
  });

  return {
    markGuildLeft: (guildId, now = Date.now()) => s.markLeft.run(guildId, now),
    markGuildBack: (guildId) => s.markBack.run(guildId).changes > 0,
    listLeftGuilds: () => s.listLeft.all(),
    knownGuildIds: () => s.known.all().map((row) => row.guild_id),
    forgetGuild,
  };
}

module.exports = { LEFT_GUILDS_SCHEMA, createGuildStore };
