// The /whois command: looks an AION 2 character up on the server's game server and posts their details in the channel.
//   execute  looks the name up and posts the reply, or asks for a game server to be picked in /settings first

const { SlashCommandBuilder, MessageFlags } = require("discord.js");
const { lookupCharacter } = require("../lookup/lookup");
const { getLookupConfig } = require("../lookup/config");
const { getVerifyConfig } = require("../verify/config");
const { whoisReply } = require("../whois");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("whois")
    .setDescription("Look up an AION 2 character")
    .addStringOption((option) =>
      option
        .setName("name")
        .setDescription("The character's name")
        .setRequired(true)
        .setMaxLength(64)
    ),
  async execute(interaction) {
    const name = interaction.options.getString("name").trim();
    const server = interaction.guildId ? getVerifyConfig(interaction.guildId).gameServer : null;
    if (!server) {
      return interaction.reply({
        content: "A server admin needs to pick the game server in /settings first.",
        flags: MessageFlags.Ephemeral,
      });
    }
    await interaction.deferReply();
    const { maxNameLength } = getLookupConfig();
    const result = await lookupCharacter(name, server);
    if (result.status === "unavailable") console.warn(`/whois ${name} in ${interaction.guild.name}: every site failed (${result.reason})`);
    return interaction.editReply({
      ...whoisReply(result, { name, serverName: server.name, maxNameLength }),
      allowedMentions: { parse: [] },
    });
  },
};
