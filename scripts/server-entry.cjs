// The web container's entry: Next's standalone server.js, with a shutdown that drops no requests.
//
// Coolify replaces the web container on every deploy: the new one starts, turns healthy, and the old one gets
// SIGTERM. Traefik keeps sending the old one traffic until it stops running or Docker calls it unhealthy. Next's
// own SIGTERM handler closes the listening socket at once, so for that whole time every request that needs a new
// connection is refused (a 502), while Traefik's pooled connections keep the process alive until Docker kills it
// 30 s later.
//
// So on SIGTERM this keeps serving and drains instead:
//   1. Every response says `Connection: close`, so Traefik's pooled connections end one by one.
//   2. /api/health answers 503 to Docker's probe (only from 127.0.0.1), so Docker marks the container unhealthy
//      after the probe's retries and Traefik takes it out of routing.
//   3. Once the probe has failed that many times, Traefik has had a moment to apply it, and no proxied request
//      has come in for a short while, Next's own shutdown runs: it closes the server and waits for `after()` work.
// A cap keeps the whole drain well inside Docker's 30 s stop timeout. A second SIGTERM, or SIGINT, skips the drain.

"use strict";

const http = require("node:http");

const number = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

// Docker's probe must fail this many times in a row before the container is unhealthy (Coolify's health retries).
const HEALTH_FAILURES = number("SHUTDOWN_HEALTH_FAILURES", 3);
// After that, how long Traefik gets to notice (its provider applies changes at most every 2 s).
const SETTLE_MS = number("SHUTDOWN_SETTLE_MS", 3000);
// How long without a proxied request before the traffic is taken to have moved to the new container.
const QUIET_MS = number("SHUTDOWN_QUIET_MS", 2000);
// The longest the drain may take; Next's shutdown gets the rest of Docker's 30 s.
const MAX_DRAIN_MS = number("SHUTDOWN_MAX_DRAIN_MS", 20000);
// How long Next's shutdown may take before the process exits anyway.
const FINAL_GRACE_MS = number("SHUTDOWN_FINAL_GRACE_MS", 5000);

const HEALTH_PATH = "/api/health";
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

const log = (message) => console.log(`[shutdown] ${message}`);

let server = null;
let draining = false;
let drainStartedAt = 0;
let failedProbes = 0;
let failuresReachedAt = 0;
let lastProxiedAt = 0;
let inflight = 0;
let finishing = false;

// Wrap the request handler of the server Next creates (start-server.js calls http.createServer(requestListener)).
const createServer = http.createServer;
http.createServer = function createDrainingServer(...args) {
  http.createServer = createServer;
  const index = args.findIndex((arg) => typeof arg === "function");
  if (index !== -1) {
    const handle = args[index];
    args[index] = function drainingRequestListener(req, res) {
      const fromProbe = LOOPBACK.has(req.socket.remoteAddress ?? "");
      if (draining) {
        res.setHeader("connection", "close");
        const path = (req.url ?? "").split("?")[0];
        // Only Docker's probe is told the container is going: an uptime monitor calling /api/health through the
        // proxy is served as usual.
        if (fromProbe && path === HEALTH_PATH) {
          if (++failedProbes === HEALTH_FAILURES) {
            failuresReachedAt = Date.now();
            log(`health probe failed ${failedProbes} times; Docker now reports the container unhealthy`);
          }
          res.writeHead(503, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify({ ok: false, draining: true }));
          return;
        }
        if (!fromProbe) lastProxiedAt = Date.now();
      }
      inflight += 1;
      res.once("close", () => {
        inflight -= 1;
      });
      return handle.call(this, req, res);
    };
  }
  server = createServer.apply(this, args);
  return server;
};

// Hold back the SIGTERM and SIGINT handlers Next registers once it is ready, and run them when the drain ends.
const deferred = { SIGTERM: [], SIGINT: [] };
for (const method of ["on", "addListener"]) {
  const original = process[method];
  process[method] = function deferSignalListener(event, listener) {
    if ((event === "SIGTERM" || event === "SIGINT") && !listener.__todokuDrain) {
      deferred[event].push(listener);
      return process;
    }
    return original.call(this, event, listener);
  };
}

function finish(signal) {
  if (finishing) return;
  finishing = true;
  const listeners = deferred[signal].length ? deferred[signal] : deferred.SIGTERM;
  log(`${signal}: running Next's shutdown after ${draining ? Date.now() - drainStartedAt : 0} ms of draining`);
  setTimeout(() => {
    log("Next's shutdown took too long; exiting");
    process.exit(0);
  }, FINAL_GRACE_MS).unref();
  if (listeners.length) {
    for (const listener of listeners) listener(signal);
  } else if (server) {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
  } else {
    process.exit(0);
  }
}

function drained(now) {
  if (now - drainStartedAt >= MAX_DRAIN_MS) return true;
  if (failedProbes < HEALTH_FAILURES || now - failuresReachedAt < SETTLE_MS) return false;
  return inflight === 0 && now - Math.max(lastProxiedAt, failuresReachedAt) >= QUIET_MS;
}

function onSigterm() {
  if (draining || !server) return finish("SIGTERM");
  draining = true;
  drainStartedAt = Date.now();
  lastProxiedAt = drainStartedAt;
  log("SIGTERM: draining; still serving, closing each connection after its response, /api/health now 503");
  // Idle pooled connections are left alone: closing one just as Traefik reuses it would reset that request.
  // Each one closes after its next response instead.
  const timer = setInterval(() => {
    if (!drained(Date.now())) return;
    clearInterval(timer);
    finish("SIGTERM");
  }, 250);
}
onSigterm.__todokuDrain = true;

function onSigint() {
  finish("SIGINT");
}
onSigint.__todokuDrain = true;

process.on("SIGTERM", onSigterm);
process.on("SIGINT", onSigint);

require("./server.js");
