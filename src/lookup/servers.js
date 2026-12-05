// Every AION 2 game server, as listed by the official site (aion2.plaync.com/en-us/api/gameinfo/servers), and how
// each lookup site names it. Each server belongs to one region and one faction.
//   serverById      a server from its number (as a number or text), or null
//   serversIn       the servers of one region and faction, in the official order
//   serverLabel     a server's name with its region and faction, like "Israphel, Europe (Asmodian)"
//   aion2indexPath  the region and server part of an aion2index address, like "eu/israphel"
//   shugoPath       the region and server part of a shugo.gg address, like "global/eu-israphel"
//   findServers     up to 25 servers whose label has every typed word, for suggestions while typing

const REGIONS = { eu: "Europe", nae: "NA East", as: "Asia", la: "Latin America" };
const FACTIONS = ["Elyos", "Asmodian"];
const MAX_SUGGESTIONS = 25;

const SERVERS = [
  [1301, "Siel", "eu", "Elyos"],
  [1302, "Nezekan", "eu", "Elyos"],
  [1303, "Vaizel", "eu", "Elyos"],
  [1304, "Kaisinel", "eu", "Elyos"],
  [1305, "Yustiel", "eu", "Elyos"],
  [1306, "Ariel", "eu", "Elyos"],
  [1307, "Fregion", "eu", "Elyos"],
  [1308, "Meslamtaeda", "eu", "Elyos"],
  [1309, "Hithanya", "eu", "Elyos"],
  [1310, "Nania", "eu", "Elyos"],
  [1311, "Tahavatha", "eu", "Elyos"],
  [1312, "Luteros", "eu", "Elyos"],
  [1313, "Phernos", "eu", "Elyos"],
  [1314, "Daminu", "eu", "Elyos"],
  [1315, "Kasaka", "eu", "Elyos"],
  [1316, "Bakarma", "eu", "Elyos"],
  [1317, "Tsenka", "eu", "Elyos"],
  [1318, "Kochi", "eu", "Elyos"],
  [1319, "Ishtar", "eu", "Elyos"],
  [1320, "Tiamat", "eu", "Elyos"],
  [1321, "Gauss", "eu", "Elyos"],
  [1322, "Lamuatan", "eu", "Elyos"],
  [1323, "Nathara", "eu", "Elyos"],
  [2301, "Israphel", "eu", "Asmodian"],
  [2302, "Zikel", "eu", "Asmodian"],
  [2303, "Triniel", "eu", "Asmodian"],
  [2304, "Lumiel", "eu", "Asmodian"],
  [2305, "Marchutan", "eu", "Asmodian"],
  [2306, "Azphel", "eu", "Asmodian"],
  [2307, "Ereshkigal", "eu", "Asmodian"],
  [2308, "Beritra", "eu", "Asmodian"],
  [2309, "Nemon", "eu", "Asmodian"],
  [2310, "Hadala", "eu", "Asmodian"],
  [2311, "Ludra", "eu", "Asmodian"],
  [2312, "Ulgorn", "eu", "Asmodian"],
  [2313, "Munin", "eu", "Asmodian"],
  [2314, "Odar", "eu", "Asmodian"],
  [2315, "Zemurru", "eu", "Asmodian"],
  [2316, "Kromede", "eu", "Asmodian"],
  [2317, "Quai", "eu", "Asmodian"],
  [2318, "Baba", "eu", "Asmodian"],
  [2319, "Fafnir", "eu", "Asmodian"],
  [2320, "Indnath", "eu", "Asmodian"],
  [2321, "Agnita", "eu", "Asmodian"],
  [2322, "Atiel", "eu", "Asmodian"],
  [2323, "Tassin", "eu", "Asmodian"],
  [1101, "Siel", "nae", "Elyos"],
  [1102, "Nezekan", "nae", "Elyos"],
  [1103, "Vaizel", "nae", "Elyos"],
  [1104, "Kaisinel", "nae", "Elyos"],
  [1105, "Yustiel", "nae", "Elyos"],
  [1106, "Ariel", "nae", "Elyos"],
  [1107, "Fregion", "nae", "Elyos"],
  [1108, "Meslamtaeda", "nae", "Elyos"],
  [1109, "Hithanya", "nae", "Elyos"],
  [2101, "Israphel", "nae", "Asmodian"],
  [2102, "Zikel", "nae", "Asmodian"],
  [2103, "Triniel", "nae", "Asmodian"],
  [2104, "Lumiel", "nae", "Asmodian"],
  [2105, "Marchutan", "nae", "Asmodian"],
  [2106, "Azphel", "nae", "Asmodian"],
  [2107, "Ereshkigal", "nae", "Asmodian"],
  [2108, "Beritra", "nae", "Asmodian"],
  [2109, "Nemon", "nae", "Asmodian"],
  [1501, "Siel", "as", "Elyos"],
  [1502, "Nezekan", "as", "Elyos"],
  [1503, "Vaizel", "as", "Elyos"],
  [1504, "Kaisinel", "as", "Elyos"],
  [1505, "Yustiel", "as", "Elyos"],
  [1506, "Ariel", "as", "Elyos"],
  [1507, "Fregion", "as", "Elyos"],
  [1508, "Meslamtaeda", "as", "Elyos"],
  [1509, "Hithanya", "as", "Elyos"],
  [1510, "Nania", "as", "Elyos"],
  [2501, "Israphel", "as", "Asmodian"],
  [2502, "Zikel", "as", "Asmodian"],
  [2503, "Triniel", "as", "Asmodian"],
  [2504, "Lumiel", "as", "Asmodian"],
  [2505, "Marchutan", "as", "Asmodian"],
  [2506, "Azphel", "as", "Asmodian"],
  [2507, "Ereshkigal", "as", "Asmodian"],
  [2508, "Beritra", "as", "Asmodian"],
  [2509, "Nemon", "as", "Asmodian"],
  [2510, "Hadala", "as", "Asmodian"],
  [1401, "Siel", "la", "Elyos"],
  [1402, "Nezekan", "la", "Elyos"],
  [1403, "Vaizel", "la", "Elyos"],
  [1404, "Kaisinel", "la", "Elyos"],
  [1405, "Yustiel", "la", "Elyos"],
  [1406, "Ariel", "la", "Elyos"],
  [2401, "Israphel", "la", "Asmodian"],
  [2402, "Zikel", "la", "Asmodian"],
  [2403, "Triniel", "la", "Asmodian"],
  [2404, "Lumiel", "la", "Asmodian"],
  [2405, "Marchutan", "la", "Asmodian"],
  [2406, "Azphel", "la", "Asmodian"],
].map(([id, name, region, faction]) => ({ id, name, region, faction }));

const byId = new Map(SERVERS.map((server) => [server.id, server]));

function serverById(id) {
  return byId.get(Number(id)) ?? null;
}

function serversIn(region, faction) {
  return SERVERS.filter((server) => server.region === region && server.faction === faction);
}

function serverLabel(server) {
  return `${server.name}, ${REGIONS[server.region]} (${server.faction})`;
}

function aion2indexPath(server) {
  return `${server.region}/${server.name.toLowerCase()}`;
}

function shugoPath(server) {
  return `global/${server.region}-${server.name.toLowerCase()}`;
}

function findServers(typed) {
  const words = String(typed ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return SERVERS.filter((server) => {
    const label = serverLabel(server).toLowerCase();
    return words.every((word) => label.includes(word));
  }).slice(0, MAX_SUGGESTIONS);
}

module.exports = {
  REGIONS,
  FACTIONS,
  SERVERS,
  serverById,
  serversIn,
  serverLabel,
  aion2indexPath,
  shugoPath,
  findServers,
};
