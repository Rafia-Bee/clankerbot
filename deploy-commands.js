// Registers Clanker's slash commands with Discord. Run it after adding or changing a command.
// With no options the commands go to every server the bot is in, and the old copies in GUILD_ID are cleared.
// With --test they go to GUILD_ID only, which shows up straight away, for trying a change first.
//   loadCommandData  reads the command definitions from src/commands
//   register         sends the commands to Discord as the plan says, and says what was done

const { REST, Routes } = require("discord.js");
const fs = require("fs");
const path = require("path");
require("dotenv").config({ quiet: true });
const { missingSettings } = require("./src/config");
const { deployPlan, commandBodies } = require("./src/deploy");

function loadCommandData() {
  const commandsPath = path.join(__dirname, "src", "commands");
  return fs
    .readdirSync(commandsPath)
    .filter((file) => file.endsWith(".js"))
    .map((file) => require(path.join(commandsPath, file)))
    .filter((command) => "data" in command && "execute" in command)
    .map((command) => command.data.toJSON());
}

async function register(rest, plan, commands) {
  const clientId = process.env.CLIENT_ID;
  const names = commands.map((c) => "/" + c.name).join(", ");
  if (plan.target === "guild") {
    await rest.put(Routes.applicationGuildCommands(clientId, plan.guildId), { body: commands });
    console.log(`Registered ${commands.length} commands in GUILD_ID only: ${names}`);
    console.log("While the commands are also registered everywhere, they show twice there. Run without --test to fix that.");
    return;
  }
  await rest.put(Routes.applicationCommands(clientId), { body: commands });
  console.log(`Registered ${commands.length} commands for every server: ${names}`);
  if (plan.clearGuildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, plan.clearGuildId), { body: [] });
    console.log("Cleared the old copies in GUILD_ID, so nothing shows twice.");
  }
  console.log("If they don't show up in Discord yet, press Ctrl+R.");
}

const missing = missingSettings(process.env, ["BOT_TOKEN", "CLIENT_ID"]);
if (missing.length > 0) {
  console.error(`Missing settings in .env: ${missing.join(", ")}`);
  process.exit(1);
}

let plan;
try {
  plan = deployPlan(process.argv.slice(2), process.env);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const commands = commandBodies(loadCommandData());
const rest = new REST({ version: "10" }).setToken(process.env.BOT_TOKEN);

register(rest, plan, commands).catch((error) => {
  console.error("Couldn't register the commands:", error);
  process.exit(1);
});
