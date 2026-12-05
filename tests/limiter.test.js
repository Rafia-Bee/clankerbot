// Tests for the queue that spaces out requests to a lookup site.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createLimiter } = require("../src/lookup/limiter");

const job = (log, name) => async () => {
  log.push(name);
  return name;
};

test("runs one request at a time, in order, with the gap between them", async () => {
  const limiter = createLimiter(() => 20);
  const log = [];
  const started = Date.now();
  const results = await Promise.all([limiter.run(job(log, "a")), limiter.run(job(log, "b")), limiter.run(job(log, "c"))]);
  assert.deepEqual(results, ["a", "b", "c"]);
  assert.deepEqual(log, ["a", "b", "c"]);
  assert.ok(Date.now() - started >= 35, "two gaps were waited");
});

test("a request someone is waiting on goes ahead of background ones that haven't started", async () => {
  const limiter = createLimiter(() => 20);
  const log = [];
  const all = [
    limiter.run(job(log, "recheck 1"), { background: true }),
    limiter.run(job(log, "recheck 2"), { background: true }),
    limiter.run(job(log, "recheck 3"), { background: true }),
  ];
  await new Promise((resolve) => setTimeout(resolve, 5));
  all.push(limiter.run(job(log, "verify")));
  await Promise.all(all);
  assert.deepEqual(log, ["recheck 1", "verify", "recheck 2", "recheck 3"]);
});

test("a failed request is passed back and the queue keeps going", async () => {
  const limiter = createLimiter(() => 0);
  const failed = limiter.run(async () => {
    throw new Error("boom");
  });
  const next = limiter.run(async () => "ok");
  await assert.rejects(failed, /boom/);
  assert.equal(await next, "ok");
});

test("pausing and resetting", () => {
  const limiter = createLimiter(() => 0);
  assert.equal(limiter.isPaused(), false);
  limiter.pause(60_000);
  assert.equal(limiter.isPaused(), true);
  limiter.reset();
  assert.equal(limiter.isPaused(), false);
});
