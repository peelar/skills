// Every agent-tool reader. To support a new tool, add a file exporting { tool, name (shown on the page), detect(), read(window) } and list it here.
// detect() is quick: { tool, found, location, files (raw records), since (earliest record, YYYY-MM-DD) }.
// read() returns session records shaped like the others (see claude-code.mjs for the fields).
import * as claudeCode from "./claude-code.mjs";
import * as codex from "./codex.mjs";
import * as t3Code from "./t3-code.mjs";
import * as opencode from "./opencode.mjs";

export const READERS = [claudeCode, codex, t3Code, opencode];
