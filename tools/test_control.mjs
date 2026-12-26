// Replay the native receiver output through the actual brain, without audio or a browser.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
const { Brain } = await load('brain.js');
const source = { codex: 'Codex', claude: 'Claude Code', ant: 'Antigravity' }[process.argv[2]];
const story = JSON.parse(readFileSync(0, 'utf8'));
const bubbles = [], voices = [], starts = [];
const brain = new Brain({ bubble: title => bubbles.push(title), say: name => voices.push(name) });
// Drive Brain.step so that its cooldown, visibility and six-second delay
// advance with the same fake clock. No external rendering or audio.
const body = { mode: 'sit', planted: true, dim: { nat: 300 }, F: { x: 100 },
  wall: () => 100, startGrow: () => false };
brain.wander = 1e9;
for (const [index, step] of story.entries()) {
  if (step.all) brain.stopAgents();
  if (step.removed) brain.stopAgents(step.removed);
  brain.agents(step.rows, 1800000000 + step.at);
  const ticks = ((story[index + 1]?.at ?? step.at + 10) - step.at) * 10;
  for (let i = 0; i < ticks; ++i) {
    const wasStanding = brain.last !== null;
    brain.step(.1, body, { on: false }, 0);
    if (!wasStanding && brain.last !== null) starts.push(step.at + i / 10);
  }
}
assert.deepEqual(starts, [154, 217]);
assert.deepEqual(bubbles, [source + ' 干完啦！']);
assert.deepEqual(voices, []);
assert.equal(brain.runs.size, 0);
assert.ok(!brain.batch && !brain.news && brain.last === null);
console.log('OK', source, 'page: only two selected starts, exactly one valid report, no ghost voice');
