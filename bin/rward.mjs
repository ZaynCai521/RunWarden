#!/usr/bin/env node
const [command, ...args] = process.argv.slice(2);
if (command === "dashboard" && !args.length) {
  const { startDashboard } = await import("../dist/src/dashboard/server.js");
  const { url } = await startDashboard();
  console.log(`RunWarden Dashboard\nOpen ${url}\nPress Ctrl+C to stop.`);
} else {
  console.log("Usage: rward dashboard");
  if (command && command !== "--help" && command !== "-h") process.exitCode = 1;
}
