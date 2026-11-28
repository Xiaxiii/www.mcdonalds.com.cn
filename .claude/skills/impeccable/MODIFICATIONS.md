# Modifications

Copied from https://github.com/pbakaus/impeccable, `.claude/skills/impeccable/`, version 4.11.1, commit 2fc5e1459efbbf06d92c7306517c286bf12490cf (tag `skill-v4.11.1`) (Apache-2.0; LICENSE and NOTICE.md from the repository root are included).

Changes in this copy:

- `scripts/` removed: the engine launcher (`impeccable`, `impeccable.cmd`), its checksum manifest and the live-mode browser scripts, `command-metadata.json` and `data/`. The launcher downloads and runs a prebuilt binary on first use.
- `SKILL.md`, Setup: step 1 replaced with instructions to work without the engine (Playwright stands in for `shot`); the "Launcher unavailable" paragraph removed.
- The project hooks (`.claude/settings.json`) and sub-agents (`.claude/agents/`) of the upstream repository are not included.

All files under `reference/` are unchanged.
