# DeepSeek Harness bridge (`dsh` source)

This folder is a small DeepSeek Harness host bundle. It feeds HachiPet's
fourth Hooks 3 source, `dsh`, from DSH's committed `session/event` feed.

It was built and tested on Windows against DSH 0.3.0-rc.4 and HachiPet v0.4.0
(the `feat/dsh-integration` branch). macOS is untested.

## Use

1. Build and start HachiPet from this branch (see `BUILD.md`).
2. In DSH's plugin manager, install this directory (`integrations/dsh`) as a
   local bundle. It inserts one host plugin, `hachipet-dsh`.
3. Right-click HachiPet → **陪我等 AI → DeepSeek Harness → 仅本次全部会话**.
   Receiving is off by default; this is the only consent offered for DSH and
   it lasts until HachiPet exits.

The bridge passes only the session id, turn number, event name and terminal
reason to `tools/hachipet_hook.py dsh`. It never passes prompts, messages,
tool arguments or paths. Subagent sessions are ignored.

## Current limits (prototype)

- Only **仅本次全部会话** is wired; the per-session pairing choices are hidden
  for DSH (`记住，只等我叫她`, `仅本次等我叫她`) because DSH has no counterpart yet.
- Only Windows was run. The macOS `Source.dsh` case is a static counterpart.
- `hookScript` and `python` can be overridden in the bundle config; empty
  values use the repo's `tools/hachipet_hook.py` and `python`/`python3`.

Run the bridge unit test with `node --test integrations/dsh/test.mjs`.
