// Tests for what happens when the bot joins or leaves a server: remembering when it left and forgetting that server's data later.
const test = require("node:test");
const assert = require("node:assert/strict");
const { openStore } = require("../src/store");
const { FORGET_AFTER_DAYS, isDueToForget, leftWhileOff, backWhileOff, welcomeMessage } = require("../src/guilds/rules");

const DAY_MS = 24 * 60 * 60 * 1000;

let store;
test.beforeEach(() => {
  store = openStore(":memory:");
});

function fillServer(guildId) {
  store.setServerSetting(guildId, "LEGION", "Entropy", "admin");
  store.saveVerification({ guildId, discordId: "100", charName: "KFC", characterId: "abc=", confirmed: true });
  const counter = store.createCounter(guildId, "Deaths");
  store.addToCount(counter.id, "100");
  const { panelId, typeIds } = store.createPanel({
    guildId,
    channelId: `${guildId}0`,
    title: "Tickets",
    description: "Pick one",
    colour: 0,
    image: null,
    types: [
      {
        label: "Apply",
        slug: "apply",
        emoji: null,
        style: "primary",
        nameSchema: "{type}-{number}",
        openCategoryId: "10",
        closedCategoryId: "11",
        staffRoleIds: ["20"],
        openLimit: 1,
        deleteAfterDays: 7,
        messages: [{ kind: "text", content: "Hi" }],
      },
    ],
  });
  store.createTicket({ guildId, channelId: `${guildId}1`, typeId: typeIds[0], openerId: "100", number: 1 });
  store.saveDraft("100", guildId, { step: 1 });
  store.addHub(guildId, `${guildId}2`);
  store.addTempChannel({ guildId, channelId: `${guildId}3`, ownerId: "100", hubId: `${guildId}2` });
  store.setHideGifs({ guildId, channelId: `${guildId}4`, timerMs: 0, endsAt: Date.now() + DAY_MS, userId: "100" });
  return { panelId, counterId: counter.id };
}

test("forgetting a server removes its settings, members, counters, tickets, voice hubs and GIF hiding, and nothing else", () => {
  const kept = fillServer("1");
  const gone = fillServer("2");
  store.markGuildLeft("2", 5);

  store.forgetGuild("2");

  assert.deepEqual(store.getServerSettings("2"), {});
  assert.equal(store.getVerification("2", "100"), undefined);
  assert.deepEqual(store.listCounters("2"), []);
  assert.equal(store.getCount(gone.counterId, "100"), 0);
  assert.deepEqual(store.listPanels("2"), []);
  assert.equal(store.getTicketByChannel("21"), undefined);
  assert.equal(store.getDraft("100", "2"), null);
  assert.equal(store.isHub("22"), false);
  assert.equal(store.isTempChannel("23"), false);
  assert.equal(store.getHideGifs("24"), null);
  assert.deepEqual(store.listLeftGuilds(), []);

  assert.equal(store.getServerSettings("1").LEGION, "Entropy");
  assert.equal(store.getVerification("1", "100").char_name, "KFC");
  assert.equal(store.getCount(kept.counterId, "100"), 1);
  assert.equal(store.listPanels("1").length, 1);
  assert.ok(store.getTicketByChannel("11"));
  assert.ok(store.getDraft("100", "1"));
  assert.equal(store.isHub("12"), true);
  assert.equal(store.isTempChannel("13"), true);
  assert.ok(store.getHideGifs("14"));
});

test("leaving is remembered from the first time, and coming back clears it", () => {
  store.markGuildLeft("2", 5);
  store.markGuildLeft("2", 9);
  assert.deepEqual(store.listLeftGuilds(), [{ guildId: "2", leftAt: 5 }]);
  assert.equal(store.markGuildBack("2"), true);
  assert.equal(store.markGuildBack("2"), false);
  assert.deepEqual(store.listLeftGuilds(), []);
});

test("lists every server that has anything saved", () => {
  fillServer("1");
  store.setServerSetting("3", "LEGION", "Other", "admin");
  store.addHub("4", "40");
  assert.deepEqual(store.knownGuildIds().sort(), ["1", "3", "4"]);
});

test("a server is forgotten 30 days after the bot left", () => {
  assert.equal(FORGET_AFTER_DAYS, 30);
  assert.equal(isDueToForget(0, 30 * DAY_MS - 1), false);
  assert.equal(isDueToForget(0, 30 * DAY_MS), true);
});

test("servers left or rejoined while the bot was off are spotted on startup", () => {
  const known = ["1", "2", "3"];
  const present = ["1", "4"];
  assert.deepEqual(leftWhileOff({ known, present, left: ["3"] }), ["2"]);
  assert.deepEqual(backWhileOff({ present, left: ["3", "4"] }), ["4"]);
});

test("the welcome message points to /settings and says what needs setting up", () => {
  const text = welcomeMessage();
  assert.match(text, /\/settings/);
  assert.match(text, /game server/);
  assert.doesNotMatch(text, /—/);
});
