"""El simulador web (docs/simulador.js) debe dar las mismas observaciones y acciones de A*
que el simulador de Python. Se omite si no hay Node.js."""
import json
import os
import shutil
import subprocess
from dataclasses import replace

import numpy as np
import pytest

from swarm import scenarios
from swarm.astar import AStarAgent
from swarm.core import GridSwarm
from swarm.sensors import SensorConfig
from swarm.utils import ROOT

NODE = shutil.which("node")

CHECK = r"""
const S = require(process.argv[2]);
const fx = JSON.parse(require("fs").readFileSync(process.argv[3], "utf8"));
const out = fx.map(f => {
  const w = new S.World(S.config(f.name, f.actions ? { lidar_flip: 0, move_prob: 0, sharing: 0 } : { lidar_flip: 0 }), 1);
  w.static = Uint8Array.from(f.static); w.pos = f.pos; w.goals = f.goals; w.dyn = f.dyn; w.prevDyn = f.prev;
  w.visits = f.visits.map(v => Float32Array.from(v)); w.est = f.est; w.reached = f.reached;
  w.distMaps = f.goals.map(g => S.bfs(f.size, w.static, g[0], g[1]));
  const obs = [...Array(f.n).keys()].map(i => Array.from(w.observe(i, true)));
  const reac = new S.AStarAgent(true).actAll(w), fixed = new S.AStarAgent(false).actAll(w);
  const step = f.actions ? (() => {
    const rewards = w.step(f.actions);
    return { pos: w.pos, rewards, collided: w.lastCollided };
  })() : null;
  return { obs, reac, fixed, step };
});
global.window = {};
require(process.argv[4]);
const logits = window.POLICIES.map(p => ({ expected: p.test.logits,
  actual: Array.from(new S.NeuralPolicy(p, 0).logits(Float32Array.from(p.test.obs))) }));
console.log(JSON.stringify({out, logits}));
"""


def test_js_matches_python(tmp_path):
    if NODE is None:
        if os.environ.get("CI"):
            pytest.fail("Node.js es obligatorio para verificar la paridad en CI")
        pytest.skip("Node.js no está instalado")
    fixtures, expected = [], []
    for k, sc in enumerate(["dinamico", "ruido_kalman", "colaborativo", "show_luces", "no_visto_muros"]):
        base = scenarios.get(sc)
        cfg = base.with_(sensor=SensorConfig(mode=base.sensor.mode, gps_sigma=base.sensor.gps_sigma))
        sim = GridSwarm(cfg, seed=k)
        sim.reset()
        rng = np.random.default_rng(k)
        for _ in range(6):
            sim.step(rng.integers(0, 5, size=sim.n))
        fixtures.append({"name": sc, "n": sim.n, "size": cfg.size, "static": sim.static.astype(int).ravel().tolist(),
                         "pos": sim.pos.tolist(), "goals": sim.goals.tolist(), "dyn": sim.dyn.tolist(),
                         "prev": sim.prev_dyn.tolist(), "visits": [v.ravel().tolist() for v in sim.visits],
                         "est": sim.est.tolist(), "reached": sim.reached.tolist()})
        expected.append({"obs": [sim.observe(i, hint=True) for i in range(sim.n)],
                         "reac": AStarAgent(True).act_all(sim).tolist(), "fixed": AStarAgent(False).act_all(sim).tolist()})
        if sc == "colaborativo":
            # Sin movimiento aleatorio: comparamos la transición con el mismo estado.
            sim.cfg = sim.cfg.with_(move_prob=0, reward=replace(sim.cfg.reward, sharing=0))
            fixtures[-1]["actions"] = expected[-1]["reac"]
            rewards, info = sim.step(fixtures[-1]["actions"])
            expected[-1]["step"] = {"pos": sim.pos.tolist(), "rewards": rewards, "collided": info["collided"]}
    fx, script = tmp_path / "fx.json", tmp_path / "check.js"
    fx.write_text(json.dumps(fixtures))
    script.write_text(CHECK)
    res = subprocess.run([NODE, str(script), os.path.join(ROOT, "docs", "simulador.js"), str(fx),
                          os.path.join(ROOT, "docs", "politicas.js")],
                         capture_output=True, text=True, check=True)
    result = json.loads(res.stdout)
    assert len(result["out"]) == len(expected)
    for got, exp in zip(result["out"], expected):
        assert np.allclose(np.array(got["obs"]), np.array(exp["obs"]), atol=1e-5)
        assert got["reac"] == exp["reac"] and got["fixed"] == exp["fixed"]
        if "step" in exp:
            np.testing.assert_array_equal(got["step"]["pos"], exp["step"]["pos"])
            np.testing.assert_array_equal(got["step"]["collided"], exp["step"]["collided"])
            np.testing.assert_allclose(got["step"]["rewards"], exp["step"]["rewards"], atol=1e-5)
    assert result["logits"]
    for result_logits in result["logits"]:
        np.testing.assert_allclose(result_logits["actual"], result_logits["expected"], atol=3e-4)
