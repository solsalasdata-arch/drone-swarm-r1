import os

import numpy as np
import torch

from swarm import scenarios
from swarm.core import GridSwarm
from swarm.episode import run_episode
from swarm.mappo import MAPPO, MAPPOConfig, MAPPOPolicy
from swarm.policies import RandomPolicy


def test_mappo_trains_and_reloads(tmp_path):
    torch.set_num_threads(1)
    sc = scenarios.get("colaborativo")
    for critic in ("central", "local"):
        m = MAPPO(sc.with_(max_steps=8), MAPPOConfig(critic=critic, n_envs=2, rollout=16, total_steps=64, epochs=1))
        before = {name: p.detach().clone() for name, p in m.actor.named_parameters()}
        log = m.train(verbose=False)
        assert log and np.isfinite(np.array(log, dtype=float)).all()
        assert all(np.isfinite(r).all() for r in np.array(log, dtype=float))
        assert all(torch.isfinite(p).all() for p in m.actor.parameters())
        assert any(not torch.equal(before[name], p) for name, p in m.actor.named_parameters())
        path = os.path.join(tmp_path, f"{critic}.pt")
        m.save(path)
        pol = MAPPOPolicy(path)
        sim = GridSwarm(sc, seed=0)
        sim.reset()
        a = pol.act_all(sim)
        assert a.shape == (sc.n_agents,) and ((0 <= a) & (a < 5)).all()
        np.testing.assert_array_equal(a, m.act(np.stack([sim.observe(i) for i in range(sim.n)])))


def test_actor_generalizes_to_other_swarm_sizes(tmp_path):
    """El actor es compartido y usa solo observaciones locales: sirve para cualquier N."""
    m = MAPPO(scenarios.get("colaborativo"), MAPPOConfig(n_envs=1, rollout=8, total_steps=8, epochs=1))
    m.train(verbose=False)
    path = os.path.join(tmp_path, "m.pt")
    m.save(path)
    sim = GridSwarm(scenarios.get("show_luces"), seed=0)
    sim.reset()
    actions = MAPPOPolicy(path).act_all(sim)
    assert actions.shape == (sim.n,) and sim.n != m.sc.n_agents
    r = run_episode(MAPPOPolicy(path), scenarios.get("show_luces"), seed=0)
    assert 0 <= r["fraccion_en_meta"] <= 1


def test_run_episode_metrics():
    r = run_episode(RandomPolicy(), scenarios.get("dinamico"), seed=0)
    assert r["tiempo_mision"] == 60 or r["exito"] == 1
    assert r["colisiones"] >= 0 and r["ms_por_decision"] >= 0
