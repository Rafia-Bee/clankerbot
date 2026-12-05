// The verification settings for each server: the game server, legion and roles that server's admins picked with /settings.
//   loadVerifyConfig      builds the settings from the saved values (missing ones are null)
//   getVerifyConfig       loads a server's settings once and reuses them until they change
//   clearVerifyConfig     makes the next getVerifyConfig for that server read the saved settings again
//   missingSettings       the names of the required settings a server hasn't picked yet
//   importSettingsFromEnv copies the old role, game server and legion lines from .env into the main server (GUILD_ID),
//                         the first time only

const { importsFromEnv, gameImportsFromEnv, missingRequired, toConfigFields } = require("../settings/ids");
const { getStore } = require("../store");

const loaded = new Map();

function loadVerifyConfig(saved) {
  return toConfigFields(saved);
}

function getVerifyConfig(guildId) {
  if (!loaded.has(guildId)) loaded.set(guildId, loadVerifyConfig(getStore().getServerSettings(guildId)));
  return loaded.get(guildId);
}

function clearVerifyConfig(guildId) {
  loaded.delete(guildId);
}

function missingSettings(guildId) {
  return missingRequired(getStore().getServerSettings(guildId)).map((setting) => setting.label);
}

function importSettingsFromEnv() {
  const mainGuildId = process.env.GUILD_ID?.trim();
  if (!mainGuildId) {
    console.warn("GUILD_ID isn't set, so nothing from .env was copied into /settings.");
    return;
  }
  const store = getStore();
  const roles = store.importServerSettingsOnce(mainGuildId, importsFromEnv(process.env));
  const game = store.importServerSettingsOnce(mainGuildId, gameImportsFromEnv(process.env), {
    flag: "game_settings_imported",
  });
  const imported = [...(roles ?? []), ...(game ?? [])];
  if (imported.length) {
    console.log(`Copied these settings from .env into the database (change them with /settings): ${imported.join(", ")}`);
  }
  loaded.delete(mainGuildId);
}

module.exports = { loadVerifyConfig, getVerifyConfig, clearVerifyConfig, missingSettings, importSettingsFromEnv };
