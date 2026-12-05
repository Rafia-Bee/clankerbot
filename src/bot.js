// Starts Clanker: checks the settings, loads the slash commands, logs in to Discord and runs commands, buttons and pop-ups.
// Also starts the hourly ticket cleanup and marks tickets deleted when their channel is deleted by hand.
// Runs the voice hubs: members who join one get their own voice channel (see voice/hub.js).
// Watches chat for the /count counters' trigger words (see counters/chat.js), without keeping chat messages in memory.
// Suggests choices while someone types a command option that asks for them (like /count's counter).
// Gives the streaming role to members while they're live on Twitch (see streaming/role.js).
// Hides GIF previews in channels where /hidegifs is on (see hideGifs/hider.js).
// Says hello when added to a server, and deletes a server's data 30 days after being removed (see guilds/lifecycle.js).
//   checkSettings      stops the bot with a clear message when a setting is missing or wrong, and copies old role lines
//                      from .env into the database once
//   warnMissingSettings lists, for each server, the verification settings that aren't picked yet
//   loadCommands       reads every command file in src/commands, and which buttons each one handles
//   replyWithError     tells the person something failed, whether or not it already replied

const { Client, GatewayIntentBits, Collection, MessageFlags, Options } = require("discord.js");
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: process.env.ENV_FILE, quiet: true });
const { missingSettings } = require("./config");
const { getLookupConfig } = require("./lookup/config");
const { lookupEvents } = require("./lookup/lookup");
const { importSettingsFromEnv, missingSettings } = require("./verify/config");
const { getStore } = require("./store");
const { handleTicketComponent } = require("./tickets/interactions");
const { startTicketCleanup } = require("./tickets/cleanup");
const { createVoiceHubs } = require("./voice/hub");
const { handleCounterMessage } = require("./counters/chat");
const { createStreamingRole } = require("./streaming/role");
const { getGifHider } = require("./hideGifs/hider");
const { handleJoin, handleLeave, startGuildTracking } = require("./guilds/lifecycle");

function checkSettings() {
  const missing = missingSettings(process.env, ["BOT_TOKEN"]);
  if (missing.length > 0) {
    console.error(`Missing settings in .env: ${missing.join(", ")}`);
    process.exit(1);
  }
  const checks = [
    ["lookup settings", getLookupConfig],
    ["database", getStore],
    ["settings from .env", importSettingsFromEnv],
  ];
  for (const [what, load] of checks) {
    try {
      load();
    } catch (error) {
      console.error(`Problem with the ${what}: ${error.message}`);
      process.exit(1);
    }
  }
}

function warnMissingSettings(guilds) {
  for (const guild of guilds) {
    const missing = missingSettings(guild.id);
    if (missing.length > 0) {
      console.warn(`Verification is off in ${guild.name} until these are picked with /settings: ${missing.join(", ")}`);
    }
  }
}

checkSettings();

lookupEvents.on("down", ({ source, reason }) => {
  console.warn(`${source} isn't working (${reason}). Using the other site first for now.`);
});
lookupEvents.on("up", ({ source }) => {
  console.log(`${source} is working again.`);
});

function loadCommands() {
  const commands = new Collection();
  const componentHandlers = new Collection();
  const commandsPath = path.join(__dirname, "commands");
  for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith(".js"))) {
    const command = require(path.join(commandsPath, file));
    if ("data" in command && "execute" in command) {
      commands.set(command.data.name, command);
      if (command.customIdPrefix && command.handleComponent) {
        componentHandlers.set(command.customIdPrefix, command.handleComponent);
      }
    } else {
      console.warn(`The command in ${file} is missing "data" or "execute" and was skipped.`);
    }
  }
  return { commands, componentHandlers };
}

async function replyWithError(interaction) {
  const reply = {
    content: "Something went wrong. Please try again in a moment.",
    flags: MessageFlags.Ephemeral,
  };
  if (interaction.deferred && !interaction.replied) {
    await interaction.editReply(reply.content).catch(() => {});
  } else if (interaction.replied) {
    await interaction.followUp(reply).catch(() => {});
  } else {
    await interaction.reply(reply).catch(() => {});
  }
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildPresences,
  ],
  makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 0 }),
});
const { commands, componentHandlers } = loadCommands();
componentHandlers.set("ticket", handleTicketComponent);
const voiceHubs = createVoiceHubs(client);
const streamingRole = createStreamingRole(client);

client.once("clientReady", () => {
  console.log(`Logged in as ${client.user.tag}`);
  warnMissingSettings(client.guilds.cache.values());
  startTicketCleanup(client);
  voiceHubs.checkOnStartup().catch((error) => console.error("Voice hub startup check failed:", error));
  streamingRole.checkOnStartup().catch((error) => console.error("Streaming role startup check failed:", error));
  getGifHider().checkOnStartup(client).catch((error) => console.error("Hide GIFs startup check failed:", error));
  try {
    startGuildTracking(client);
  } catch (error) {
    console.error("Server tracking startup failed:", error);
  }
});

client.on("guildCreate", (guild) => {
  handleJoin(guild).catch((error) => console.error(`Welcome in ${guild.name} failed:`, error));
});

client.on("guildDelete", (guild) => {
  try {
    handleLeave(guild);
  } catch (error) {
    console.error("Remembering a left server failed:", error);
  }
});

client.on("channelDelete", (channel) => {
  getStore().markChannelDeleted(channel.id);
  voiceHubs.forgetChannel(channel.id);
});

client.on("voiceStateUpdate", (oldState, newState) => {
  voiceHubs.handleVoiceUpdate(oldState, newState).catch((error) => console.error("Voice update failed:", error));
});

client.on("presenceUpdate", (oldPresence, newPresence) => {
  streamingRole.handlePresence(oldPresence, newPresence).catch((error) => console.error("Streaming role update failed:", error));
});

client.on("messageCreate", (message) => {
  handleCounterMessage(message).catch((error) => console.error("Trigger word check failed:", error));
  getGifHider().handleMessage(message);
});

client.on("error", (error) => {
  console.error("Client error:", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});

client.on("interactionCreate", async (interaction) => {
  if (interaction.isButton() || interaction.isAnySelectMenu() || interaction.isModalSubmit()) {
    const handler = componentHandlers.get(interaction.customId.split(":")[0]);
    if (!handler) return;
    try {
      await handler(interaction);
    } catch (error) {
      console.error(`Button or pop-up ${interaction.customId} failed:`, error);
      await replyWithError(interaction);
    }
    return;
  }

  if (interaction.isAutocomplete()) {
    await commands.get(interaction.commandName)?.autocomplete?.(interaction).catch((error) => {
      console.error(`Suggestions for /${interaction.commandName} failed:`, error);
    });
    return;
  }

  if (!interaction.isChatInputCommand()) return;
  const command = commands.get(interaction.commandName);
  if (!command) return;
  try {
    await command.execute(interaction);
  } catch (error) {
    console.error(`/${interaction.commandName} failed:`, error);
    await replyWithError(interaction);
  }
});

client.login(process.env.BOT_TOKEN);
