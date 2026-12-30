import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCase } from '../examples/case.js';
import { bake } from '../src/bake.js';
import { deliver } from '../src/deliver.js';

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
    await bake(
      join(dir, 'case.glb'),
      join(dir, 'keys'),
      {
        clip: 0,
        sockets: [{ name: 'handle', node: 'lid', offset: [0, 0.21, 0.36] }],
        pivot: [48, 71],
        poses: [
          { at: 0, holdMs: 90 },
          { at: 0.75, holdMs: 180 },
          { at: 0.25, holdMs: 130 },
        ],
      },
      { keepRig: true },
    );
    await deliver(join(dir, 'keys'), join(dir, 'runtime'));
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
    ok=ok and Reader.sample_time(sprite,info,7,1.0) and sprite.frame==23
    info=Reader.load_lit(ProjectSettings.globalize_path("res://keys"),sprite)
    ok=ok and Reader.sample_time(sprite,info,2,0.089) and sprite.frame==2
    ok=ok and Reader.sample_time(sprite,info,2,0.09) and sprite.frame==10
    ok=ok and Reader.sample_time(sprite,info,2,0.269) and sprite.frame==10
    ok=ok and Reader.sample_time(sprite,info,2,0.27) and sprite.frame==18
    ok=ok and Reader.sample_time(sprite,info,2,2.0) and sprite.frame==18
    var pos=Reader.socket_local(sprite,info,"handle")
    ok=ok and pos is Vector3 and not Reader.socket_local(sprite,info,"missing")
    info=Reader.load_lit(ProjectSettings.globalize_path("res://runtime"),sprite)
    ok=ok and not info.has("plan") and Reader.sample_time(sprite,info,2,0.27) and sprite.frame==18
    ok=ok and Reader.socket_local(sprite,info,"handle").is_equal_approx(pos)
    var raw=info.sockets[18].handle
    ok=ok and pos.is_equal_approx(Vector3((raw[0]-48)*sprite.pixel_size,(71-raw[1])*sprite.pixel_size,raw[2]))
    info.animation.loop=true
    ok=ok and Reader.sample_time(sprite,info,2,0.4) and sprite.frame==2
    ok=ok and not Reader.sample_time(sprite,info,2,-0.1) and sprite.frame==2
    info.animation.times=[0.0,0.1,0.1]
    ok=ok and not Reader.sample_time(sprite,info,2,0.12) and sprite.frame==2
    if ok: print("GODOT_PACK_OK")
    sprite.free()
    quit(0 if ok else 1)
`,
    );
    const output = execFileSync(
      process.env.GODOT_BIN,
      [
        '--headless',
        '--rendering-driver',
        'dummy',
        '--path',
        dir,
        '--script',
        'res://test.gd',
        '--quit-after',
        '120',
      ],
      { timeout: 30000, encoding: 'utf8' },
    );
    assert.match(output, /GODOT_PACK_OK/);
  },
);
