"""Robustez frente a la semilla de entrenamiento: evalúa cada modelo entrenado con
semillas distintas (100 episodios por escenario) y reporta media ± desvío entre semillas.

    python evaluate_seeds.py
"""
import glob
import os
import re

import numpy as np
import pandas as pd

from evaluate import EVAL_SEED, SB3Policy, run_episode
from swarm import scenarios
from swarm.mappo import MAPPOPolicy
from swarm.utils import MODELS_DIR, RESULTS_DIR

GROUPS = {
    "ppo_dinamico": ["dinamico", "no_visto_grande", "no_visto_muros", "no_visto_rapido"],
    "mappo_colaborativo": ["colaborativo", "show_luces", "no_visto_enjambre"],
    "ppo_mapa_dinamico": ["dinamico", "no_visto_grande", "no_visto_muros", "no_visto_rapido"],
    "mappo_mapa_colaborativo": ["colaborativo", "show_luces", "no_visto_enjambre"],
}


def main(episodes=100):
    rows = []
    for prefix, scs in GROUPS.items():
        for path in sorted(glob.glob(os.path.join(MODELS_DIR, f"{prefix}_s*.*"))):
            seed = int(re.search(r"_s(\d+)\.", path).group(1))
            pol = SB3Policy(path) if path.endswith(".zip") else MAPPOPolicy(path, deterministic=False)
            for sc in scs:
                r = pd.DataFrame([run_episode(pol, scenarios.get(sc), EVAL_SEED + k) for k in range(episodes)])
                rows.append({"modelo": prefix, "semilla": seed, "escenario": sc, "exito": r.exito.mean(),
                             "colisiones": r.colisiones.mean(), "tiempo_mision": r.tiempo_mision.mean()})
                print(rows[-1], flush=True)
    df = pd.DataFrame(rows)
    out = os.path.join(RESULTS_DIR, "eval")
    os.makedirs(out, exist_ok=True)
    df.to_csv(os.path.join(out, "por_semilla.csv"), index=False)
    agg = df.groupby(["modelo", "escenario"], sort=False).agg(
        semillas=("semilla", "count"),
        exito_media=("exito", "mean"), exito_desvio=("exito", "std"),
        colisiones_media=("colisiones", "mean"), colisiones_desvio=("colisiones", "std"),
        tiempo_media=("tiempo_mision", "mean"), tiempo_desvio=("tiempo_mision", "std"),
    ).reset_index()
    agg.round(4).to_csv(os.path.join(out, "semillas_resumen.csv"), index=False)
    print(agg.round(3).to_string(index=False))


if __name__ == "__main__":
    main()
