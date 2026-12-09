"""Graba episodios (DRL y A* sobre las mismas semillas) para el visor web docs/index.html.

    python export_episodes.py --episodes 5
"""
import argparse
import json
import os

import numpy as np

from evaluate import EVAL_SEED, LABELS, RandomPolicy, policies_for
from swarm.core import GridSwarm
from swarm.utils import ROOT

SCENES = ["estatico", "dinamico", "ruido_gps", "ruido_kalman", "no_visto_grande", "no_visto_muros",
          "no_visto_rapido", "colaborativo", "show_luces", "no_visto_enjambre"]


def record(policy, cfg, seed):
    import torch

    # Misma semilla de muestreo que evaluate.run_episode: el episodio grabado es el mismo que se evaluó
    torch.manual_seed(seed)
    if isinstance(policy, RandomPolicy):
        policy.rng = np.random.default_rng(seed)
    sim = GridSwarm(cfg, seed=seed)
    sim.reset()
    policy.reset()
    frames = []

    def snap():
        frames.append({
            "p": sim.pos.tolist(),
            "d": sim.dyn.tolist(),
            "e": np.round(sim.est, 2).tolist(),
            "r": sim.reached.astype(int).tolist(),
            "c": int(sim.collisions.sum()),
        })

    snap()
    while not (sim.all_reached or sim.timeout):
        sim.step(policy.act_all(sim))
        snap()
    return {
        "static": np.argwhere(sim.static).tolist(),
        "goals": sim.goals.tolist(),
        "frames": frames,
        "success": bool(sim.all_reached),
    }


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
