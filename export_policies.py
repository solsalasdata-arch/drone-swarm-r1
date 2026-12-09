"""Exporta las redes de las políticas entrenadas para el simulador web (docs/simulador.html).

Cada política es un perceptrón de 3 capas (tanh) que el navegador ejecuta tal cual:
    python export_policies.py      # escribe docs/politicas.js

También guarda un caso de prueba por modelo (observación -> logits) para verificar en el
navegador que la red da lo mismo que en PyTorch.
"""
import base64
import json
import os

import numpy as np
import torch

from swarm import scenarios
from swarm.core import GridSwarm
from swarm.utils import MODELS_DIR, ROOT

MODELS = [  # (archivo, etiqueta, escenario de entrenamiento)
    ("ppo_dinamico_s0.zip", "PPO (entrenado en dinámico)", "dinamico"),
    ("ppo_mapa_dinamico_s0.zip", "PPO + mapa (entrenado en dinámico)", "dinamico"),
    ("ppo_ruido_kalman_s0.zip", "PPO (entrenado con ruido + Kalman)", "ruido_kalman"),
    ("ppo_mapa_ruido_gps_s0.zip", "PPO + mapa (entrenado con GPS ruidoso)", "ruido_gps"),
    ("mappo_colaborativo_s0.pt", "MAPPO (entrenado en colaborativo)", "colaborativo"),
    ("mappo_mapa_colaborativo_s0.pt", "MAPPO + mapa (entrenado en colaborativo)", "colaborativo"),
    ("mappo_show_luces_s0.pt", "MAPPO (entrenado en el show de luces)", "show_luces"),
    ("mappo_mapa_show_luces_s0.pt", "MAPPO + mapa (entrenado en el show de luces)", "show_luces"),
    ("mappo_mapa_tiempo_colaborativo_s0.pt", "MAPPO + mapa + recompensa por tiempo (colaborativo)", "colaborativo"),
    ("mappo_mapa_tiempo10_colaborativo_s0.pt", "MAPPO + mapa + recompensa por tiempo fuerte (colaborativo)", "colaborativo"),
    ("mappo_mapa_com_tiempo_colaborativo_s0.pt", "MAPPO + mapa + comunicación + tiempo (colaborativo)", "colaborativo"),
]


def layers_of(path):
    if path.endswith(".zip"):
        from stable_baselines3 import PPO

        p = PPO.load(path, device="cpu").policy
        mods = [p.mlp_extractor.policy_net[0], p.mlp_extractor.policy_net[2], p.action_net]
    else:
        ck = torch.load(path, map_location="cpu", weights_only=False)
        sd = ck["actor"]
        mods = []
        for k in ("net.0", "net.2", "net.4"):
            lin = torch.nn.Linear(sd[k + ".weight"].shape[1], sd[k + ".weight"].shape[0])
            lin.load_state_dict({"weight": sd[k + ".weight"], "bias": sd[k + ".bias"]})
            mods.append(lin)
    return mods


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype="<f4").tobytes()).decode()


def main():
    out = []
    for fname, label, train_sc in MODELS:
        path = os.path.join(MODELS_DIR, fname)
        if not os.path.exists(path):
            print(f"(no está {fname}, se omite)")
            continue
        mods = layers_of(path)
        in_dim = mods[0].weight.shape[1]
        base = scenarios.get(train_sc).with_(global_hint=False)
        comm = False
        if path.endswith(".pt"):
            flags = torch.load(path, map_location="cpu", weights_only=False).get("obs_flags") or {}
            comm = bool(flags.get("comm", False))
        hint = in_dim > base.with_(comm=comm).obs_dim
        base = base.with_(comm=comm)
        # Caso de prueba: una observación real y los logits que da PyTorch
        sim = GridSwarm(base, seed=123)
        sim.reset()
        obs = sim.observe(0, hint=hint)
        with torch.no_grad():
            x = torch.as_tensor(obs)
            logits = mods[2](torch.tanh(mods[1](torch.tanh(mods[0](x))))).numpy()
        out.append({
            "id": fname.rsplit(".", 1)[0], "label": label, "hint": bool(hint), "comm": comm, "in": int(in_dim),
            "layers": [{"w": b64(m.weight.detach().numpy()), "b": b64(m.bias.detach().numpy()),
                        "rows": int(m.weight.shape[0]), "cols": int(m.weight.shape[1])} for m in mods],
            "test": {"obs": np.round(obs, 6).tolist(), "logits": np.round(logits, 5).tolist()},
        })
        print(f"{fname}: entrada {in_dim}{' (con pista de mapa)' if hint else ''}")
    dest = os.path.join(ROOT, "docs", "politicas.js")
    with open(dest, "w") as f:
        f.write("window.POLICIES = " + json.dumps(out, separators=(",", ":")) + ";\n")
    print(f"{len(out)} políticas en {dest} ({os.path.getsize(dest) / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
