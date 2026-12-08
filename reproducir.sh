#!/usr/bin/env bash
# Reentrena todos los modelos y regenera todos los resultados (~1 h en 4 núcleos de CPU).
set -euo pipefail
export OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
mkdir -p runs

python train.py --scenario dinamico     > runs/ppo_dinamico_s0.log 2>&1 &
python train.py --scenario estatico     > runs/ppo_estatico_s0.log 2>&1 &
python train.py --scenario ruido_gps    > runs/ppo_ruido_gps_s0.log 2>&1 &
python train.py --scenario ruido_kalman > runs/ppo_ruido_kalman_s0.log 2>&1 &
wait
python train.py --scenario dinamico --seed 1 > runs/ppo_dinamico_s1.log 2>&1 &
python train.py --scenario dinamico --seed 2 > runs/ppo_dinamico_s2.log 2>&1 &
python train_mappo.py --scenario colaborativo              > runs/mappo_colaborativo_s0.log 2>&1 &
python train_mappo.py --scenario colaborativo --critic local > runs/ippo_colaborativo_s0.log 2>&1 &
wait
python train_mappo.py --scenario show_luces          > runs/mappo_show_luces_s0.log 2>&1 &
python train_mappo.py --scenario colaborativo --seed 1 > runs/mappo_colaborativo_s1.log 2>&1 &
python train_mappo.py --scenario colaborativo --seed 2 > runs/mappo_colaborativo_s2.log 2>&1 &
wait

python evaluate.py
python evaluate_seeds.py
python export_episodes.py --episodes 5
