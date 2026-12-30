"""Fit selected rotations of an exported rig using Armature's SO(3) curves.

Usage: python examples/armature-fit.py PACK SETTINGS.json OUTPUT.json
Run in the Armature environment. Requires NumPy and armature_core.procedural.
Only reads the embedded binary of the rig pack. Never invokes a model or a renderer.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct

import numpy as np
from armature_core import procedural


def check(ok, why):
    if not ok:
        raise ValueError(why)


def fit(folder, settings):
    manifest = json.loads((folder / "manifest.json").read_bytes())
    raw = (folder / "rig.json").read_bytes()
    rig = json.loads(raw)
    binary = (folder / "rig.glb").read_bytes()
    digest = hashlib.sha256(binary).hexdigest()
    check(rig["format"] == "glb-to-2p5d/rig-1"
          and hashlib.sha256(raw).hexdigest() == manifest["files"]["rig.json"]
          and digest == rig["source"] == manifest["files"]["rig.glb"],
          "Rig pack changed")
    check(set(settings) <= {"nodes", "branches", "warp", "toleranceDeg"}, "Unknown fit option")
    check(not rig.get("drive"), "Fit the original rig, before timing edits")
    magic, version, size, length, kind = struct.unpack_from("<4sIII4s", binary)
    check((magic, version, size, kind) == (b"glTF", 2, len(binary), b"JSON"), "Expected GLB 2")
    model = json.loads(binary[20:20+length])
    start = 28 + length
    selector = rig["plan"]["clip"]
    clips = [(i, a) for i, a in enumerate(model["animations"])
             if selector == i or selector == a.get("name")]
    check(len(clips) == 1, "Choose a single animated clip")
    index, anim = clips[0]

    def array(accessor, dim):
        a = model["accessors"][accessor]
        view = model["bufferViews"][a["bufferView"]]
        check(view.get("buffer", 0) == 0 and a["componentType"] == 5126
              and a["type"] == ("SCALAR" if dim == 1 else "VEC4")
              and "sparse" not in a and view.get("byteStride", dim * 4) == dim * 4,
              "Expected dense packed float times and rotations")
        off = start + view.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(binary, "<f4", a["count"] * dim, off).reshape(-1, dim).astype(float)

    selected = {}
    for group in ("branches", "nodes"):
        for name, weight in settings.get(group, {}).items():
            check(type(weight) in (float, int) and 0 <= weight <= 1, "Timing must be in [0,1]")
            queue = [i for i, n in enumerate(model["nodes"]) if n.get("name") == name]
            check(len(queue) == 1, f"Expected one node named {name}")
            while queue:
                i = queue.pop()
                check(i not in selected, "Select disjoint branches and nodes")
                selected[i] = weight
                if group == "branches":
                    queue.extend(model["nodes"][i].get("children", []))
    tol = settings.get("toleranceDeg", 0.003)
    check(0 < tol <= 1, "Choose a fit tolerance above 0 and at most 1 degree")
    end = max(array(s["input"], 1)[-1, 0] for s in anim["samplers"])
    warp = settings.get("warp", [[0, 0], [end, end]])
    check(2 <= len(warp) <= 4096 and all(len(k) == 2 for k in warp), "Expected timing pairs")
    for axis in zip(*warp):
        check(axis[0] == 0 and abs(axis[-1]-end) < 1e-6 and
              all(math.isfinite(n) and n > m for m, n in zip(axis, axis[1:])),
              "Both clocks must increase from 0 to clip duration")
    channels = []
    for c in anim["channels"]:
        node = c["target"]["node"]
        if node not in selected or c["target"]["path"] != "rotation":
            continue
        sampler = anim["samplers"][c["sampler"]]
        check(sampler.get("interpolation", "LINEAR") == "LINEAR", "Use sampled LINEAR rotations")
        t = array(sampler["input"], 1).ravel()
        q = array(sampler["output"], 4)
        check(2 <= len(t) == len(q) <= 65536 and t[0] == 0 and abs(t[-1]-end) < 1e-6
              and np.all(np.diff(t) > 0) and np.isfinite(q).all()
              and np.allclose(np.linalg.norm(q, axis=1), 1, atol=1e-4),
              "Use full-duration unit quaternion channels")
        ref = procedural.geodesic_frechet_mean_xyzw(q)
        phi = procedural.lift_quats_to_tangent(q, ref)
        curve = procedural.fit_adaptive_hermite_so3(t, q, ref, phi, tol_deg=tol)
        back = procedural.retract_tangent_to_quats(curve["fitted_phi"], ref)
        check(np.max(procedural.geodesic_angle_deg(back, q)) <= tol + 1e-6, "Curve failed fit")
        keys = ("kind", "knot_times_s", "knot_values", "in_slopes", "out_slopes")
        channels.append(dict({k: curve[k] for k in keys}, node=node, timing=selected[node],
                             q_mean_xyzw=ref.tolist()))
    check(1 <= len(channels) <= 1024, "Select 1–1024 animated rotation tracks")
    return dict(format="glb-to-2p5d/drive-1", source=digest, clip=index, warp=warp, channels=channels)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("pack", "settings", "output"):
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    result = fit(args.pack, json.loads(args.settings.read_bytes()))
    text = json.dumps(result, allow_nan=False, separators=(",", ":"))
    with args.output.open("x", encoding="utf-8") as f:
        f.write(text + "\n")
    print(f"Saved {len(result['channels'])} Armature rotation curves")
