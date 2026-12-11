"""Graba episodios (DRL y A* sobre las mismas semillas) para el visor web docs/index.html.

    python export_episodes.py --episodes 5
"""
import argparse
import json
import os

import numpy as np

from swarm.episode import EVAL_SEED, run_episode
from swarm.policies import LABELS, MULTI_MODEL, SINGLE_MODEL, policies_for
from swarm.utils import ROOT

SCENES = [*SINGLE_MODEL, *MULTI_MODEL]


def record(policy, cfg, seed):
    frames = []
    layout = {}

    def snap(sim):
        if not frames:
            layout.update(static=np.argwhere(sim.static).tolist(), goals=sim.goals.tolist())
        frames.append({
            "p": sim.pos.tolist(),
            "d": sim.dyn.tolist(),
            "e": np.round(sim.est, 2).tolist(),
            "r": sim.reached.astype(int).tolist(),
            "c": int(sim.collisions.sum()),
        })

    metrics = run_episode(policy, cfg, seed, on_frame=snap)
    return {**layout, "frames": frames, "success": bool(metrics["exito"])}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--episodes", type=int, default=5)
    args = ap.parse_args()
    data = {}
    for sc in SCENES:
        cfg, pols = policies_for(sc)
        entry = {"size": cfg.size, "n_agents": cfg.n_agents, "max_steps": cfg.max_steps,
                 "sensor": cfg.sensor.mode, "methods": {}}
        for name in [m for m in ("ppo", "ppo_mapa", "mappo", "mappo_mapa", "mappo_transferido", "mappo_mapa_transferido", "ippo", "astar", "astar_fijo") if m in pols]:
            entry["methods"][name] = {
                "label": LABELS[name],
                "episodes": [record(pols[name], cfg, EVAL_SEED + k) for k in range(args.episodes)],
            }
        data[sc] = entry
        print(sc, list(entry["methods"]))
    path = os.path.join(ROOT, "docs", "episodios.js")
    with open(path, "w") as f:
        f.write("window.EPISODES = ")
        json.dump(data, f, separators=(",", ":"))
        f.write(";\n")
    print("Guardado", path, f"{os.path.getsize(path) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
