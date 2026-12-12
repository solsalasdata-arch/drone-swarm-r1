import hashlib
import json

import numpy as np
import pandas as pd
import pytest

import evaluate
from swarm import scenarios
from swarm.core import EXOGENOUS_DYNAMICS


def test_manifest_and_explicit_partial_matrix(tmp_path, monkeypatch):
    models = tmp_path / "models"
    models.mkdir()
    (models / "present.zip").write_bytes(b"checkpoint")
    monkeypatch.setattr(evaluate, "MODELS_DIR", str(models))
    matrix = {"dinamico": {"ppo": "present.zip", "ppo_mapa": "missing.zip", "astar": None}}
    with pytest.raises(ValueError, match="missing.zip"):
        evaluate.validate_matrix(matrix, allow_partial=False)
    missing = evaluate.validate_matrix(matrix, allow_partial=True)
    configs = {"dinamico": scenarios.get("dinamico").with_(dynamics=EXOGENOUS_DYNAMICS)}
    out = tmp_path / "run"
    evaluate.create_run(out, "evaluate", configs, matrix, missing, [10000], True)
    manifest = json.loads((out / "manifest.json").read_text())
    assert manifest["episode_seeds"] == [10000]
    assert manifest["scenario_configs"]["dinamico"]["dynamics"] == EXOGENOUS_DYNAMICS
    assert manifest["partial"] and manifest["missing"] == missing
    assert manifest["checkpoint_sha256"] == {"present.zip": hashlib.sha256(b"checkpoint").hexdigest()}
    with pytest.raises(FileExistsError):
        evaluate.create_run(out, "evaluate", configs, matrix, missing, [10001], True)
    assert json.loads((out / "manifest.json").read_text()) == manifest


@pytest.mark.parametrize("has_git_metadata", [False, True])
def test_manifest_without_git_metadata(tmp_path, monkeypatch, has_git_metadata):
    monkeypatch.setattr(evaluate, "ROOT", str(tmp_path))
    if has_git_metadata:
        (tmp_path / ".git").mkdir()

    def missing_git(*args, **kwargs):
        assert has_git_metadata, "an archive should not invoke Git"
        raise FileNotFoundError("git")

    monkeypatch.setattr(evaluate.subprocess, "check_output", missing_git)
    out = tmp_path / "run"
    evaluate.create_run(out, "evaluate", {}, {}, [], [10000], False)
    manifest = json.loads((out / "manifest.json").read_text())
    assert manifest["commit"] is None and manifest["dirty"] is None
    assert manifest["episode_seeds"] == [10000]


def test_pairing_and_holm_for_constant_differences():
    df = pd.DataFrame([
        {"escenario": "dinamico", "metodo": m, "semilla_episodio": s, "exito": 1,
         "colisiones": int(m == "astar"), "tiempo_mision": 10}
        for m in ("ppo", "astar") for s in range(10000, 10010)
    ])
    row = evaluate.statistics(df).iloc[0]
    assert row.pares == 10 and row.pares_ambos_exitosos == 10
    assert row.colisiones_p_pareada < 0.01 and row.tiempo_mision_p_pareada == 1
    assert row.colisiones_delta_ic95_inf == row.colisiones_delta_ic95_sup == -1
    assert row.colisiones_p_pareada_holm > row.colisiones_p_pareada
    np.testing.assert_allclose(evaluate.holm([0.04, 0.01, np.nan, 0.03]), [0.06, 0.03, np.nan, 0.06])
    with pytest.raises(ValueError, match="sin pareja"):
        evaluate.statistics(df.iloc[:-1])
    with pytest.raises(pd.errors.MergeError):
        evaluate.statistics(pd.concat([df, df.iloc[:1]]))


def test_one_seed_does_not_report_continuous_effect_significance():
    df = pd.DataFrame([
        {"escenario": "dinamico", "metodo": method, "semilla_episodio": 10000,
         "exito": 1, "colisiones": 0, "tiempo_mision": duration}
        for method, duration in [("ppo", 7), ("astar", 10)]
    ])
    row = evaluate.statistics(df).iloc[0]
    assert row.pares == 1
    assert row["tiempo_mision_cambio_%"] == -30
    for column in ("tiempo_mision_p_pareada", "tiempo_mision_p_pareada_holm",
                   "tiempo_mision_delta_ic95_inf", "tiempo_mision_delta_ic95_sup",
                   "colisiones_cambio_%", "colisiones_30_pct_p"):
        assert pd.isna(row[column])


def test_evaluation_csv_keeps_small_p_values(tmp_path, monkeypatch):
    out = tmp_path / "run"
    monkeypatch.setattr("sys.argv", ["evaluate.py", "--episodes", "22", "--scenarios", "dinamico",
                                     "--allow-partial", "--out-dir", str(out)])
    monkeypatch.setattr(evaluate, "policy_matrix", lambda sc: {"ppo": None, "astar": None})
    monkeypatch.setattr(evaluate, "load_policy", lambda method, ck: method)
    monkeypatch.setattr(evaluate, "plot", lambda summary, out: None)
    monkeypatch.setattr(evaluate, "run_episode", lambda method, cfg, seed: {
        "exito": int(method == "ppo"), "fraccion_en_meta": int(method == "ppo"),
        "colisiones": int(method == "astar"), "tiempo_mision": 10, "tiempo_exitoso": 10,
        "largo_ruta": 10, "ms_por_decision": 0.1, "error_posicion": 0,
    })
    evaluate.main()
    row = pd.read_csv(out / "pruebas_estadisticas.csv").iloc[0]
    assert 0 < row.exito_p_mcnemar < row.exito_p_mcnemar_holm < 0.000005
