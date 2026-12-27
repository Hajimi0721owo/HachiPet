# DeepSeek Harness bridge (`dsh` source)

This folder is a small DeepSeek Harness host bundle. It feeds HachiPet's
fourth Hooks 3 source, `dsh`, from DSH's committed `session/event` feed.

It was built and tested on Windows against DSH 0.3.0-rc.4 and HachiPet v0.4.0
(the `feat/dsh-integration` branch). The engine floor is DSH 0.2.2-rc.1;
Linux pairing and the 45-second waiting state were verified on DSH
0.2.2-rc.1. macOS is untested.

## Use

1. Build and start HachiPet from this branch (see `BUILD.md`).
2. In DSH's plugin manager, install this directory (`integrations/dsh`) as a
   local bundle. It inserts one host plugin, `hachipet-dsh`, and registers the
   `hachipet-dsh` runtime skill for pairing commands. If DSH copies the bundle
   into its profile, point the plugin's `hookScript` config at the HachiPet
   `tools/hachipet_hook.py` (or make `<profile>/tools` point to it); an empty
   `hookScript` assumes the bundle runs inside the HachiPet checkout.
3. Right-click HachiPet → **陪我等 AI → DeepSeek Harness** and pick a consent:
   - **记住，只等我叫她**: HachiPet remembers that DSH may be called. Later,
     in a main DSH session, say **哈基米，陪我干活** (or **只陪这个会话**);
     the `hachipet-dsh` skill runs the two pairing commands. After pairing,
     HachiPet follows that session and the other sessions stay quiet.
   - **仅本次等我叫她** / **仅本次全部会话**: one-run choices, same meanings as
     for the other sources.
   Receiving is off by default in all cases.

The skill is registered by the host plugin, so no project skill files or
global `AGENTS.md` edits are needed.

## Permissions for pairing on Windows

DSH's Windows `workspace-write` (「工作区内修改」) and `read-only` sandboxes block
the hook from opening HachiPet's `Local\HachiPet.Hooks3.dsh` named memory
mapping. The pairing command then prints only `unconfirmed` — there is no
`HACHI3-...` receipt. Switch that DSH session to **完全权限**
(`danger-full-access`) before saying 「哈基米，陪我干活」 (or running `status` /
`unbind`).

Only the explicit pairing command is affected: ordinary session tracking comes
from the host plugin's `session/event` feed, and an already-bound session stays
bound if the permission is narrowed later.

## Waiting behavior

HachiPet treats a source as working only while hook events keep arriving.
After 12 seconds without progress it hides the working state; the cat sits
about six seconds later and resumes when a later event arrives. The DSH
bridge deliberately adds no private heartbeat, matching the Codex and Claude
Code sources. A long silent shell tool (for example, `sleep 180`) therefore
pauses the cat until the next session event.

## What crosses the boundary

- Normal turn traffic: only the session id, turn number, event name and
  terminal reason. Prompts, messages, tool arguments and paths are not sent.
- Pairing: only when a shell tool call matches HachiPet's exact hook invocation
  shape (the configured script, `-I -S -B`, a pairing verb and `dsh`) does the
  plugin additionally pass its call id, tool name, command, cwd and the
  `HACHI3-<32 hex>` receipt to the local `tools/hachipet_hook.py dsh` process.
  No other result text is forwarded. It uses DSH's committed event time so a
  queued P child cannot make the P/I/C ordering fail. Nothing is sent to the
  page or to a log; subagent sessions are ignored.

## Current limits

- Only Windows was run in the real DSH client. The macOS and Linux `Source.dsh`
  paths are static counterparts in this branch.
- `hookScript` and `python` can be overridden in the bundle config; empty
  values use the repo's `tools/hachipet_hook.py` and `python`/`python3`.
  A Python override should be `python`/`python3` or a real interpreter path as
  reported by `sys.executable`, not the Windows `py` launcher. On Windows the
  path must not contain spaces (the skill emits a single foreground command).
- DSH's `session/event` marks subagent sessions; they are skipped. If a plugin
  reload happens mid-turn, that turn has no `turn/start` until the next turn.

Run the bridge unit test with `node --test integrations/dsh/test.mjs`.
Run the HachiPet receiver suite with `python tools/test_hooks.py cs build/hook-test.exe`
after building `build/hook-test.exe` as described in `BUILD.md`.
