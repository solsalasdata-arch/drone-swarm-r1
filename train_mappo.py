"""Entrena el enjambre con MAPPO (CTDE) o IPPO (crítico local, ablación).

Ejemplos:
    python train_mappo.py                                # MAPPO en 'colaborativo'
    python train_mappo.py --critic local                 # IPPO
    python train_mappo.py --mapa                         # MAPPO + mapa (pista global)
    python train_mappo.py --mapa --comm                  # + comunicación de intenciones entre drones
    python train_mappo.py --mapa --paso -0.3             # recompensa que castiga más el tiempo
    python train_mappo.py --mapa --curriculum            # currículum con escenarios variados (2 a 6 drones)
    python train_mappo.py --scenario show_luces --steps 400000

Guarda models/<nombre>.pt y la curva en results/training/<nombre>.csv.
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
    ap.add_argument("--comm", action="store_true", help="cada dron ve la próxima celda que planean sus vecinos")
    ap.add_argument("--sin-memoria", action="store_true", help="apaga el canal de celdas visitadas (ablación)")
    ap.add_argument("--paso", type=float, default=None, help="recompensa por paso (por defecto -0.1)")
    ap.add_argument("--colision", type=float, default=None, help="recompensa por colisión (por defecto -5)")
    ap.add_argument("--ent", type=float, default=None, help="coeficiente de entropía (por defecto 0.01)")
    ap.add_argument("--curriculum", action="store_true", help="entrena con escenarios variados de 2 a 6 drones")
    ap.add_argument("--curriculum-base", action="store_true", help="el currículum también sortea el despegue desde una base")
    ap.add_argument("--name", default=None)
    args = ap.parse_args()

    torch.set_num_threads(1)
    set_global_seed(args.seed)
    algo = "mappo" if args.critic == "central" else "ippo"
    if args.mapa:
        algo += "_mapa"
    if args.comm:
        algo += "_com"
    if args.sin_memoria:
        algo += "_sinmem"
    if args.paso is not None:
        # −0,3 conserva el nombre histórico "_tiempo"; otros valores codifican el costo (−0,5 → _tiempo05, −1,0 → _tiempo10)
        algo += "_tiempo" if abs(args.paso + 0.3) < 1e-9 else f"_tiempo{int(round(-args.paso * 10)):02d}"
    sc_name = "curriculum" if (args.curriculum or args.curriculum_base) else args.scenario
    if args.curriculum_base:
        sc_name += "_base"
    name = args.name or f"{algo}_{sc_name}_s{args.seed}"

    base = scenarios.get(args.scenario).with_(global_hint=args.mapa, comm=args.comm, memory=not args.sin_memoria)
    rw = base.reward
    if args.paso is not None:
        rw = type(rw)(**{**rw.__dict__, "step": args.paso})
    if args.colision is not None:
        rw = type(rw)(**{**rw.__dict__, "collision": args.colision})
    base = base.with_(reward=rw)
    sampler = None
    if args.curriculum or args.curriculum_base:
        base = base.with_(name="curriculum", n_agents=6, pad_agents=6)
        sampler = scenarios.curriculum_sampler(base, max_agents=6, base_start=args.curriculum_base)
    cfg = MAPPOConfig(critic=args.critic, total_steps=args.steps, seed=args.seed, n_envs=args.n_envs)
    if args.ent is not None:
        cfg.ent_coef = args.ent
    trainer = MAPPO(base, cfg, sampler=sampler)
    print(f"Entrenando {name} ({args.steps} pasos de entorno)...", flush=True)
    trainer.train(log_path=os.path.join(RESULTS_DIR, "training", f"{name}.csv"))
    path = os.path.join(MODELS_DIR, f"{name}.pt")
    trainer.save(path)
    print(f"Modelo guardado en {path}")


if __name__ == "__main__":
    main()
