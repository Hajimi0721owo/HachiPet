"""Run from android after the no-art build. No emulator or signing required."""
import json
import runpy
from pathlib import Path
import subprocess
import tempfile
import zipfile

with zipfile.ZipFile("build/preview-unsigned.apk") as apk:
    assert apk.testzip() is None
    assert not any(name.endswith((".png", ".jpg", ".bin", ".m4a", ".zip", ".p12"))
                   for name in apk.namelist())
    assert json.loads(apk.read("assets/skins.json")) == [None] * 4
    scripts = [apk.read("assets/" + name + ".js") for name in ("original", "play", "screen")]
    assert apk.read("classes.dex").startswith(b"dex")
with tempfile.TemporaryDirectory(dir="build") as tmp:
    # An incomplete opt-in skin must not silently produce an invisible pet.
    folder = Path(tmp) / "anime"
    folder.mkdir()
    (folder / "art.json").write_text('{"images":["sit"]}', encoding="utf8")
    try:
        runpy.run_path("build.py")["resources"](Path(tmp))
    except ValueError:
        pass
    else:
        raise AssertionError("Incomplete skin accepted")
    test = Path(tmp) / "check.cjs"
    test.write_bytes(b"""
const assert = require('node:assert/strict');
const Host = {skins:()=> '[null,null,null,null]',ready(){},hits(){}};
const stub = {cloneNode(){return this},replaceWith(){},getContext(){return null}};
const document = {querySelector:()=>stub};
const addEventListener = ()=>{},cancelAnimationFrame=()=>{},requestAnimationFrame=()=>1;
""" + b"\n".join(scripts) + b"""
assert.equal(scene,undefined);
pause(true);pause(false);
const pet=new Scene(360,800,2);
pet.down(false,pet.b.F.x,pet.h-60);
pet.move(pet.b.F.x-100,pet.h-300);
pet.up();
for(let i=0;i<500;i++)pet.step(.01);
assert.equal(pet.frame().key,'custom');
assert(pet.frame().hit.every(Number.isFinite));
assert.equal(pet.b.F.y,pet.h);
assert.equal(pet.actions.length,0);
console.log('PASS no artwork, idle host, custom image geometry and release');
""")
    subprocess.run(["node", test], check=True)
