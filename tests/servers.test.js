// Tests for the list of AION 2 game servers and how each lookup site names them.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  SERVERS,
  REGIONS,
  serverById,
  serversIn,
  serverLabel,
  aion2indexPath,
  shugoPath,
  findServers,
} = require("../src/lookup/servers");

test("every region has servers for both factions, 96 in all", () => {
  assert.equal(SERVERS.length, 96);
  assert.deepEqual(Object.keys(REGIONS), ["eu", "nae", "as", "la"]);
  for (const region of Object.keys(REGIONS)) {
    assert.ok(serversIn(region, "Elyos").length > 0);
    assert.ok(serversIn(region, "Asmodian").length > 0);
    assert.ok(serversIn(region, "Elyos").length <= 25, "fits in one Discord list");
  }
  assert.equal(serversIn("eu", "Asmodian").length, 23);
});

test("server numbers are unique and say the faction: 1xxx Elyos, 2xxx Asmodian", () => {
  assert.equal(new Set(SERVERS.map((s) => s.id)).size, SERVERS.length);
  for (const server of SERVERS) {
    assert.equal(server.faction, String(server.id)[0] === "1" ? "Elyos" : "Asmodian");
    assert.match(server.name, /^[A-Z][a-z]+$/);
  }
});

test("finds a server by its number, as a number or text", () => {
  assert.deepEqual(serverById(2301), { id: 2301, name: "Israphel", region: "eu", faction: "Asmodian" });
  assert.equal(serverById("1101").name, "Siel");
  assert.equal(serverById("1101").region, "nae");
  assert.equal(serverById(9999), null);
  assert.equal(serverById(undefined), null);
});

test("each site's address for a server", () => {
  assert.equal(aion2indexPath(serverById(2301)), "eu/israphel");
  assert.equal(shugoPath(serverById(2301)), "global/eu-israphel");
  assert.equal(aion2indexPath(serverById(1101)), "nae/siel");
  assert.equal(shugoPath(serverById(1101)), "global/nae-siel");
});

test("a server's label names it, its region and its faction", () => {
  assert.equal(serverLabel(serverById(2301)), "Israphel, Europe (Asmodian)");
  assert.equal(serverLabel(serverById(1101)), "Siel, NA East (Elyos)");
});

test("searching servers by what was typed, for the /settings suggestions", () => {
  assert.deepEqual(
    findServers("israphel").map((s) => s.id),
    [2301, 2101, 2501, 2401]
  );
  assert.deepEqual(findServers("siel eu").map((s) => s.id), [1301]);
  assert.deepEqual(findServers("asia elyos").length, 10);
  assert.equal(findServers("").length, 25);
});
