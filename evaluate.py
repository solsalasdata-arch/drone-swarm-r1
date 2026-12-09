"""Evaluación experimental: 100 episodios por escenario y por método (Cap. 5 de la tesis).

Mide éxito, colisiones, tiempo de misión, largo de ruta, tiempo de decisión y error
de posición; guarda CSV en results/eval/ y gráficos en results/figures/, y aplica
pruebas estadísticas pareadas (t pareada y McNemar exacta) DRL vs A*.

    python evaluate.py                 # todo (requiere los modelos en models/)
    python evaluate.py --episodes 20   # rápido
"""
import argparse
import os
import time
import warnings

import numpy as np
import pandas as pd
from scipy import stats

from swarm import scenarios
from swarm.astar import AStarAgent
from swarm.core import N_ACTIONS, GridSwarm
from swarm.utils import MODELS_DIR, RESULTS_DIR, set_global_seed

warnings.filterwarnings("ignore")
EVAL_SEED = 10_000  # semillas de evaluación, distintas a las de entrenamiento

# Qué modelo DRL se usa en cada escenario. Los escenarios "no_visto_*" usan modelos
# entrenados en otro escenario: nunca se vieron durante el entrenamiento.
SINGLE_MODEL = {
    "estatico": "ppo_estatico_s0",
    "dinamico": "ppo_dinamico_s0",
    "ruido_gps": "ppo_ruido_gps_s0",
    "ruido_kalman": "ppo_ruido_kalman_s0",
    "no_visto_grande": "ppo_dinamico_s0",
    "no_visto_muros": "ppo_dinamico_s0",
    "no_visto_rapido": "ppo_dinamico_s0",
}
MULTI_MODEL = {s: "colaborativo_s0" for s in ["colaborativo", "show_luces", "no_visto_enjambre"]}
# Variante "+ mapa" (pista global del mapa estático en la observación)
SINGLE_MAPA = {
    "estatico": "ppo_mapa_dinamico_s0",  # no se entrena en 'estatico': se usa el modelo de 'dinamico'
    "dinamico": "ppo_mapa_dinamico_s0",
    "ruido_gps": "ppo_mapa_ruido_gps_s0",
    "ruido_kalman": "ppo_mapa_ruido_kalman_s0",
    "no_visto_grande": "ppo_mapa_dinamico_s0",
    "no_visto_muros": "ppo_mapa_dinamico_s0",
    "no_visto_rapido": "ppo_mapa_dinamico_s0",
}
MULTI_MAPA = {"colaborativo": "mappo_mapa_colaborativo_s0", "show_luces": "mappo_mapa_show_luces_s0",
              "no_visto_enjambre": "mappo_mapa_colaborativo_s0"}
DRL_METHODS = ["ppo", "mappo", "ppo_mapa", "mappo_mapa", "mappo_mapa_transferido"]
# Control sin mapa de cada variante con mapa (misma red y mismo entrenamiento, sin la pista)
SIN_MAPA = {"ppo_mapa": "ppo", "mappo_mapa": "mappo", "mappo_mapa_transferido": "mappo_transferido"}

LABELS = {
    "ppo": "PPO (DRL)",
    "mappo": "MAPPO (DRL, CTDE)",
    "ippo": "IPPO (DRL, sin crítico central)",
    "ppo_mapa": "PPO + mapa (DRL)",
    "mappo_mapa": "MAPPO + mapa (DRL, CTDE)",
    "mappo_transferido": "MAPPO entrenado en 'colaborativo'",
    "mappo_mapa_transferido": "MAPPO + mapa entrenado en 'colaborativo'",
    "astar": "A* reactivo",
    "astar_fijo": "A* plan fijo",
    "aleatorio": "Aleatorio",
}


class SB3Policy:
    def __init__(self, path, deterministic=False):
        from stable_baselines3 import PPO

        self.model = PPO.load(path, device="cpu")
        self.deterministic = deterministic
        self.obs_len = self.model.observation_space.shape[0]
        self.memory = "_sinmem" not in os.path.basename(path)  # ablación: modelo entrenado sin memoria

    def reset(self):
        pass

    def act_all(self, sim):
        hint = self.obs_len > sim.cfg.with_(global_hint=False, comm=False).obs_dim  # modelo "+ mapa"
        obs = np.stack([sim.observe(i, hint=hint, comm=False, memory=self.memory) for i in range(sim.n)])
        a, _ = self.model.predict(obs, deterministic=self.deterministic)
        return np.asarray(a).reshape(sim.n)


class RandomPolicy:
    def __init__(self, seed=0):
        self.rng = np.random.default_rng(seed)

    def reset(self):
        pass

    def act_all(self, sim):
        return self.rng.integers(0, N_ACTIONS, size=sim.n)


def run_episode(policy, cfg, seed):
    import torch

    torch.manual_seed(seed)  # las políticas estocásticas muestrean igual en cada corrida
    if isinstance(policy, RandomPolicy):
        policy.rng = np.random.default_rng(seed)
    sim = GridSwarm(cfg, seed=seed)
    sim.reset()
    policy.reset()
    dec_time, err = 0.0, []
    while not (sim.all_reached or sim.timeout):
        t0 = time.perf_counter()
        a = policy.act_all(sim)
        dec_time += time.perf_counter() - t0
        sim.step(a)
        err.append(np.linalg.norm(sim.est - sim.pos, axis=1).mean())
    return {
        "exito": int(sim.all_reached),
        "fraccion_en_meta": float(sim.reached.mean()),
        "colisiones": int(sim.collisions.sum()),
        "tiempo_mision": int(sim.t),
        "largo_ruta": int(sim.path_len.sum()),
        "ms_por_decision": 1000 * dec_time / max(1, sim.t * sim.n),
        "error_posicion": float(np.mean(err)) if err else 0.0,
    }


def policies_for(scenario):
    cfg = scenarios.get(scenario)
    pols = {"astar": AStarAgent(replan=True), "astar_fijo": AStarAgent(replan=False), "aleatorio": RandomPolicy()}
    if cfg.n_agents == 1:
        path = os.path.join(MODELS_DIR, SINGLE_MODEL[scenario] + ".zip")
        if os.path.exists(path):
            pols = {"ppo": SB3Policy(path), **pols}
        path = os.path.join(MODELS_DIR, SINGLE_MAPA[scenario] + ".zip")
        if os.path.exists(path):
            pols = {"ppo_mapa": SB3Policy(path), **pols}
    else:
        from swarm.mappo import MAPPOPolicy

        extra = {}
        own = os.path.join(MODELS_DIR, f"mappo_{scenario}_s0.pt")
        if scenario != "colaborativo" and os.path.exists(own):
            # Modelo entrenado en este mismo escenario + el de 'colaborativo' aplicado sin reentrenar
            extra["mappo"] = MAPPOPolicy(own, deterministic=False)
            extra["mappo_transferido"] = MAPPOPolicy(os.path.join(MODELS_DIR, "mappo_colaborativo_s0.pt"), deterministic=False)
            tr = os.path.join(MODELS_DIR, "mappo_mapa_colaborativo_s0.pt")
            if os.path.exists(tr):
                extra["mappo_mapa_transferido"] = MAPPOPolicy(tr, deterministic=False)
        for algo in ("mappo", "ippo"):
            path = os.path.join(MODELS_DIR, f"{algo}_{MULTI_MODEL[scenario]}.pt")
            if algo not in extra and os.path.exists(path):
                extra[algo] = MAPPOPolicy(path, deterministic=False)
        path = os.path.join(MODELS_DIR, MULTI_MAPA[scenario] + ".pt")
        if os.path.exists(path):
            extra["mappo_mapa"] = MAPPOPolicy(path, deterministic=False)
        pols = {**extra, **pols}
    return cfg, pols


def statistics(df):
    """DRL vs A* reactivo y vs A* plan fijo por escenario, con pruebas pareadas.

    Todos los métodos se evalúan sobre los mismos episodios (misma semilla = mismo mapa,
    mismas metas y mismo azar de obstáculos y sensores), así que se comparan por pares:
    t de Student pareada para colisiones y tiempo, y McNemar exacta para el éxito.
    """
    rows = []
    for sc, g in df.groupby("escenario", sort=False):
        for drl_name in [m for m in DRL_METHODS if m in set(g.metodo)]:
            drl = g[g.metodo == drl_name].set_index("episodio")
            bases = ["astar", "astar_fijo"]
            if SIN_MAPA.get(drl_name) in set(g.metodo):
                bases.append(SIN_MAPA[drl_name])  # efecto de agregar el mapa: misma red con y sin pista
            for base in bases:
                b = g[g.metodo == base].set_index("episodio")
                pair = drl.join(b, lsuffix="_drl", rsuffix="_base", how="inner")
                assert len(pair) == len(drl) == len(b), "episodios sin pareja"
                row = {"escenario": sc, "drl": drl_name, "base": base, "pares": len(pair)}
                for m in ("colisiones", "tiempo_mision"):
                    x, y = pair[f"{m}_drl"], pair[f"{m}_base"]
                    row[f"{m}_drl"] = x.mean()
                    row[f"{m}_base"] = y.mean()
                    row[f"{m}_cambio_%"] = 100 * (x.mean() - y.mean()) / y.mean() if y.mean() else np.nan
                    row[f"{m}_p_pareada"] = stats.ttest_rel(x, y).pvalue if (x - y).std() > 0 else 1.0
                only_drl = int(((pair.exito_drl == 1) & (pair.exito_base == 0)).sum())
                only_base = int(((pair.exito_drl == 0) & (pair.exito_base == 1)).sum())
                row["exito_drl"] = pair.exito_drl.mean()
                row["exito_base"] = pair.exito_base.mean()
                row["exito_solo_drl"] = only_drl
                row["exito_solo_base"] = only_base
                n_disc = only_drl + only_base
                row["exito_p_mcnemar"] = stats.binomtest(only_drl, n_disc, 0.5).pvalue if n_disc else 1.0
                rows.append(row)
    return pd.DataFrame(rows)


COLORS = {  # paleta categórica en orden fijo
    "ppo": "#257de0", "mappo": "#257de0", "astar": "#f47230", "astar_fijo": "#00b894",
    "aleatorio": "#f2a600", "ippo": "#ee7fac", "mappo_transferido": "#6a4ce2", "mappo_mapa_transferido": "#3a2a8c",
    "ppo_mapa": "#6a4ce2", "mappo_mapa": "#6a4ce2",
}


def plot(summary, out_dir):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    os.makedirs(out_dir, exist_ok=True)
    plt.rcParams.update({"font.size": 10, "axes.spines.top": False, "axes.spines.right": False,
                         "axes.edgecolor": "#666666", "axes.labelcolor": "#191919"})
    metrics = [("exito", "Tasa de éxito (%)", 100), ("colisiones", "Colisiones por episodio", 1),
               ("tiempo_mision", "Tiempo de misión (pasos)", 1)]
    for group_name, scs in (("un_dron", scenarios.SINGLE_TRAIN + ["ruido_gps", "ruido_kalman"] + scenarios.SINGLE_UNSEEN),
                            ("enjambre", scenarios.MULTI_TRAIN + scenarios.MULTI_UNSEEN)):
        sub = summary[summary.escenario.isin(scs) & (summary.metodo != "aleatorio")]
        if sub.empty:
            continue
        methods = [m for m in ["ppo", "mappo", "ppo_mapa", "mappo_mapa", "ippo", "astar", "astar_fijo"] if m in set(sub.metodo)]
        fig, axes = plt.subplots(len(metrics), 1, figsize=(10, 9), sharex=True)
        x = np.arange(len(scs))
        w = 0.8 / len(methods)
        for ax, (m, label, k) in zip(axes, metrics):
            for j, meth in enumerate(methods):
                d = sub[sub.metodo == meth].set_index("escenario").reindex(scs)
                ax.bar(x + (j - (len(methods) - 1) / 2) * w, k * d[f"{m}_media"], w * 0.92,
                       yerr=k * d[f"{m}_ic95"], color=COLORS[meth], label=LABELS[meth],
                       error_kw={"elinewidth": 1, "ecolor": "#666666", "capsize": 2})
            ax.set_ylabel(label)
            ax.grid(axis="y", color="#e5e5e5", linewidth=0.8)
            ax.set_axisbelow(True)
        handles, labels = axes[0].get_legend_handles_labels()
        fig.legend(handles, labels, ncol=3, frameon=False, loc="upper center")
        axes[-1].set_xticks(x, scs, rotation=20, ha="right")
        fig.tight_layout(rect=(0, 0, 1, 0.94))
        fig.savefig(os.path.join(out_dir, f"comparacion_{group_name}.png"), dpi=160)
        plt.close(fig)

    # Curvas de aprendizaje (un panel para un dron y otro para el enjambre)
    tdir = os.path.join(RESULTS_DIR, "training")
    if os.path.isdir(tdir):
        files = sorted(f for f in os.listdir(tdir) if f.endswith(".csv"))
        palette = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
        fig, axes = plt.subplots(1, 2, figsize=(12, 4.2), sharey=True)
        for ax, title, group in ((axes[0], "Un dron (PPO)", [f for f in files if f.startswith("ppo")]),
                                 (axes[1], "Enjambre (MAPPO / IPPO, éxito de todo el equipo)",
                                  [f for f in files if not f.startswith("ppo")])):
            for k, f in enumerate(group):
                d = pd.read_csv(os.path.join(tdir, f))
                if "timestep" in d:
                    xs, ys = d.timestep, d.exito.rolling(500, min_periods=50).mean()
                else:
                    xs, ys = d.pasos, d.exito_equipo
                ax.plot(xs / 1e6, 100 * ys, color=palette[k % len(palette)], linestyle=("-", "--", ":")[(k // len(palette)) % 3], linewidth=2, label=f[:-4])
            ax.set_title(title, fontsize=11)
            ax.set_xlabel("Pasos de entorno (millones)")
            ax.grid(color="#e5e5e5", linewidth=0.8)
            ax.legend(frameon=False, fontsize=8, loc="lower right")
        axes[0].set_ylabel("Éxito en entrenamiento (%)")
        fig.tight_layout()
        fig.savefig(os.path.join(out_dir, "curvas_aprendizaje.png"), dpi=160)
        plt.close(fig)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--episodes", type=int, default=100)
    ap.add_argument("--scenarios", nargs="*", default=None)
    args = ap.parse_args()
    set_global_seed(0)

    names = args.scenarios or (list(SINGLE_MODEL) + list(MULTI_MODEL))
    rows = []
    for sc in names:
        cfg, pols = policies_for(sc)
        for pname, pol in pols.items():
            t0 = time.time()
            for ep in range(args.episodes):
                r = run_episode(pol, cfg, EVAL_SEED + ep)
                rows.append({"escenario": sc, "metodo": pname, "episodio": ep, **r})
            d = pd.DataFrame([r for r in rows if r["escenario"] == sc and r["metodo"] == pname])
            print(f"{sc:18s} {pname:10s} éxito={d.exito.mean():6.1%} colisiones={d.colisiones.mean():6.2f} "
                  f"tiempo={d.tiempo_mision.mean():6.1f} ({time.time() - t0:.0f}s)", flush=True)

    df = pd.DataFrame(rows)
    out = os.path.join(RESULTS_DIR, "eval")
    os.makedirs(out, exist_ok=True)
    prev = os.path.join(out, "episodios.csv")
    if args.scenarios and os.path.exists(prev):
        # Reevaluar solo algunos escenarios: se conservan los episodios ya medidos del resto
        old = pd.read_csv(prev)
        df = pd.concat([old[~old.escenario.isin(names)], df], ignore_index=True)
        order = {sc: i for i, sc in enumerate(list(SINGLE_MODEL) + list(MULTI_MODEL))}
        df = df.sort_values("escenario", key=lambda c: c.map(order), kind="stable").reset_index(drop=True)
    df.to_csv(os.path.join(out, "episodios.csv"), index=False)

    metrics = ["exito", "fraccion_en_meta", "colisiones", "tiempo_mision", "largo_ruta", "ms_por_decision", "error_posicion"]
    agg = {}
    for m in metrics:
        agg[f"{m}_media"] = (m, "mean")
        agg[f"{m}_ic95"] = (m, lambda s: 1.96 * s.std(ddof=1) / np.sqrt(len(s)))
    summary = df.groupby(["escenario", "metodo"], sort=False).agg(**agg).reset_index()
    summary.round(4).to_csv(os.path.join(out, "resumen.csv"), index=False)
    st = statistics(df)
    st.round(5).to_csv(os.path.join(out, "pruebas_estadisticas.csv"), index=False)
    plot(summary, os.path.join(RESULTS_DIR, "figures"))
    print(f"\nResultados en {out} y gráficos en {os.path.join(RESULTS_DIR, 'figures')}")


if __name__ == "__main__":
    main()
