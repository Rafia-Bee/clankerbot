// The verification settings for each server: the legion from .env, and the roles that server's admins picked with /settings.
//   loadVerifyConfig          builds the settings from .env values and the saved roles (missing roles are null)
//   getVerifyConfig           loads a server's settings once and reuses them until they change
//   clearVerifyConfig         makes the next getVerifyConfig for that server read the saved roles again
//   missingRoles              the names of the required roles a server hasn't picked yet
//   importRoleSettingsFromEnv copies the old role lines from .env into the main server (GUILD_ID), the first time only

const { importsFromEnv, missingRequired, toConfigFields } = require("../settings/ids");
const { getStore } = require("../store");

const loaded = new Map();

function loadVerifyConfig(env, saved) {
  return { legion: env.VERIFY_LEGION?.trim() || "Entropy", ...toConfigFields(saved) };
}

function getVerifyConfig(guildId) {
  if (!loaded.has(guildId)) loaded.set(guildId, loadVerifyConfig(process.env, getStore().getServerSettings(guildId)));
  return loaded.get(guildId);
}

function clearVerifyConfig(guildId) {
  loaded.delete(guildId);
}

function missingRoles(guildId) {
  return missingRequired(getStore().getServerSettings(guildId)).map((setting) => setting.label);
}

function importRoleSettingsFromEnv() {
  const mainGuildId = process.env.GUILD_ID?.trim();
  const entries = importsFromEnv(process.env);
  if (!mainGuildId) {
    if (entries.length) console.warn("GUILD_ID isn't set, so the old role lines in .env weren't copied. Use /settings.");
    return;
  }
  const imported = getStore().importServerSettingsOnce(mainGuildId, entries);
  if (imported?.length) {
    console.log(`Copied these settings from .env into the database (change them with /settings): ${imported.join(", ")}`);
  }
  loaded.delete(mainGuildId);
}

module.exports = { loadVerifyConfig, getVerifyConfig, clearVerifyConfig, missingRoles, importRoleSettingsFromEnv };
