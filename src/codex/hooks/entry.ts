import { handleCodexHook, errorResponse, type HookResponse } from "./run.js";
import { parseCodexHookEvent, isRecord } from "./types.js";

function writeResponse(response: HookResponse | undefined): void {
  if (response !== undefined) {
    process.stdout.write(`${JSON.stringify(response)}\n`);
  }
}

async function readStdin(): Promise<string> {
  process.stdin.setEncoding("utf8");
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
  }
  return input;
}

async function main(): Promise<void> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readStdin()) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    process.stderr.write(`RunWarden received invalid hook JSON: ${detail}\n`);
    process.exitCode = 2;
    return;
  }

  const eventName = isRecord(raw) && typeof raw.hook_event_name === "string"
    ? raw.hook_event_name
    : undefined;

  try {
    const event = parseCodexHookEvent(raw);
    writeResponse(await handleCodexHook(event));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    process.stderr.write(`RunWarden hook error: ${detail}\n`);
    if (eventName === "PreToolUse") {
      writeResponse(errorResponse(error));
    }
  }
}

void main();
