# Resultados experimentales (reproducibles)

Todos los números de este documento salen del código de este repositorio. Para regenerarlos desde cero (reentrenar todo y evaluar, ~1 h en 4 núcleos de CPU):

```bash
./reproducir.sh
```

O solo la evaluación, con los modelos ya entrenados de `models/`:

```bash
python evaluate.py          # results/eval/resumen.csv, pruebas_estadisticas.csv, episodios.csv
python evaluate_seeds.py    # results/eval/semillas_resumen.csv
```

**Protocolo.** 100 episodios por escenario y por método, con las mismas 100 semillas de evaluación (10000 a 10099) para todos los métodos. Ninguna de esas semillas se usó en el entrenamiento. Cada semilla fija el mapa, las metas, el movimiento de los obstáculos y el ruido de cada sensor con generadores aleatorios separados, así que todos los métodos enfrentan exactamente el mismo mundo y las comparaciones son **pareadas**: t de Student pareada para colisiones y tiempo de misión, y McNemar exacta para el éxito, con α = 0,05. Los intervalos de la tabla general son de 95% (±1,96·σ/√n). Las políticas DRL se ejecutan de forma estocástica, como se entrenaron, con la semilla de muestreo fijada por episodio.

**Presupuesto de entrenamiento** (CPU, sin GPU): PPO 1.000.000 de pasos por modelo (~8 min); MAPPO / IPPO 800.000 pasos de entorno (~13 a 20 min, 4 a 6 drones).

**Métodos comparados.**
- **PPO**: un dron, Stable-Baselines3, red 128×128.
- **MAPPO**: enjambre, actor compartido con observación local y crítico centralizado con el estado global (CTDE).
- **IPPO**: igual que MAPPO pero con crítico local (ablación: mide cuánto aporta el crítico centralizado).
- **A\* reactivo**: replanifica en cada paso con la posición actual de obstáculos móviles y otros drones. Es una línea base fuerte.
- **A\* plan fijo**: calcula una sola ruta al despegar con el mapa estático y la sigue sin volver a buscar, como un plan de vuelo precargado. Si el GPS ruidoso lo saca de la ruta, vuelve a ella por pasos libres de obstáculos fijos, sin retroceder en el avance. Es la línea base "heurística determinista" más cercana a la que describe la tesis.

> Importante: es una simulación de grilla 2D, no AirSim. Las cifras no se pueden comparar uno a uno con la Tabla 7.4 de la tesis; sirven para validar las hipótesis con un experimento reproducible.

---

## 1. Tabla general

Éxito = todos los drones llegan a su meta antes del límite de pasos. Tiempo de misión en pasos (si falla, cuenta el límite). "ms/decisión" es el tiempo de cómputo por dron y por paso, en CPU.

| Escenario | Método | Éxito | Colisiones / episodio | Tiempo de misión | ms/decisión |
|---|---|---|---|---|---|
| estatico | PPO | 98% | 0,00 | 14,2 ± 1,8 | 0,57 |
| estatico | A\* reactivo | 100% | 0,00 | 10,5 ± 0,5 | 0,15 |
| estatico | A\* plan fijo | 100% | 0,00 | 10,5 ± 0,5 | 0,04 |
| dinamico | PPO | 99% | 0,47 ± 0,30 | 16,0 ± 1,9 | 0,81 |
| dinamico | A\* reactivo | 100% | 0,29 ± 0,12 | 10,6 ± 0,6 | 0,15 |
| dinamico | A\* plan fijo | 99% | 4,37 ± 1,58 | 13,9 ± 1,7 | 0,05 |
| ruido_gps | PPO | 97% | 1,13 ± 0,41 | 22,0 ± 2,7 | 0,61 |
| ruido_gps | A\* reactivo | 97% | 6,48 ± 1,59 | 23,3 ± 2,6 | 0,09 |
| ruido_gps | A\* plan fijo | 96% | 6,80 ± 1,34 | 26,3 ± 2,5 | 0,10 |
| ruido_kalman | PPO | 97% | 1,35 ± 0,49 | 20,6 ± 2,4 | 0,73 |
| ruido_kalman | A\* reactivo | 100% | 2,82 ± 0,89 | 13,7 ± 1,2 | 0,15 |
| ruido_kalman | A\* plan fijo | 98% | 6,16 ± 1,83 | 17,1 ± 2,1 | 0,09 |
| no_visto_grande | PPO | 87% | 7,51 ± 4,84 | 37,1 ± 7,1 | 0,66 |
| no_visto_grande | A\* reactivo | 100% | 1,00 ± 0,84 | 18,8 ± 1,5 | 0,20 |
| no_visto_grande | A\* plan fijo | 100% | 5,50 ± 1,62 | 20,8 ± 1,8 | 0,04 |
| no_visto_muros | PPO | 72% | 2,26 ± 1,88 | 45,9 ± 7,2 | 0,59 |
| no_visto_muros | A\* reactivo | 100% | 0,71 ± 0,43 | 15,2 ± 1,2 | 0,17 |
| no_visto_muros | A\* plan fijo | 99% | 3,24 ± 2,05 | 17,4 ± 2,4 | 0,03 |
| no_visto_rapido | PPO | 96% | 1,32 ± 0,40 | 19,3 ± 2,4 | 0,60 |
| no_visto_rapido | A\* reactivo | 99% | 1,61 ± 1,08 | 13,0 ± 1,4 | 0,16 |
| no_visto_rapido | A\* plan fijo | 97% | 6,61 ± 1,95 | 15,7 ± 2,0 | 0,04 |
| colaborativo (4 drones) | MAPPO | 78% | 0,68 ± 0,21 | 40,8 ± 2,8 | 0,16 |
| colaborativo | IPPO | 80% | 0,88 ± 0,24 | 39,9 ± 2,7 | 0,13 |
| colaborativo | A\* reactivo | 97% | 1,45 ± 0,91 | 17,2 ± 1,8 | 0,09 |
| colaborativo | A\* plan fijo | 62% | 47,71 ± 11,95 | 32,6 ± 4,3 | 0,02 |
| show_luces (6 drones, formación V) | MAPPO | 74% | 0,64 ± 0,24 | 50,1 ± 1,7 | 0,11 |
| show_luces | MAPPO entrenado en 'colaborativo' | 45% | 1,27 ± 0,27 | 53,1 ± 1,9 | 0,11 |
| show_luces | IPPO | 76% | 2,18 ± 0,35 | 47,3 ± 2,2 | 0,12 |
| show_luces | A\* reactivo | 99% | 2,19 ± 0,36 | 19,2 ± 1,1 | 0,11 |
| show_luces | A\* plan fijo | 46% | 48,31 ± 9,54 | 40,3 ± 4,3 | 0,02 |
| no_visto_enjambre | MAPPO | 71% | 1,82 ± 0,80 | 48,3 ± 3,6 | 0,16 |
| no_visto_enjambre | IPPO | 74% | 2,94 ± 1,33 | 44,1 ± 3,7 | 0,16 |
| no_visto_enjambre | A\* reactivo | 99% | 2,04 ± 1,28 | 17,0 ± 1,9 | 0,09 |
| no_visto_enjambre | A\* plan fijo | 28% | 63,12 ± 9,08 | 54,2 ± 5,0 | 0,01 |

En show_luces, la fila "IPPO" es el modelo IPPO entrenado en 'colaborativo' y aplicado sin reentrenar. Una política aleatoria logra entre 0% y 9% de éxito en todos los escenarios (ver `results/eval/resumen.csv`).

![Comparación un dron](results/figures/comparacion_un_dron.png)
![Comparación enjambre](results/figures/comparacion_enjambre.png)
![Curvas de aprendizaje](results/figures/curvas_aprendizaje.png)

---

## 2. Hipótesis

Todas las pruebas son pareadas sobre los mismos 100 episodios (`results/eval/pruebas_estadisticas.csv`).

### H1: el DRL reduce las colisiones al menos un 30% frente a métodos heurísticos → **se cumple frente a A\* con plan fijo; frente a A\* reactivo, solo con sensores ruidosos y en el show de luces**

| Comparación | Colisiones DRL | Colisiones A\* | Cambio | p (t pareada) |
|---|---|---|---|---|
| dinamico, vs A\* plan fijo | 0,47 | 4,37 | −89% | < 0,001 |
| ruido_gps, vs A\* plan fijo | 1,13 | 6,80 | −83% | < 0,001 |
| colaborativo, vs A\* plan fijo | 0,68 | 47,71 | −99% | < 0,001 |
| show_luces, vs A\* plan fijo | 0,64 | 48,31 | −99% | < 0,001 |
| ruido_gps, vs A\* reactivo | 1,13 | 6,48 | −83% | < 0,001 |
| ruido_kalman, vs A\* reactivo | 1,35 | 2,82 | −52% | 0,002 |
| show_luces, vs A\* reactivo | 0,64 | 2,19 | −71% | < 0,001 |
| colaborativo, vs A\* reactivo | 0,68 | 1,45 | −53% | 0,11 (no significativo) |
| dinamico, vs A\* reactivo | 0,47 | 0,29 | +62% | 0,28 (no significativo) |
| no_visto_grande, vs A\* reactivo | 7,51 | 1,00 | mucho peor | 0,01 |

### H2: el DRL reduce el tiempo de misión → **no se cumple frente a A\* reactivo; frente a A\* con plan fijo, solo con GPS ruidoso**

A\* reactivo encuentra la ruta más corta y es más rápido en casi todos los escenarios (por ejemplo, dinámico 10,6 vs 16,0 pasos; colaborativo 17,2 vs 40,8). Con GPS ruidoso, PPO y A\* reactivo empatan (22,0 vs 23,3 pasos, p = 0,48). Frente a A\* con plan fijo, PPO es 16% más rápido con GPS ruidoso (22,0 vs 26,3, p = 0,012); en el resto de los escenarios la diferencia no es significativa o favorece a A\*. En el enjambre, los drones DRL ceden el paso y esperan más, lo que reduce choques pero alarga la misión.

### H3: la fusión de sensores con Kalman da robustez frente al ruido → **se cumple para los planificadores A\*; el DRL es robusto con o sin Kalman**

Con el mismo ruido de GPS en ambos casos (misma secuencia aleatoria):
- Error medio de posición: 1,24 celdas con GPS crudo → 0,47–0,51 con Kalman (−60%).
- A\* reactivo: colisiones 6,48 → 2,82 (−56%), tiempo 23,3 → 13,7 pasos (−41%) y éxito 97% → 100%.
- PPO: 97% de éxito en ambos casos y colisiones similares (1,13 vs 1,35). La política aprende a compensar el ruido usando la ventana local del LIDAR, que es relativa al dron.
- A\* con plan fijo también mejora con Kalman, sobre todo en tiempo: éxito 96% → 98%, colisiones 6,80 → 6,16 y tiempo 26,3 → 17,1 pasos (−35%).

### H4: más de 80% de éxito en escenarios no vistos → **se cumple parcialmente (en 2 de 5 escenarios)**

| Escenario no visto | Modelo | Éxito | Media en 3 semillas | ¿> 80%? |
|---|---|---|---|---|
| no_visto_rapido (obstáculos más rápidos y más numerosos) | PPO entrenado en dinamico | 96% | 97,0% | Sí |
| no_visto_grande (grilla 16×16, más densa) | PPO entrenado en dinamico | 87% | 87,3% | Sí |
| no_visto_muros (muros con huecos) | PPO entrenado en dinamico | 72% | 68,3% | No |
| no_visto_enjambre (formación en cuadrado, más obstáculos) | MAPPO entrenado en colaborativo | 71% | 70,3% | No |
| show_luces (6 drones, formación V) | MAPPO entrenado en colaborativo | 45% | 53,7% | No |

La política aprende a esquivar lo que ve en su ventana de 7×7, pero no planifica a largo plazo: los muros largos generan callejones sin salida que A\* resuelve porque conoce el mapa completo.

---

## 3. Variabilidad entre semillas de entrenamiento

Tres entrenamientos independientes de cada modelo (semillas 0, 1 y 2), 100 episodios cada uno (`results/eval/semillas_resumen.csv`):

| Modelo | Escenario | Éxito (media ± desvío) | Colisiones | Tiempo |
|---|---|---|---|---|
| PPO dinamico | dinamico | 97,0% ± 2,0 | 0,63 ± 0,17 | 17,3 ± 1,5 |
| PPO dinamico | no_visto_grande | 87,3% ± 0,6 | 6,90 ± 0,55 | 36,5 ± 0,6 |
| PPO dinamico | no_visto_muros | 68,3% ± 4,0 | 2,19 ± 0,28 | 47,6 ± 2,8 |
| PPO dinamico | no_visto_rapido | 97,0% ± 1,0 | 1,21 ± 0,19 | 19,0 ± 0,9 |
| MAPPO colaborativo | colaborativo | 82,0% ± 3,5 | 0,84 ± 0,25 | 38,9 ± 1,7 |
| MAPPO colaborativo | show_luces (transferido) | 53,7% ± 7,5 | 1,79 ± 0,48 | 50,1 ± 2,7 |
| MAPPO colaborativo | no_visto_enjambre | 70,3% ± 6,0 | 2,11 ± 0,46 | 48,2 ± 2,4 |

---

## 4. Ablaciones

**Crítico centralizado (MAPPO) vs crítico local (IPPO).** Con este presupuesto, el crítico centralizado no mostró ventaja: IPPO logró 80% en colaborativo contra 78% de MAPPO, 74% contra 71% en el escenario no visto, y 76% contra 45% al transferirse al show de luces. Las diferencias en los escenarios de entrenamiento están dentro de la variabilidad entre semillas. Coincide con lo reportado por de Witt et al. (2020) y Yu et al. (2022), donde IPPO resulta competitivo en tareas cooperativas sencillas.

**Memoria de celdas visitadas.** Agregar a la observación una capa con las celdas que el dron ya visitó mejoró la generalización. Esta comparación se midió con una versión anterior del simulador (antes de separar los generadores aleatorios), con el mismo protocolo de 100 episodios:

| Escenario | Sin memoria | Con memoria |
|---|---|---|
| dinamico (PPO) | 98% | 99% |
| no_visto_grande (PPO) | 83% | 87% |
| no_visto_muros (PPO) | 42% | 58% |
| colaborativo (MAPPO) | 73% | 84% |
| no_visto_enjambre (MAPPO) | 57% | 67% |

---

## 5. Comparación con las cifras de la tesis (Tabla 7.4 y slides)

| Afirmación en la tesis | Medido aquí | Comentario |
|---|---|---|
| Éxito del 92% | 97–99% con un dron; 78–80% en enjambre de 4; 74–76% en el show de 6 | Con un dron se supera; con enjambre queda por debajo |
| Colisiones −81% (4,2 → 0,8) | −78% a −99% vs A\* plan fijo; −52% a −83% vs A\* reactivo con ruido o en el show; sin diferencia significativa vs A\* reactivo en dinámico y colaborativo | Se reproduce frente al heurístico con plan fijo |
| Tiempo de misión −22% vs A\* | −16% solo con GPS ruidoso vs A\* plan fijo; en el resto, igual o más lento | No se reproduce en general |
| 85% de eficacia en escenario no visto | 96% y 87% en 2 escenarios de un dron; 72% con muros; 71% en enjambre | Se reproduce parcialmente |
| Planificación 45 → 18 ms | PPO ~0,5–0,75 ms/decisión (MAPPO ~0,1 ms), A\* 0,03–0,2 ms en grillas de 10 a 16 celdas | En grillas pequeñas A\* es más rápido; el costo de A\* crece con el tamaño del mapa y el de la red no |

## 6. Limitaciones

- Grilla 2D discreta en vez de simulación 3D (AirSim queda como trabajo futuro).
- La política solo ve una ventana local de 7×7: no tiene un mapa global, y por eso falla en laberintos y muros largos.
- Presupuestos de entrenamiento chicos (≤ 1M de pasos) por correr en CPU; con más entrenamiento, el enjambre probablemente mejore.
- No se modela energía de batería; el largo de la ruta (`largo_ruta` en los CSV) sirve como aproximación.
