#!/usr/bin/env bash
# Reentrena todos los modelos y regenera todos los resultados (~1 h en 4 núcleos de CPU).
# Si algún entrenamiento falla, el script se detiene antes de evaluar, para no mezclar
# modelos nuevos con modelos viejos.
set -euo pipefail
export OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
mkdir -p runs

run_batch() {
  # Cada argumento: "nombre_del_log|comando"
  local pids=() names=() failed=0
  for job in "$@"; do
    local name="${job%%|*}" cmd="${job#*|}"
    bash -c "$cmd" > "runs/$name.log" 2>&1 &
    pids+=($!)
    names+=("$name")
  done
  for k in "${!pids[@]}"; do
    if ! wait "${pids[$k]}"; then
      echo "ERROR: falló el entrenamiento ${names[$k]} (ver runs/${names[$k]}.log)" >&2
      failed=1
    fi
  done
  if [ "$failed" -ne 0 ]; then
    echo "Se cancela la evaluación: hay entrenamientos fallidos." >&2
    exit 1
  fi
}

run_batch \
  "ppo_dinamico_s0|python train.py --scenario dinamico" \
  "ppo_estatico_s0|python train.py --scenario estatico" \
  "ppo_ruido_gps_s0|python train.py --scenario ruido_gps" \
  "ppo_ruido_kalman_s0|python train.py --scenario ruido_kalman"
run_batch \
  "ppo_dinamico_s1|python train.py --scenario dinamico --seed 1" \
  "ppo_dinamico_s2|python train.py --scenario dinamico --seed 2" \
  "mappo_colaborativo_s0|python train_mappo.py --scenario colaborativo" \
  "ippo_colaborativo_s0|python train_mappo.py --scenario colaborativo --critic local"
run_batch \
  "mappo_show_luces_s0|python train_mappo.py --scenario show_luces" \
  "mappo_colaborativo_s1|python train_mappo.py --scenario colaborativo --seed 1" \
  "mappo_colaborativo_s2|python train_mappo.py --scenario colaborativo --seed 2"
# Variante "+ mapa": la observación agrega la pista global del mapa estático (ver swarm/core.py)
run_batch \
  "ppo_mapa_dinamico_s0|python train.py --mapa --scenario dinamico" \
  "ppo_mapa_dinamico_s1|python train.py --mapa --scenario dinamico --seed 1" \
  "ppo_mapa_dinamico_s2|python train.py --mapa --scenario dinamico --seed 2" \
  "ppo_mapa_ruido_gps_s0|python train.py --mapa --scenario ruido_gps"
run_batch \
  "mappo_mapa_colaborativo_s0|python train_mappo.py --mapa --scenario colaborativo" \
  "mappo_mapa_show_luces_s0|python train_mappo.py --mapa --scenario show_luces" \
  "mappo_mapa_colaborativo_s1|python train_mappo.py --mapa --scenario colaborativo --seed 1" \
  "ppo_mapa_ruido_kalman_s0|python train.py --mapa --scenario ruido_kalman"
run_batch \
  "mappo_mapa_colaborativo_s2|python train_mappo.py --mapa --scenario colaborativo --seed 2" \
  "ippo_colaborativo_s1|python train_mappo.py --scenario colaborativo --critic local --seed 1" \
  "ippo_colaborativo_s2|python train_mappo.py --scenario colaborativo --critic local --seed 2"

python evaluate.py
python evaluate_seeds.py
python export_episodes.py --episodes 5
python export_policies.py
