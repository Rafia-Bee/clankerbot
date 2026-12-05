// Rules for joining and leaving servers, kept apart from Discord so they can be tested.
//   isDueToForget  whether a server the bot left long enough ago should have its data deleted
//   leftWhileOff   servers that have data saved but the bot isn't in any more, and aren't marked as left yet
//   backWhileOff   servers marked as left that the bot is in again
//   welcomeMessage what the bot posts when it joins a server

const FORGET_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function isDueToForget(leftAt, now) {
  return now - leftAt >= FORGET_AFTER_DAYS * DAY_MS;
}

function leftWhileOff({ known, present, left }) {
  const here = new Set(present);
  const marked = new Set(left);
  return known.filter((id) => !here.has(id) && !marked.has(id));
}

function backWhileOff({ present, left }) {
  const here = new Set(present);
  return left.filter((id) => here.has(id));
}

function welcomeMessage() {
  return [
    "Hi, I'm Clanker. Thanks for adding me.",
    "",
    "A server admin can set me up with **/settings**: pick the game server, the legion and the Guild, Trusted and Guest roles. Verification and /whois start working once those are set.",
    "",
    "Tickets, counters, voice hubs and polls work straight away. Drag my role above the roles I should give out.",
  ].join("\n");
}

module.exports = { FORGET_AFTER_DAYS, isDueToForget, leftWhileOff, backWhileOff, welcomeMessage };
