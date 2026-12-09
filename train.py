"""Entrena una política PPO (Stable-Baselines3) para un dron.

Ejemplos:
    python train.py                                   # escenario dinámico, 1M pasos
    python train.py --scenario estatico --timesteps 100000
    python train.py --scenario ruido_kalman --seed 1
    python train.py --mapa                            # variante "PPO + mapa" (pista global)

El modelo se guarda en models/ppo_<escenario>_s<semilla>.zip y la curva de
aprendizaje en results/training/ppo_<escenario>_s<semilla>.csv.
"""
import argparse
import os
import time

import numpy as np
from stable_baselines3 import PPO
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.env_util import make_vec_env

from swarm import scenarios
from swarm.envs import DroneNavEnv
from swarm.utils import MODELS_DIR, RESULTS_DIR, set_global_seed


class EpisodeLogger(BaseCallback):
    """Guarda en CSV el retorno, éxito y colisiones de cada episodio de entrenamiento."""

    def __init__(self, path: str):
        super().__init__()
        self.path = path
        self.rows = []

    def _on_step(self) -> bool:
        for info in self.locals["infos"]:
            ep = info.get("episode")
            if ep is not None:
                self.rows.append(
                    (self.num_timesteps, ep["r"], ep["l"], int(info["success"]), info["collisions"])
                )
        return True

    def _on_training_end(self) -> None:
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        with open(self.path, "w") as f:
            f.write("timestep,retorno,largo,exito,colisiones\n")
            for r in self.rows:
                f.write(",".join(str(round(v, 4) if isinstance(v, float) else v) for v in r) + "\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="dinamico")
    ap.add_argument("--mapa", action="store_true", help="agrega la pista global del mapa estático a la observación")
    ap.add_argument("--sin-memoria", action="store_true", help="apaga el canal de celdas visitadas (ablación)")
    ap.add_argument("--timesteps", type=int, default=1_000_000)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--n-envs", type=int, default=8)
    ap.add_argument("--name", default=None, help="nombre del modelo (por defecto ppo_<escenario>_s<semilla>)")
    args = ap.parse_args()

    set_global_seed(args.seed)
    prefix = "ppo_mapa" if args.mapa else "ppo"
    if args.sin_memoria:
        prefix += "_sinmem"
    name = args.name or f"{prefix}_{args.scenario}_s{args.seed}"
    sc = scenarios.get(args.scenario).with_(global_hint=args.mapa, memory=not args.sin_memoria)
    env = make_vec_env(DroneNavEnv, n_envs=args.n_envs, seed=args.seed, env_kwargs={"scenario": sc})
    model = PPO(
        "MlpPolicy",
        env,
        n_steps=256,
        batch_size=512,
        n_epochs=8,
        learning_rate=3e-4,
        gamma=0.98,
        gae_lambda=0.95,
        ent_coef=0.01,
        policy_kwargs={"net_arch": [128, 128]},
        seed=args.seed,
        device="cpu",
        verbose=0,
    )
    logger = EpisodeLogger(os.path.join(RESULTS_DIR, "training", f"{name}.csv"))
    print(f"Entrenando PPO en '{args.scenario}' por {args.timesteps} pasos (semilla {args.seed})...")
    t0 = time.time()
    model.learn(total_timesteps=args.timesteps, callback=logger)
    os.makedirs(MODELS_DIR, exist_ok=True)
    path = os.path.join(MODELS_DIR, name)
    model.save(path)
    last = np.array(logger.rows[-500:]) if logger.rows else np.zeros((1, 5))
    print(
        f"Listo en {time.time() - t0:.0f}s. Últimos episodios: éxito={last[:, 3].mean():.2%}, "
        f"colisiones={last[:, 4].mean():.2f}, retorno={last[:, 1].mean():.2f}"
    )
    print(f"Modelo guardado en {path}.zip")


if __name__ == "__main__":
    main()
