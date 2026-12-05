// Works out where deploy-commands.js registers the slash commands, and how each command is sent to Discord.
//   deployPlan     every server (clearing the old copies in GUILD_ID), or only GUILD_ID with --test
//   commandBodies  the command definitions, usable in servers only (not in DMs)

const { InteractionContextType, ApplicationIntegrationType } = require("discord.js");

function deployPlan(args, env) {
  const unknown = args.filter((arg) => arg !== "--test");
  if (unknown.length) throw new Error(`Unknown option ${unknown.join(" ")}. Use --test or nothing.`);
  const guildId = env.GUILD_ID?.trim() || null;
  if (args.includes("--test")) {
    if (!guildId) throw new Error("--test needs GUILD_ID in .env: the server to try the commands in.");
    return { target: "guild", guildId };
  }
  return { target: "global", clearGuildId: guildId };
}

function commandBodies(definitions) {
  return definitions.map((definition) => ({
    ...definition,
    contexts: [InteractionContextType.Guild],
    integration_types: [ApplicationIntegrationType.GuildInstall],
  }));
}

module.exports = { deployPlan, commandBodies };
