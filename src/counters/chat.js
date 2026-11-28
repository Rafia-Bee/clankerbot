// Watches chat for the trigger words of every /count counter, picked in /settings.
//   handleCounterMessage  adds to the sender's count on each counter once for every trigger word said, and reacts with those counters' emojis

const { getStore } = require("../store");
const { countersHit, reactionsFor } = require("./rules");

async function handleCounterMessage(message) {
  if (!message.inGuild() || message.author.bot || message.webhookId) return;
  const hit = countersHit(message.content, getStore().listCounters(message.guildId));
  if (hit.length === 0) return;
  for (const { counter, times } of hit) getStore().addToCount(counter.id, message.author.id, times);
  for (const emoji of reactionsFor(hit.map(({ counter }) => counter))) await message.react(emoji).catch(() => {});
}

module.exports = { handleCounterMessage };
