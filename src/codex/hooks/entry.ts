import { parseHookEvent } from "../../hooks/types.js";
import { runEntry } from "../../hooks/entry.js";
import { handleCodexHook } from "./run.js";

void runEntry((raw) => handleCodexHook(parseHookEvent(raw)));
