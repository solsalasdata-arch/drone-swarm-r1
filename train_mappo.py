"""Entrena el enjambre con MAPPO (CTDE) o IPPO (crítico local, ablación).

Ejemplos:
    python train_mappo.py                                # MAPPO en 'colaborativo'
    python train_mappo.py --critic local                 # IPPO
    python train_mappo.py --mapa                         # MAPPO + mapa (pista global)
    python train_mappo.py --scenario show_luces --steps 400000

Guarda models/<algoritmo>_<escenario>_s<semilla>.pt y la curva en results/training/.
"""
import argparse
import os

import torch

from swarm import scenarios
from swarm.mappo import MAPPO, MAPPOConfig
from swarm.utils import MODELS_DIR, RESULTS_DIR, set_global_seed


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="colaborativo")
    ap.add_argument("--critic", choices=["central", "local"], default="central")
    ap.add_argument("--steps", type=int, default=800_000, help="pasos de entorno")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--n-envs", type=int, default=16)
    ap.add_argument("--mapa", action="store_true", help="agrega la pista global del mapa estático a la observación")
    args = ap.parse_args()

    torch.set_num_threads(1)
    set_global_seed(args.seed)
    algo = "mappo" if args.critic == "central" else "ippo"
    if args.mapa:
        algo += "_mapa"
    name = f"{algo}_{args.scenario}_s{args.seed}"
    cfg = MAPPOConfig(critic=args.critic, total_steps=args.steps, seed=args.seed, n_envs=args.n_envs)
    trainer = MAPPO(scenarios.get(args.scenario).with_(global_hint=args.mapa), cfg)
    print(f"Entrenando {algo.upper()} en '{args.scenario}' ({args.steps} pasos de entorno)...", flush=True)
    trainer.train(log_path=os.path.join(RESULTS_DIR, "training", f"{name}.csv"))
    path = os.path.join(MODELS_DIR, f"{name}.pt")
    trainer.save(path)
    print(f"Modelo guardado en {path}")


if __name__ == "__main__":
    main()
