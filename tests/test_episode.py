from export_episodes import record
from swarm import scenarios
from swarm.episode import run_episode
from swarm.policies import RandomPolicy


def test_record_and_evaluation_share_the_same_episode():
    cfg = scenarios.get("dinamico").with_(max_steps=7)
    policy = RandomPolicy()
    recorded = record(policy, cfg, 10000)
    frames, timings = [], []
    metrics = run_episode(policy, cfg, 10000, on_frame=lambda s: frames.append(s.pos.tolist()),
                          on_timing=lambda stage, ns: timings.append((stage, ns)))
    assert frames == [f["p"] for f in recorded["frames"]]
    assert len(frames) == metrics["tiempo_mision"] + 1
    assert metrics["colisiones"] == recorded["frames"][-1]["c"]
    assert bool(metrics["exito"]) == recorded["success"]
    assert timings[0][0] == "reset"
    assert {stage for stage, _ in timings[1:]} == {"muestreo", "simulacion", "paso_equipo"}
    assert all(ns >= 0 for _, ns in timings)
