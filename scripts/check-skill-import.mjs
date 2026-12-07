// A SKILL.md as skill packs write it becomes the fields of a new skill (SPEC-7b): frontmatter name
// and description (plain, quoted or folded), the text after it, a safe name. No desktop, no server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

globalThis.window = globalThis;
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const out = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/surfaces/nest/skill-library.ts`, formats: ["es"] },
} });
const { parseSkillMd, skillName } = await import(`data:text/javascript;base64,${Buffer.from(out[0].output.find(p => p.type === "chunk").code).toString("base64")}`);

assert.equal(skillName("Release Notes!"), "release-notes");
assert.equal(skillName("../../etc/passwd"), "etc-passwd", "nothing a path could abuse");
assert.equal(skillName("A\u00e7\u00e3o r\u00e1pida"), "acao-rapida");
assert.equal(skillName("x".repeat(70)).length, 64);

// Plain frontmatter, CRLF line ends, a heading for the title.
let s = parseSkillMd("---\r\nname: tdd\r\ndescription: Test-driven development. Use when building features.\r\n---\r\n\r\n# Test-driven development\r\n\r\n1. Red.\r\n");
assert.deepEqual(s, { name: "tdd", title: "Test-driven development", about: "Test-driven development. Use when building features.", content: "# Test-driven development\n\n1. Red." });

// A folded description over several lines, extra fields ignored, quotes removed.
s = parseSkillMd(`---
name: "lazy-mode"
description: >
  The smallest change that fully solves the task.
  Use on any coding task.
argument-hint: "[lite|full]"
license: MIT
---
Do less.
`);
assert.equal(s.name, "lazy-mode");
assert.equal(s.about, "The smallest change that fully solves the task. Use on any coding task.");
assert.equal(s.content, "Do less.");
assert.equal(s.title, "lazy-mode", "no heading: the name is the title");

// No frontmatter: the file name gives the name, the text stays whole.
s = parseSkillMd("# Commit messages\n\nWrite them short.", "Commit-Messages.md");
assert.deepEqual(s, { name: "commit-messages", title: "Commit messages", about: "", content: "# Commit messages\n\nWrite them short." });

// SKILL.md itself as the file name says nothing: the heading names it.
assert.equal(parseSkillMd("# Ship log\n", "SKILL.md").name, "ship-log");

console.log("check-skill-import: ok");
