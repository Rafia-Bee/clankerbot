// The settings admins pick with /settings (game server, legion, verification roles, the streaming role and the /count
// counters), and the rules around them.
//   SETTINGS            every setting: its key (the old .env name for roles), label, kind, whether it's required,
//                       and the option name used to type it in /settings
//   CLASSES             the game's classes, offered in /settings' class option
//   settingByKey        finds a setting by its key
//   importsFromEnv      the roles found in the old .env lines, ready to copy into the database
//   gameImportsFromEnv  the game server and legion from the old .env lines (Israphel and Entropy when empty)
//   parseLegion         trims a typed legion name and checks it isn't empty or too long
//   isEmpty             true when a setting has no value
//   missingRequired     the required roles that aren't set
//   toConfigFields      turns saved values into the game server, legion and role fields verification reads
//   findProblems        an unknown game server, deleted roles, and roles the bot can't give out
//   describeValue       a setting's value as a server name, text, Discord mentions or counter names, or "not set"
//   addRoleMapEntry     adds or replaces a class in the class role list
//   removeRoleMapEntry  removes a class from the class role list
//   changesFromOptions  turns the options typed in /settings into the settings to save; throws when class or class-role is missing its pair

const { escapeMarkdown } = require("discord.js");
const { serverById, serverLabel } = require("../lookup/servers");

const SETTINGS = [
  { key: "GAME_SERVER", label: "Game server", kind: "gameServer", option: "game-server", required: true, help: "The AION 2 server your members play on. Characters are looked up there, and it decides the faction." },
  { key: "LEGION", label: "Legion", kind: "text", option: "legion", required: true, help: "The legion whose members get the Guild and Trusted roles, as the game spells it (capitals don't matter)." },
  { key: "GUILD_ROLE_ID", label: "Guild role", kind: "role", option: "guild-role", required: true, help: "Given, with the Trusted role, to members whose character is in the guild's legion." },
  { key: "TRUSTED_ROLE_ID", label: "Trusted role", kind: "role", option: "trusted-role", required: true, help: "Given together with the Guild role." },
  { key: "GUEST_ROLE_ID", label: "Guest role", kind: "role", option: "guest-role", required: true, help: "Given to everyone else who verifies: other legions, no legion, or a name not found on the server." },
  { key: "CLASS_ROLES", label: "Class roles", kind: "roleMap", entryName: "Class", help: "Each class and its role: Gladiator, Templar, Assassin, Ranger, Sorcerer, Spiritmaster, Cleric, Chanter." },
  { key: "STREAMING_ROLE_ID", label: "Streaming role", kind: "role", option: "streaming-role", required: false, help: "Given to members while they're live on Twitch, and taken away when they stop." },
  { key: "COUNTERS", label: "Counters", kind: "counters", required: false, help: "Make and change the /count counters: their trigger words, reaction emoji and leaderboard name." },
];

const CLASSES = ["Gladiator", "Templar", "Assassin", "Ranger", "Sorcerer", "Spiritmaster", "Cleric", "Chanter"];

const ID = /^\d+$/;
const MAX_LEGION_LENGTH = 50;
const DEFAULT_SERVER_ID = "2301";
const DEFAULT_LEGION = "Entropy";

function settingByKey(key) {
  return SETTINGS.find((setting) => setting.key === key) ?? null;
}

function roleMapFromEnv(text) {
  const entries = [];
  for (const entry of text.split(",").map((part) => part.trim()).filter(Boolean)) {
    const [name, roleId, ...rest] = entry.split(":").map((part) => part.trim());
    if (!name || !ID.test(roleId ?? "") || rest.length > 0) return null;
    entries.push({ name, roleId });
  }
  return entries;
}

function valueFromEnv(setting, raw) {
  if (setting.kind !== "role" && setting.kind !== "roleMap") return null;
  const text = raw?.trim();
  if (!text) return null;
  if (setting.kind === "roleMap") return roleMapFromEnv(text);
  return ID.test(text) ? text : null;
}

function importsFromEnv(env) {
  return SETTINGS.map((setting) => ({ key: setting.key, value: valueFromEnv(setting, env[setting.key]) })).filter(
    ({ value }) => !isEmpty(value)
  );
}

function gameImportsFromEnv(env) {
  const serverId = env.PLAYNC_SERVER_ID?.trim() || DEFAULT_SERVER_ID;
  const legion = env.VERIFY_LEGION?.trim() || DEFAULT_LEGION;
  const imports = [];
  if (serverById(serverId)) imports.push({ key: "GAME_SERVER", value: serverId });
  imports.push({ key: "LEGION", value: legion });
  return imports;
}

function parseLegion(raw) {
  const legion = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!legion) throw new Error("The legion name can't be empty.");
  if (legion.length > MAX_LEGION_LENGTH) throw new Error(`The legion name can be up to ${MAX_LEGION_LENGTH} letters.`);
  return legion;
}

function isEmpty(value) {
  return value == null || value === "" || (Array.isArray(value) && value.length === 0);
}

function missingRequired(values) {
  return SETTINGS.filter((setting) => setting.required && isEmpty(values[setting.key]));
}

function toConfigFields(values) {
  const one = (key) => (isEmpty(values[key]) ? null : values[key]);
  const classRoles = {};
  for (const { name, roleId } of values.CLASS_ROLES ?? []) classRoles[name.toLowerCase()] = roleId;
  return {
    gameServer: serverById(values.GAME_SERVER),
    legion: one("LEGION"),
    guildRoleId: one("GUILD_ROLE_ID"),
    trustedRoleId: one("TRUSTED_ROLE_ID"),
    guestRoleId: one("GUEST_ROLE_ID"),
    classRoles,
  };
}

function findProblems(values, guild) {
  const problems = [];
  for (const setting of SETTINGS) {
    const value = values[setting.key];
    if (isEmpty(value)) continue;
    if (setting.kind === "gameServer" && !serverById(value)) {
      problems.push(`${setting.label}: not a known AION 2 server. Pick it again.`);
    }
    if (setting.kind !== "role" && setting.kind !== "roleMap") continue;
    if (setting.kind === "role") {
      if (!guild.hasRole(value)) problems.push(`${setting.label}: the role was deleted.`);
      else if (!guild.canGiveRole(value)) {
        problems.push(`${setting.label}: the bot's own role must be above this role to give it out.`);
      }
    } else {
      for (const { name, roleId } of value) {
        if (!guild.hasRole(roleId)) problems.push(`${setting.label}: the role for ${name} was deleted.`);
        else if (!guild.canGiveRole(roleId)) {
          problems.push(`${setting.label}: the bot's own role must be above the role for ${name} to give it out.`);
        }
      }
    }
  }
  return problems;
}

function describeValue(setting, value) {
  if (isEmpty(value)) return setting.kind === "counters" ? "none yet" : "not set";
  if (setting.kind === "gameServer") {
    const server = serverById(value);
    return server ? serverLabel(server) : `unknown server (${value})`;
  }
  if (setting.kind === "text") return escapeMarkdown(value);
  if (setting.kind === "role") return `<@&${value}>`;
  if (setting.kind === "counters") return value.join(", ");
  return value.map(({ name, roleId }) => `${name} → <@&${roleId}>`).join("\n");
}

function addRoleMapEntry(list, rawName, roleId) {
  const name = rawName.trim();
  if (!name || name.includes(":") || name.includes(",") || name.length > 50) {
    throw new Error("The name can't be empty, longer than 50 letters, or contain : or ,");
  }
  const lower = name.toLowerCase();
  const index = list.findIndex((entry) => entry.name.toLowerCase() === lower);
  const entry = { name, roleId };
  if (index === -1) return [...list, entry];
  return list.map((existing, i) => (i === index ? entry : existing));
}

function removeRoleMapEntry(list, name) {
  const lower = name.trim().toLowerCase();
  return list.filter((entry) => entry.name.toLowerCase() !== lower);
}

function typedValue(setting, typed) {
  if (setting.kind === "gameServer") {
    if (!serverById(typed)) throw new Error("Pick the game server from the list that shows up while you type.");
    return String(typed);
  }
  if (setting.kind === "text") return parseLegion(typed);
  return typed;
}

function changesFromOptions(values, options) {
  const typable = SETTINGS.filter((setting) => ["gameServer", "text", "role"].includes(setting.kind));
  const changes = typable
    .filter((setting) => options[setting.key] != null && options[setting.key] !== "")
    .map((setting) => ({ setting, value: typedValue(setting, options[setting.key]) }));
  if (!options.className !== !options.classRoleId) throw new Error("Fill in both class and class-role to set a class role.");
  if (options.className) {
    const setting = settingByKey("CLASS_ROLES");
    changes.push({ setting, value: addRoleMapEntry(values.CLASS_ROLES ?? [], options.className, options.classRoleId) });
  }
  return changes;
}

module.exports = {
  SETTINGS,
  CLASSES,
  settingByKey,
  importsFromEnv,
  gameImportsFromEnv,
  parseLegion,
  isEmpty,
  missingRequired,
  toConfigFields,
  findProblems,
  describeValue,
  addRoleMapEntry,
  removeRoleMapEntry,
  changesFromOptions,
};
