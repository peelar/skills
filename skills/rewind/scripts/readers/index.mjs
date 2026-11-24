// Every agent-tool reader. To support a new tool, add a file exporting { tool, detect(), read(window) } that returns
// session records shaped like the others (see references/schema.md#session-record) and list it here.
import * as claudeCode from "./claude-code.mjs";
import * as codex from "./codex.mjs";
import * as t3Code from "./t3-code.mjs";
import * as opencode from "./opencode.mjs";

export const READERS = [claudeCode, codex, t3Code, opencode];
