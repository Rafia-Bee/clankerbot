// Reacts to the bot joining and leaving servers: a welcome message, remembering when it left, and forgetting old data.
//   postWelcome         posts the welcome message in the server's system channel, if the bot may write there
//   handleJoin          a server added the bot: clears any "left" mark and says hello
//   handleLeave         the bot was removed from a server: remembers when, so its data is deleted 30 days later
//   forgetDueGuilds     deletes the data of servers the bot left 30 or more days ago
//   startGuildTracking  catches up on joins and leaves from while the bot was off, then checks for old data now and hourly

const { PermissionFlagsBits } = require("discord.js");
const { getStore } = require("../store");
const { FORGET_AFTER_DAYS, isDueToForget, leftWhileOff, backWhileOff, welcomeMessage } = require("./rules");

const HOUR_MS = 60 * 60 * 1000;
const WELCOME_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];

async function postWelcome(guild) {
  const channel = guild.systemChannel;
  if (!channel || !channel.permissionsFor(guild.members.me)?.has(WELCOME_PERMISSIONS)) {
    console.log(`Joined ${guild.name}, but couldn't post the welcome message (no system channel I can write in).`);
    return;
  }
  await channel.send({ content: welcomeMessage(), allowedMentions: { parse: [] } });
}

async function handleJoin(guild) {
  const wasLeft = getStore().markGuildBack(guild.id);
  console.log(`Joined ${guild.name} (${guild.id})${wasLeft ? ", which I'd left before. Its old settings are kept." : "."}`);
  await postWelcome(guild);
}

function handleLeave(guild) {
  if (!guild.available) return;
  getStore().markGuildLeft(guild.id);
  console.log(`Left ${guild.name ?? "a server"} (${guild.id}). Its data is deleted in ${FORGET_AFTER_DAYS} days unless I'm added back.`);
}

function forgetDueGuilds(now = Date.now()) {
  const store = getStore();
  for (const { guildId, leftAt } of store.listLeftGuilds()) {
    if (!isDueToForget(leftAt, now)) continue;
    store.forgetGuild(guildId);
    console.log(`Deleted the saved data of server ${guildId}, ${FORGET_AFTER_DAYS} days after I left it.`);
  }
}

function startGuildTracking(client) {
  const store = getStore();
  const present = [...client.guilds.cache.keys()];
  const left = store.listLeftGuilds().map((row) => row.guildId);
  for (const id of backWhileOff({ present, left })) store.markGuildBack(id);
  for (const id of leftWhileOff({ known: store.knownGuildIds(), present, left })) {
    store.markGuildLeft(id);
    console.log(`I'm not in server ${id} any more. Its data is deleted in ${FORGET_AFTER_DAYS} days unless I'm added back.`);
  }
  const run = () => {
    try {
      forgetDueGuilds();
    } catch (error) {
      console.error("Forgetting old servers failed:", error);
    }
  };
  run();
  setInterval(run, HOUR_MS).unref();
}

module.exports = { handleJoin, handleLeave, forgetDueGuilds, startGuildTracking };
