"""Ejecución común para evaluación, grabación y medición de episodios."""
from time import perf_counter_ns

import numpy as np

from .core import GridSwarm
from .policies import RandomPolicy

EVAL_SEED = 10_000


def run_episode(policy, cfg, seed, *, on_frame=None, on_timing=None):
    import torch

    torch.manual_seed(seed)
    if isinstance(policy, RandomPolicy):
        policy.rng = np.random.default_rng(seed)
    start = perf_counter_ns()
    sim = GridSwarm(cfg, seed=seed)
    sim.reset()
    policy.reset()
    if on_timing:
        on_timing("reset", perf_counter_ns() - start)
    if on_frame:
        on_frame(sim)
    decision_ns, errors = 0, []
    while not (sim.all_reached or sim.timeout):
        start = perf_counter_ns()
        if on_timing and hasattr(policy, "observe_all"):
            obs = policy.observe_all(sim)
            observed = perf_counter_ns()
            actions = policy.predict_actions(obs)
            decided = perf_counter_ns()
        else:
            actions = policy.act_all(sim)
            decided = perf_counter_ns()
        sim.step(actions)
        ended = perf_counter_ns()
        decision_ns += decided - start
        if on_timing:
            if hasattr(policy, "observe_all"):
                on_timing("observacion", observed - start)
                on_timing("inferencia", decided - observed)
            else:
                on_timing("planificacion" if hasattr(policy, "replan") else "muestreo", decided - start)
            on_timing("simulacion", ended - decided)
            on_timing("paso_equipo", ended - start)
        errors.append(np.linalg.norm(sim.est - sim.pos, axis=1).mean())
        if on_frame:
            on_frame(sim)
    return {
        "exito": int(sim.all_reached),
        "fraccion_en_meta": float(sim.reached.mean()),
        "colisiones": int(sim.collisions.sum()),
        "tiempo_mision": int(sim.t),
        "tiempo_exitoso": int(sim.t) if sim.all_reached else np.nan,
        "largo_ruta": int(sim.path_len.sum()),
        "ms_por_decision": decision_ns / (1e6 * max(1, sim.t * sim.n)),
        "error_posicion": float(np.mean(errors)) if errors else 0.0,
    }
