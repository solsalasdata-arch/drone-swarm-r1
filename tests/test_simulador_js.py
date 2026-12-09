"""El simulador web (docs/simulador.js) debe dar las mismas observaciones y acciones de A*
que el simulador de Python. Se omite si no hay Node.js."""
import json
import os
import shutil
import subprocess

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
  const w = new S.World(S.config(f.name, { lidar_flip: 0 }), 1);
  w.static = Uint8Array.from(f.static); w.pos = f.pos; w.goals = f.goals; w.dyn = f.dyn; w.prevDyn = f.prev;
  w.visits = f.visits.map(v => Float32Array.from(v)); w.est = f.est; w.reached = f.reached;
  w.distMaps = f.goals.map(g => S.bfs(f.size, w.static, g[0], g[1]));
  return { obs: [...Array(f.n).keys()].map(i => Array.from(w.observe(i, true))),
           reac: new S.AStarAgent(true).actAll(w), fixed: new S.AStarAgent(false).actAll(w) };
});
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(NODE is None, reason="Node.js no está instalado")
def test_js_matches_python(tmp_path):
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
    fx, script = tmp_path / "fx.json", tmp_path / "check.js"
    fx.write_text(json.dumps(fixtures))
    script.write_text(CHECK)
    res = subprocess.run([NODE, str(script), os.path.join(ROOT, "docs", "simulador.js"), str(fx)],
                         capture_output=True, text=True, check=True)
    for got, exp in zip(json.loads(res.stdout), expected):
        assert np.allclose(np.array(got["obs"]), np.array(exp["obs"]), atol=1e-5)
        assert got["reac"] == exp["reac"] and got["fixed"] == exp["fixed"]
