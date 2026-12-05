// Tests for where deploy-commands.js registers the slash commands, and how each command is sent to Discord.
const test = require("node:test");
const assert = require("node:assert/strict");
const { commandBodies, deployPlan } = require("../src/deploy");

test("by default commands go to every server, and the old copies in GUILD_ID are cleared", () => {
  assert.deepEqual(deployPlan([], { GUILD_ID: "1" }), { target: "global", clearGuildId: "1" });
  assert.deepEqual(deployPlan([], {}), { target: "global", clearGuildId: null });
});

test("--test registers in GUILD_ID only, and needs it", () => {
  assert.deepEqual(deployPlan(["--test"], { GUILD_ID: " 1 " }), { target: "guild", guildId: "1" });
  assert.throws(() => deployPlan(["--test"], {}), /GUILD_ID/);
  assert.throws(() => deployPlan(["--tset"], {}), /--tset/);
});

test("commands can only be used inside servers", () => {
  const [body] = commandBodies([{ name: "whois", description: "Look up" }]);
  assert.equal(body.name, "whois");
  assert.deepEqual(body.contexts, [0]);
  assert.deepEqual(body.integration_types, [0]);
});
