# Deep RL for Autonomous Drone Swarm Path Planning 🚁

Este repositorio contiene el marco experimental de mi Trabajo Final de la **Licenciatura en Ciencia de Datos (UCASAL)**: planificación autónoma de rutas y coordinación de enjambres de drones mediante **Deep Reinforcement Learning**, comparado contra un planificador clásico **A\***.

📕 **[Trabajo Final completo (PDF)](./Drone_Swarm_DRL_Salas.pdf)** · 📊 **[Presentación de defensa](./Presentacion_Sol_Salas.pdf)** · 📈 **[Resultados reproducibles](./RESULTADOS.md)** · 🎮 **[Simulador interactivo](./docs/simulador.html)** ([versión en línea](https://claude.ai/artifact/G7wmD96BZ638YNUZPu4QmG)) · 🎞️ **[Visor de episodios](./docs/index.html)** · 🏙️ **[Enjambre en 3D: ciudad, show nocturno y bosque](./docs/entorno3d.html)** ([versión en línea](https://claude.ai/artifact/Egq9pfnPsVHAKWy4JDvHFk))

---

## ¿Qué incluye?

| Componente | Archivo | Capítulo de la tesis |
|---|---|---|
| Simulador de grilla 2D, 1 a N drones, obstáculos fijos y móviles, colisiones, límite de pasos | `swarm/core.py` | 5.2 Entorno de simulación |
| Escenarios: estático, dinámico, con ruido de sensores, colaborativo, espectáculo de luces y escenarios no vistos | `swarm/scenarios.py` | 5.3 Escenarios |
| Entorno de un dron (Gymnasium) y de enjambre (PettingZoo Parallel API) | `swarm/envs.py` | 5.2 |
| Sensores ruidosos (GPS, odometría, LIDAR) y fusión con filtro de Kalman | `swarm/sensors.py` | H3 |
| Línea base A\* (reactiva, que replanifica cada paso, y con plan fijo) | `swarm/astar.py` | 5.5 Comparación |
| PPO para un dron (Stable-Baselines3) | `train.py` | 5.4 Algoritmos |
| MAPPO con crítico centralizado y ejecución descentralizada (CTDE), e IPPO como ablación | `swarm/mappo.py`, `train_mappo.py` | 4.x CTDE |
| Evaluación: 100 episodios por escenario, CSV, gráficos, pruebas pareadas (t pareada y McNemar) | `evaluate.py`, `evaluate_seeds.py` | 5.6 Métricas, 7 Resultados |
| Visualización interactiva (Pygame) y visor web comparativo | `play.py`, `docs/index.html` | 6 Caso de estudio |
| Simulador web: cambiar parámetros (mapa, drones, obstáculos, ruido, Kalman) y comparar métodos en el navegador | `docs/simulador.html`, `docs/simulador.js`, `export_policies.py` | 7 Resultados |
| Visor 3D realista para el público: vuelos reales de la física 3D (PyBullet) sobre una ciudad, un show de luces nocturno y un bosque; videos para la defensa | `docs/entorno3d.html`, `docs/escenas3d/`, `export_3d.py`, `results/videos/entorno3d_*.mp4` | 6 Caso de estudio, 7.16 |
| Variante "+ mapa": la observación agrega la pista global del mapa estático | `swarm/core.py` (`global_hint`), `train.py --mapa`, `train_mappo.py --mapa` | 8.3 Líneas futuras |
| Segunda etapa: recompensa por tiempo (`--paso`), comunicación entre drones (`--comm`), currículum (`--curriculum`) y escalado a 8 y 16 drones | `train_mappo.py`, `swarm/scenarios.py`, `evaluate_mejoras.py` | 7.16 |
| Capa física 3D (PyBullet): inercia, empuje limitado, viento y colisiones por contacto | `swarm/fisica3d.py`, `evaluate_3d.py` | 7.16 |
| Ablación con 3 semillas (mapa, crítico, memoria, Kalman, recompensa, comunicación), gráficos con IC 95% y videos | `ablacion.py`, `figuras_mejoras.py`, `videos.py` | 7.16 |
| Entorno mínimo original (Anexo 7.13) | `drone_env.py` | Anexo |
| Tests automáticos | `tests/` | — |

### Modelo del entorno

- **Acciones** (5): quedarse (hover), arriba, abajo, izquierda, derecha.
- **Observación local** de cada dron: vector hacia su meta (según la posición *estimada* por sus sensores) y una ventana de 7×7 celdas con cinco capas: obstáculos fijos y bordes, obstáculos móviles ahora y en el paso anterior (velocidad), otros drones y celdas que ya visitó.
- **Recompensa**: −0,1 por paso, +1 por cada celda que se acerca a la meta (distancia real esquivando obstáculos), +10 al llegar, −5 por colisión, −0,5 por intentar salir de la grilla. En el enjambre, la recompensa es 50% individual y 50% compartida por el equipo.
- **Colisiones**: chocar contra un obstáculo, que un obstáculo móvil impacte al dron o que dos drones quieran ocupar la misma celda. Se cuentan y el dron no avanza (el episodio sigue).
- **Episodio**: termina cuando todos los drones llegan a su meta o se agota el límite de pasos.

---

## 💻 Cómo ejecutarlo

```bash
pip install -r requirements.txt
pytest -q                                   # tests (~5 s)

# Un dron (PPO, ~10 min por modelo en CPU)
python train.py --scenario dinamico         # 1M pasos; también: estatico, ruido_gps, ruido_kalman
# Enjambre (MAPPO / IPPO, ~15 min en CPU)
python train_mappo.py --scenario colaborativo
python train_mappo.py --scenario colaborativo --critic local

# Evaluación (100 episodios por escenario) → results/eval/*.csv y results/figures/*.png
python evaluate.py
python evaluate_seeds.py                    # variabilidad entre semillas de entrenamiento

# Segunda etapa
python train_mappo.py --mapa --paso -1.0    # enjambre con recompensa por tiempo
python evaluate_mejoras.py --jobs 4         # variantes, show, 8 y 16 drones → results/mejoras/
python evaluate_3d.py --jobs 4              # vuelo en física 3D con viento → results/fisica3d/
python ablacion.py --jobs 4                 # ablación con 3 semillas → results/ablacion/
python figuras_mejoras.py && python videos.py

# Visualización
python play.py --scenario show_luces        # ventana interactiva (teclas en pantalla)
python export_episodes.py                   # graba episodios para docs/index.html
python export_policies.py                   # redes para docs/simulador.html (se abre directo en el navegador)
python export_3d.py                         # vuelos de la física 3D para docs/entorno3d.html (necesita un servidor web: python -m http.server -d docs)
```

Los modelos entrenados ya están en `models/`, así que `evaluate.py`, `play.py` y el visor web funcionan sin volver a entrenar. Todo usa semillas fijas. Para reentrenar todos los modelos y regenerar todos los resultados de una vez: `./reproducir.sh` (~4 h en 4 núcleos).

---

## 📈 Resultados

Los números medidos con este código, la comparación contra A\* y el estado de cada hipótesis están en **[RESULTADOS.md](./RESULTADOS.md)**.

---

## 🛠️ Stack

Python 3.10+, Gymnasium, PettingZoo, Stable-Baselines3, PyTorch, NumPy, Pandas, SciPy, Matplotlib, Pygame.

El Trabajo Final propone AirSim para simulación 3D; este repositorio usa un simulador de grilla propio para que los experimentos se puedan reproducir en cualquier computadora sin GPU. Integrar AirSim queda como trabajo futuro. Para mostrar los resultados en un entorno realista sin GPU, `docs/entorno3d.html` dibuja en 3D (three.js) los vuelos que grabó la capa física PyBullet: los drones, el viento, los choques y los tiempos son los del episodio real; la ciudad, el parque y el bosque son decorado.

## Licencia

MIT
