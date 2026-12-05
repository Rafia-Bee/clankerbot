// Spaces out requests to a lookup site so the bot stays under its rate limit.
// Requests someone is waiting on (Verify, /whois) go ahead of background ones (a /recheck of everyone).
//   createLimiter  makes a queue that runs one request at a time with a gap between them, and can be paused

function createLimiter(getGapMs) {
  const waiting = { now: [], background: [] };
  let working = false;
  let nextRequestAt = 0;
  let pausedUntil = 0;

  async function work() {
    if (working) return;
    working = true;
    while (waiting.now.length || waiting.background.length) {
      const wait = nextRequestAt - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      const request = waiting.now.shift() ?? waiting.background.shift();
      try {
        request.resolve(await request.fn());
      } catch (error) {
        request.reject(error);
      } finally {
        nextRequestAt = Date.now() + getGapMs();
      }
    }
    working = false;
  }

  return {
    isPaused: () => Date.now() < pausedUntil,
    pause(ms) {
      pausedUntil = Math.max(pausedUntil, Date.now() + ms);
    },
    reset() {
      nextRequestAt = 0;
      pausedUntil = 0;
    },
    run(fn, { background = false } = {}) {
      return new Promise((resolve, reject) => {
        waiting[background ? "background" : "now"].push({ fn, resolve, reject });
        work();
      });
    },
  };
}

module.exports = { createLimiter };
