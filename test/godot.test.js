import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCase } from '../examples/case.js';
import { bake } from '../src/bake.js';

test(
  'Godot loads the real pack with its pivot, pixel scale and final animation cell',
  { skip: !process.env.GODOT_BIN },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'glb-godot-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    await copyFile('integrations/godot/orthographic_pack.gd', join(dir, 'reader.gd'));
    await writeFile(join(dir, 'project.godot'), 'config_version=5\n');
    await writeFile(join(dir, 'case.glb'), await makeCase());
    await bake(join(dir, 'case.glb'), join(dir, 'pack'), { clip: 0, frames: 3, pivot: [48, 71] });
    await writeFile(
      join(dir, 'test.gd'),
      `extends SceneTree
const Reader=preload("res://reader.gd")
func _initialize():
    var sprite=Sprite3D.new()
    var info=Reader.load_lit(ProjectSettings.globalize_path("res://pack"),sprite)
    if info.has("error"):
        print(info.error)
        quit(1)
        return
    var ok=sprite.offset==Vector2(0,23) and sprite.hframes==8 and sprite.vframes==3
    ok=ok and is_equal_approx(sprite.pixel_size,1.75*cos(deg_to_rad(35.0))/64.0)
    ok=ok and Reader.sample_pose(sprite,7,2) and sprite.frame==23
    ok=ok and not Reader.sample_pose(sprite,8,0) and sprite.frame==23
    if ok: print("GODOT_PACK_OK")
    sprite.free()
    quit(0 if ok else 1)
`,
    );
    const output = execFileSync(
      process.env.GODOT_BIN,
      ['--headless', '--rendering-driver', 'dummy', '--path', dir, '--script', 'res://test.gd', '--quit-after', '120'],
      { timeout: 30000, encoding: 'utf8' },
    );
    assert.match(output, /GODOT_PACK_OK/);
  },
);
