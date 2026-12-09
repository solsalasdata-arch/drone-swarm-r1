# Resultados experimentales (reproducibles)

Todos los números de este documento salen del código de este repositorio. Para regenerarlos desde cero (reentrenar todo y evaluar, entre 1 y 2 h en 4 núcleos de CPU):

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
- **PPO + mapa / MAPPO + mapa**: las mismas redes, con 4 entradas más en la observación: para cada dirección (arriba, abajo, izquierda, derecha), cuánto cambia la distancia BFS a la meta sobre el mapa **estático** conocido (recortada a [−1, 1]; +1 si la dirección está bloqueada). Se calcula desde la posición estimada (con ruido, si el GPS es ruidoso) y no incluye obstáculos móviles ni otros drones: equivale a un plano de vuelo precargado, que el agente puede seguir o no. Los modelos con mapa se entrenan igual que los otros (`--mapa` en `train.py` y `train_mappo.py`).
- **A\* reactivo**: replanifica en cada paso con la posición actual de obstáculos móviles y otros drones. Es una línea base fuerte.
- **A\* plan fijo**: calcula una sola ruta al despegar con el mapa estático y la sigue sin volver a buscar, como un plan de vuelo precargado. Si el GPS ruidoso lo saca de la ruta, vuelve a ella por pasos libres de obstáculos fijos, sin retroceder en el avance. Es la línea base "heurística determinista" más cercana a la que describe la tesis.

> Importante: es una simulación de grilla 2D, no AirSim. Las cifras no se pueden comparar uno a uno con la Tabla 7.4 de la tesis; sirven para validar las hipótesis con un experimento reproducible.

---

## 1. Tabla general

Éxito = todos los drones llegan a su meta antes del límite de pasos. Tiempo de misión en pasos (si falla, cuenta el límite). "ms/decisión" es el tiempo de cómputo por dron y por paso, en CPU.

| Escenario | Método | Éxito | Colisiones / episodio | Tiempo de misión | ms/decisión |
|---|---|---|---|---|---|
| estatico | PPO | 98% | 0,00 | 14,2 ± 1,8 | 0,57 |
| estatico | PPO + mapa | 100% | 0,00 | 10,5 ± 0,5 | 0,57 |
| estatico | A\* reactivo | 100% | 0,00 | 10,5 ± 0,5 | 0,15 |
| estatico | A\* plan fijo | 100% | 0,00 | 10,5 ± 0,5 | 0,04 |
| dinamico | PPO | 99% | 0,47 ± 0,30 | 16,0 ± 1,9 | 0,81 |
| dinamico | PPO + mapa | 100% | 0,22 ± 0,11 | 11,8 ± 1,0 | 0,50 |
| dinamico | A\* reactivo | 100% | 0,29 ± 0,12 | 10,6 ± 0,6 | 0,15 |
| dinamico | A\* plan fijo | 99% | 4,37 ± 1,58 | 13,9 ± 1,7 | 0,05 |
| ruido_gps | PPO | 97% | 1,13 ± 0,41 | 22,0 ± 2,7 | 0,61 |
| ruido_gps | PPO + mapa | 99% | 0,74 ± 0,20 | 18,2 ± 1,8 | 0,60 |
| ruido_gps | A\* reactivo | 97% | 6,48 ± 1,59 | 23,3 ± 2,6 | 0,09 |
| ruido_gps | A\* plan fijo | 96% | 6,80 ± 1,34 | 26,3 ± 2,5 | 0,10 |
| ruido_kalman | PPO | 97% | 1,35 ± 0,49 | 20,6 ± 2,4 | 0,73 |
| ruido_kalman | PPO + mapa | 100% | 0,53 ± 0,19 | 14,7 ± 1,3 | 0,75 |
| ruido_kalman | A\* reactivo | 100% | 2,82 ± 0,89 | 13,7 ± 1,2 | 0,15 |
| ruido_kalman | A\* plan fijo | 98% | 6,16 ± 1,83 | 17,1 ± 2,1 | 0,09 |
| no_visto_grande | PPO | 87% | 7,51 ± 4,84 | 37,1 ± 7,1 | 0,66 |
| no_visto_grande | PPO + mapa | 100% | 0,46 ± 0,18 | 19,6 ± 1,7 | 0,58 |
| no_visto_grande | A\* reactivo | 100% | 1,00 ± 0,84 | 18,8 ± 1,5 | 0,20 |
| no_visto_grande | A\* plan fijo | 100% | 5,50 ± 1,62 | 20,8 ± 1,8 | 0,04 |
| no_visto_muros | PPO | 72% | 2,26 ± 1,88 | 45,9 ± 7,2 | 0,59 |
| no_visto_muros | PPO + mapa | 100% | 0,17 ± 0,11 | 16,1 ± 1,5 | 0,56 |
| no_visto_muros | A\* reactivo | 100% | 0,71 ± 0,43 | 15,2 ± 1,2 | 0,17 |
| no_visto_muros | A\* plan fijo | 99% | 3,24 ± 2,05 | 17,4 ± 2,4 | 0,03 |
| no_visto_rapido | PPO | 96% | 1,32 ± 0,40 | 19,3 ± 2,4 | 0,60 |
| no_visto_rapido | PPO + mapa | 100% | 0,68 ± 0,21 | 14,8 ± 1,6 | 0,55 |
| no_visto_rapido | A\* reactivo | 99% | 1,61 ± 1,08 | 13,0 ± 1,4 | 0,16 |
| no_visto_rapido | A\* plan fijo | 97% | 6,61 ± 1,95 | 15,7 ± 2,0 | 0,04 |
| colaborativo (4 drones) | MAPPO | 78% | 0,68 ± 0,21 | 40,8 ± 2,8 | 0,16 |
| colaborativo | MAPPO + mapa | 95% | 0,51 ± 0,24 | 36,0 ± 2,1 | 0,17 |
| colaborativo | IPPO | 80% | 0,88 ± 0,24 | 39,9 ± 2,7 | 0,13 |
| colaborativo | A\* reactivo | 97% | 1,45 ± 0,91 | 17,2 ± 1,8 | 0,09 |
| colaborativo | A\* plan fijo | 62% | 47,71 ± 11,95 | 32,6 ± 4,3 | 0,02 |
| show_luces (6 drones, formación V) | MAPPO | 74% | 0,64 ± 0,24 | 50,1 ± 1,7 | 0,11 |
| show_luces | MAPPO entrenado en 'colaborativo' | 45% | 1,27 ± 0,27 | 53,1 ± 1,9 | 0,11 |
| show_luces | MAPPO + mapa | 77% | 0,74 ± 0,19 | 48,0 ± 1,8 | 0,12 |
| show_luces | MAPPO + mapa entrenado en 'colaborativo' | 79% | 1,41 ± 0,64 | 41,6 ± 2,6 | 0,13 |
| show_luces | IPPO | 76% | 2,18 ± 0,35 | 47,3 ± 2,2 | 0,12 |
| show_luces | A\* reactivo | 99% | 2,19 ± 0,36 | 19,2 ± 1,1 | 0,11 |
| show_luces | A\* plan fijo | 46% | 48,31 ± 9,54 | 40,3 ± 4,3 | 0,02 |
| no_visto_enjambre | MAPPO | 71% | 1,82 ± 0,80 | 48,3 ± 3,6 | 0,16 |
| no_visto_enjambre | MAPPO + mapa (entrenado en colaborativo) | 83% | 1,27 ± 0,40 | 41,0 ± 3,5 | 0,17 |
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

### H1: el DRL reduce las colisiones al menos un 30% frente a métodos heurísticos → **se cumple frente a A\* con plan fijo en todos los escenarios; frente a A\* reactivo, con sensores ruidosos, con muros y en el show de luces**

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

Con la variante con mapa (mismos 100 episodios):

| Comparación | Colisiones DRL + mapa | Colisiones A\* | Cambio | p (t pareada) |
|---|---|---|---|---|
| dinamico, vs A\* plan fijo | 0,22 | 4,37 | −95% | < 0,001 |
| no_visto_grande / muros / rapido, vs A\* plan fijo | 0,46 / 0,17 / 0,68 | 5,50 / 3,24 / 6,61 | −92% / −95% / −90% | ≤ 0,004 |
| colaborativo / show / no_visto_enjambre, vs A\* plan fijo | 0,51 / 0,74 / 1,27 | 47,71 / 48,31 / 63,12 | −98% a −99% | < 0,001 |
| ruido_gps, vs A\* reactivo | 0,74 | 6,48 | −89% | < 0,001 |
| ruido_kalman, vs A\* reactivo | 0,53 | 2,82 | −81% | < 0,001 |
| no_visto_muros, vs A\* reactivo | 0,17 | 0,71 | −76% | 0,007 |
| show_luces, vs A\* reactivo | 0,74 | 2,19 | −66% | < 0,001 |
| colaborativo, vs A\* reactivo | 0,51 | 1,45 | −65% | 0,052 (no significativo) |
| dinamico / grande / rapido, vs A\* reactivo | 0,22 / 0,46 / 0,68 | 0,29 / 1,00 / 1,61 | −24% / −54% / −58% | 0,21 / 0,20 / 0,09 (no significativos) |

Con mapa, el DRL ya no es peor que A\* reactivo en ningún escenario en colisiones.

### H2: el DRL reduce el tiempo de misión → **se cumple parcialmente: con un dron y la variante con mapa, frente a A\* con plan fijo y frente a A\* reactivo con GPS ruidoso; en enjambre, no**

Sin mapa, A\* reactivo es más rápido en casi todos los escenarios (dinámico 10,6 vs 16,0 pasos; colaborativo 17,2 vs 40,8) y PPO solo le gana a A\* con plan fijo con GPS ruidoso (22,0 vs 26,3, −16%, p = 0,012).

La información del mapa estático corrige el principal motivo de lentitud (los desvíos y callejones sin salida). Con un dron, PPO + mapa:

| Escenario | PPO + mapa | A\* plan fijo | Cambio | p | A\* reactivo | Cambio | p |
|---|---|---|---|---|---|---|---|
| dinamico | 11,8 | 13,9 | −15% | 0,004 | 10,6 | +12% | 0,001 |
| ruido_gps | 18,2 | 26,3 | −31% | < 0,001 | 23,3 | −22% | < 0,001 |
| ruido_kalman | 14,7 | 17,1 | −14% | 0,006 | 13,7 | +7% | 0,10 (n.s.) |
| no_visto_grande | 19,6 | 20,8 | −5% | 0,13 (n.s.) | 18,8 | +5% | 0,17 (n.s.) |
| no_visto_muros | 16,1 | 17,4 | −7% | 0,22 (n.s.) | 15,2 | +7% | < 0,001 |
| no_visto_rapido | 14,8 | 15,7 | −6% | 0,38 (n.s.) | 13,0 | +13% | 0,02 |

En el enjambre, MAPPO + mapa baja el tiempo frente a MAPPO (colaborativo 40,8 → 36,0, −12%, p = 0,004) pero sigue siendo unas 2 veces más lento que A\* reactivo (17,2 pasos). Frente a A\* con plan fijo solo es más rápido en el enjambre no visto (41,0 vs 54,2, −24%, p < 0,001); en colaborativo la diferencia no es significativa y en el show es 19% más lento. Los drones DRL ceden el paso y esperan, lo que reduce choques pero alarga la misión.

### H3: la fusión de sensores con Kalman da robustez frente al ruido → **se cumple para los planificadores A\*; el DRL es robusto con o sin Kalman**

Con el mismo ruido de GPS en ambos casos (misma secuencia aleatoria):
- Error medio de posición: 1,24 celdas con GPS crudo → 0,47–0,51 con Kalman (−60%).
- A\* reactivo: colisiones 6,48 → 2,82 (−56%), tiempo 23,3 → 13,7 pasos (−41%) y éxito 97% → 100%.
- PPO: 97% de éxito en ambos casos y colisiones similares (1,13 vs 1,35). La política aprende a compensar el ruido usando la ventana local del LIDAR, que es relativa al dron.
- PPO + mapa: la pista del mapa se calcula desde la posición estimada, así que el filtro sí le sirve: colisiones 0,74 → 0,53 y tiempo 18,2 → 14,7 pasos, con 99% → 100% de éxito.
- A\* con plan fijo también mejora con Kalman, sobre todo en tiempo: éxito 96% → 98%, colisiones 6,80 → 6,16 y tiempo 26,3 → 17,1 pasos (−35%).

### H4: más de 80% de éxito en escenarios no vistos → **sin mapa, 2 de 5; con mapa, 4 de 5 (el quinto queda en 79%)**

| Escenario no visto | Modelo (entrenado en) | Sin mapa | Con mapa | Con mapa, media en 3 semillas | ¿> 80% con mapa? |
|---|---|---|---|---|---|
| no_visto_rapido (obstáculos más rápidos y más numerosos) | PPO (dinamico) | 96% | 100% | 99,3% | Sí |
| no_visto_grande (grilla 16×16, más densa) | PPO (dinamico) | 87% | 100% | 100% | Sí |
| no_visto_muros (muros con huecos) | PPO (dinamico) | 72% | 100% | 100% | Sí |
| no_visto_enjambre (formación en cuadrado, más obstáculos) | MAPPO (colaborativo) | 71% | 83% | 80,7% | Sí |
| show_luces (6 drones, formación V) | MAPPO (colaborativo) | 45% | 79% | 79,7% | No (en el límite) |

Sin mapa, la política solo ve su ventana de 7×7 y no planifica a largo plazo: los muros largos generan callejones sin salida que A\* resuelve porque conoce el mapa completo. Con la pista del mapa estático, un dron generaliza a todos los escenarios no vistos; en el enjambre, lo que queda de error se debe a la coordinación entre drones (bloqueos mutuos cerca de las metas), que la pista no resuelve. En el enjambre no visto, el aumento de 71% a 83% queda en el límite de la significación (McNemar p = 0,050 frente a MAPPO sin mapa, 22 contra 10 episodios discordantes).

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
| PPO + mapa dinamico | dinamico | 99,7% ± 0,6 | 0,34 ± 0,13 | 12,1 ± 0,3 |
| PPO + mapa dinamico | no_visto_grande | 100% ± 0 | 0,42 ± 0,10 | 19,3 ± 0,4 |
| PPO + mapa dinamico | no_visto_muros | 100% ± 0 | 0,17 ± 0,04 | 16,0 ± 0,3 |
| PPO + mapa dinamico | no_visto_rapido | 99,3% ± 0,6 | 0,85 ± 0,15 | 15,2 ± 0,4 |
| MAPPO + mapa colaborativo | colaborativo | 94,7% ± 0,6 | 0,87 ± 0,34 | 34,6 ± 1,3 |
| MAPPO + mapa colaborativo | show_luces (transferido) | 79,7% ± 1,2 | 1,40 ± 0,40 | 43,7 ± 1,9 |
| MAPPO + mapa colaborativo | no_visto_enjambre | 80,7% ± 2,5 | 1,40 ± 0,23 | 41,6 ± 2,1 |

La variante con mapa también es más estable entre semillas (desvíos de éxito de 0 a 2,5 puntos, contra 0,6 a 7,5 sin mapa).

---

## 4. Ablaciones

**Crítico centralizado (MAPPO) vs crítico local (IPPO).** Con este presupuesto, el crítico centralizado no mostró ventaja: IPPO logró 80% en colaborativo contra 78% de MAPPO, 74% contra 71% en el escenario no visto, y 76% contra 45% al transferirse al show de luces. Las diferencias en los escenarios de entrenamiento están dentro de la variabilidad entre semillas. Coincide con lo reportado por de Witt et al. (2020) y Yu et al. (2022), donde IPPO resulta competitivo en tareas cooperativas sencillas.

**Información global del mapa (pista BFS).** Es la mejora que más aporta. Comparación pareada contra el mismo método sin mapa (100 episodios): éxito en no_visto_muros 72% → 100% (McNemar p < 0,001), no_visto_grande 87% → 100% (p < 0,001), colaborativo 78% → 95% (p < 0,001), no_visto_enjambre 71% → 83% (p = 0,050, en el límite); tiempo en dinámico 16,0 → 11,8 pasos (−26%, p < 0,001). En el show de luces con su propio entrenamiento no cambia (74% → 77%, n.s.), pero transferido desde colaborativo pasa de 45% a 79% (McNemar p < 0,001). El costo por decisión no cambia (~0,5–0,75 ms), porque la pista se calcula con un BFS por episodio y una consulta por paso.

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
| Éxito del 92% | 97–99% con un dron (100% con mapa); 78–80% en enjambre de 4 (95% con mapa); 74–77% en el show de 6 | Con un dron y en el enjambre con mapa se supera; en el show queda por debajo |
| Colisiones −81% (4,2 → 0,8) | −78% a −99% vs A\* plan fijo; −52% a −83% vs A\* reactivo con ruido o en el show; sin diferencia significativa vs A\* reactivo en dinámico y colaborativo | Se reproduce frente al heurístico con plan fijo |
| Tiempo de misión −22% vs A\* | Con mapa y un dron: −14% a −31% vs A\* plan fijo (3 escenarios) y −22% vs A\* reactivo con GPS ruidoso; en el resto, igual o más lento; el enjambre es ~2 veces más lento que A\* reactivo | Se reproduce solo con un dron |
| 85% de eficacia en escenario no visto | Sin mapa: 96%, 87%, 72%, 71%, 45%. Con mapa: 100%, 100%, 100%, 83%, 79% | Con mapa se reproduce en 4 de 5 |
| Planificación 45 → 18 ms | PPO ~0,5–0,75 ms/decisión (MAPPO ~0,1 ms), A\* 0,03–0,2 ms en grillas de 10 a 16 celdas | En grillas pequeñas A\* es más rápido; el costo de A\* crece con el tamaño del mapa y el de la red no |

## 6. Limitaciones

- Grilla 2D discreta en vez de simulación 3D (AirSim queda como trabajo futuro).
- Sin la pista del mapa, la política solo ve una ventana local de 7×7 y falla en laberintos y muros largos. La variante con mapa supone que el mapa estático se conoce de antemano (como en un show de luces o un depósito), lo que no vale para exploración de zonas desconocidas.
- En el enjambre, DRL sigue siendo más lento y con menos éxito que A\* reactivo centralizado, que conoce la posición de todos los drones en cada paso.
- Presupuestos de entrenamiento chicos (≤ 1M de pasos) por correr en CPU; con más entrenamiento, el enjambre probablemente mejore.
- No se modela energía de batería; el largo de la ruta (`largo_ruta` en los CSV) sirve como aproximación.
