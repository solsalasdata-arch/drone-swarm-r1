# Resultados experimentales (reproducibles)

Todos los números de este documento salen del código de este repositorio y se regeneran con:

```bash
python evaluate.py          # results/eval/resumen.csv, pruebas_estadisticas.csv, episodios.csv
python evaluate_seeds.py    # results/eval/semillas_resumen.csv
```

**Protocolo.** 100 episodios por escenario y por método, con las mismas 100 semillas de evaluación (10000 a 10099) para todos los métodos. Ninguna de esas semillas se usó en el entrenamiento. Las políticas DRL se ejecutan de forma estocástica, como se entrenaron. Los intervalos son de 95% (±1,96·σ/√n). Las comparaciones usan la prueba t de Welch (colisiones, tiempo de misión) y la prueba exacta de Fisher (tasa de éxito), con α = 0,05.

**Presupuesto de entrenamiento** (CPU, sin GPU): PPO 1.000.000 de pasos por modelo (~8 min); MAPPO / IPPO 800.000 pasos de entorno (~13 min, 4 a 6 drones).

**Métodos comparados.**
- **PPO**: un dron, Stable-Baselines3, red 128×128.
- **MAPPO**: enjambre, actor compartido con observación local y crítico centralizado con el estado global (CTDE).
- **IPPO**: igual que MAPPO pero con crítico local (ablación: mide cuánto aporta el crítico centralizado).
- **A\* reactivo**: replanifica en cada paso con la posición actual de obstáculos móviles y otros drones. Es una línea base fuerte.
- **A\* plan fijo**: planifica una sola vez al despegar con el mapa estático, como un plan de vuelo precargado. Es la línea base "heurística determinista" más cercana a la que describe la tesis.

> Importante: es una simulación de grilla 2D, no AirSim. Las cifras no se pueden comparar uno a uno con la Tabla 7.4 de la tesis; sirven para validar las hipótesis con un experimento reproducible.

---

## 1. Tabla general

Éxito = todos los drones llegan a su meta antes del límite de pasos. Tiempo de misión en pasos (si falla, cuenta el límite). "ms/decisión" es el tiempo de cómputo por dron y por paso, en CPU.

| Escenario | Método | Éxito | Colisiones / episodio | Tiempo de misión | ms/decisión |
|---|---|---|---|---|---|
| estatico | PPO | 98% | 0,03 ± 0,04 | 12,8 ± 1,7 | 0,39 |
| estatico | A\* reactivo | 100% | 0,00 | 9,6 ± 0,5 | 0,07 |
| estatico | A\* plan fijo | 100% | 0,00 | 9,6 ± 0,5 | 0,03 |
| dinamico | PPO | 100% | 0,56 ± 0,36 | 14,7 ± 1,4 | 0,47 |
| dinamico | A\* reactivo | 100% | 0,33 ± 0,14 | 11,1 ± 0,7 | 0,10 |
| dinamico | A\* plan fijo | 98% | 4,30 ± 1,57 | 13,7 ± 1,7 | 0,03 |
| ruido_gps | PPO | 98% | 0,85 ± 0,30 | 19,3 ± 2,2 | 0,51 |
| ruido_gps | A\* reactivo | 100% | 6,02 ± 1,12 | 21,9 ± 1,8 | 0,09 |
| ruido_gps | A\* plan fijo | 98% | 8,79 ± 1,79 | 23,9 ± 2,4 | 0,08 |
| ruido_kalman | PPO | 98% | 0,82 ± 0,26 | 18,3 ± 2,1 | 0,61 |
| ruido_kalman | A\* reactivo | 100% | 2,11 ± 0,50 | 13,7 ± 1,0 | 0,17 |
| ruido_kalman | A\* plan fijo | 100% | 4,84 ± 1,24 | 15,1 ± 1,4 | 0,06 |
| no_visto_grande | PPO | 90% | 10,82 ± 6,04 | 32,4 ± 6,1 | 0,51 |
| no_visto_grande | A\* reactivo | 100% | 0,61 ± 0,29 | 17,7 ± 1,1 | 0,22 |
| no_visto_grande | A\* plan fijo | 100% | 6,85 ± 2,21 | 21,5 ± 2,5 | 0,03 |
| no_visto_muros | PPO | 54% | 2,21 ± 1,04 | 58,4 ± 8,0 | 0,57 |
| no_visto_muros | A\* reactivo | 100% | 1,05 ± 0,45 | 16,4 ± 1,3 | 0,21 |
| no_visto_muros | A\* plan fijo | 100% | 3,41 ± 1,17 | 18,1 ± 1,8 | 0,03 |
| no_visto_rapido | PPO | 100% | 1,18 ± 0,50 | 15,4 ± 1,3 | 0,58 |
| no_visto_rapido | A\* reactivo | 99% | 1,35 ± 0,94 | 12,6 ± 1,3 | 0,12 |
| no_visto_rapido | A\* plan fijo | 94% | 6,72 ± 2,36 | 15,6 ± 2,4 | 0,03 |
| colaborativo (4 drones) | MAPPO | 86% | 1,12 ± 0,32 | 37,0 ± 2,6 | 0,11 |
| colaborativo | IPPO | 92% | 0,82 ± 0,24 | 34,2 ± 2,3 | 0,17 |
| colaborativo | A\* reactivo | 99% | 1,14 ± 0,23 | 17,4 ± 1,7 | 0,10 |
| colaborativo | A\* plan fijo | 62% | 45,19 ± 10,81 | 33,5 ± 4,2 | 0,01 |
| show_luces (6 drones, formación V) | MAPPO | 70% | 0,87 ± 0,31 | 50,2 ± 1,8 | 0,10 |
| show_luces | MAPPO entrenado en 'colaborativo' | 27% | 1,49 ± 0,38 | 56,4 ± 1,4 | 0,12 |
| show_luces | IPPO entrenado en 'colaborativo' | 73% | 1,59 ± 0,30 | 47,9 ± 2,1 | 0,10 |
| show_luces | A\* reactivo | 99% | 2,11 ± 0,36 | 18,4 ± 1,2 | 0,10 |
| show_luces | A\* plan fijo | 53% | 44,36 ± 10,06 | 36,8 ± 4,3 | 0,02 |
| no_visto_enjambre | MAPPO | 80% | 2,19 ± 0,85 | 45,6 ± 3,2 | 0,10 |
| no_visto_enjambre | IPPO | 74% | 3,15 ± 1,25 | 48,3 ± 3,6 | 0,14 |
| no_visto_enjambre | A\* reactivo | 97% | 3,01 ± 1,88 | 17,2 ± 2,1 | 0,07 |
| no_visto_enjambre | A\* plan fijo | 36% | 71,63 ± 12,85 | 49,3 ± 5,5 | 0,01 |

Una política aleatoria logra entre 0% y 6% de éxito en todos los escenarios (ver `results/eval/resumen.csv`).

![Comparación un dron](results/figures/comparacion_un_dron.png)
![Comparación enjambre](results/figures/comparacion_enjambre.png)
![Curvas de aprendizaje](results/figures/curvas_aprendizaje.png)

---

## 2. Hipótesis

### H1: el DRL reduce las colisiones al menos un 30% frente a métodos heurísticos → **se cumple frente a A\* con plan fijo; frente a A\* reactivo, solo con sensores ruidosos y en el show de luces**

| Comparación | Colisiones DRL | Colisiones A\* | Cambio | p (Welch) |
|---|---|---|---|---|
| dinamico, vs A\* plan fijo | 0,56 | 4,30 | −87% | < 0,001 |
| ruido_gps, vs A\* reactivo | 0,85 | 6,02 | −86% | < 0,001 |
| ruido_kalman, vs A\* reactivo | 0,82 | 2,11 | −61% | < 0,001 |
| colaborativo, vs A\* plan fijo | 1,12 | 45,19 | −98% | < 0,001 |
| show_luces, vs A\* reactivo | 0,87 | 2,11 | −59% | < 0,001 |
| dinamico, vs A\* reactivo | 0,56 | 0,33 | +70% | 0,24 (sin diferencia significativa) |
| colaborativo, vs A\* reactivo | 1,12 | 1,14 | −2% | 0,92 (sin diferencia significativa) |
| no_visto_grande, vs A\* reactivo | 10,82 | 0,61 | mucho peor | 0,001 |

### H2: el DRL reduce el tiempo de misión → **no se cumple en general**

A\* reactivo encuentra la ruta más corta y es más rápido en casi todos los escenarios (por ejemplo, dinámico 11,1 vs 14,7 pasos; colaborativo 17,4 vs 37,0). Las excepciones son con GPS ruidoso: PPO tarda 19,3 pasos contra 21,9 de A\* reactivo (−12%, p = 0,075, no significativo) y 23,9 de A\* plan fijo (−19%, p = 0,006). En el enjambre, los drones DRL ceden el paso y esperan más, lo que reduce choques pero alarga la misión.

### H3: la fusión de sensores con Kalman da robustez frente al ruido → **se cumple**

- Error medio de posición: 1,26 celdas con GPS crudo → 0,49 con Kalman (−61%).
- A\* reactivo: colisiones 6,02 → 2,11 (−65%) y tiempo 21,9 → 13,7 pasos (−37%) al pasar de GPS crudo a Kalman.
- PPO ya es robusto al ruido sin Kalman (0,85 vs 0,82 colisiones y 98% de éxito en ambos casos): la política aprende a compensar el ruido usando la ventana local del LIDAR, que es relativa al dron.

### H4: más de 80% de éxito en escenarios no vistos → **se cumple parcialmente**

| Escenario no visto | Modelo | Éxito | ¿> 80%? |
|---|---|---|---|
| no_visto_rapido (obstáculos más rápidos y más numerosos) | PPO entrenado en dinamico | 100% | Sí |
| no_visto_grande (grilla 16×16, más densa) | PPO entrenado en dinamico | 90% | Sí |
| no_visto_muros (muros con huecos) | PPO entrenado en dinamico | 54% | No |
| no_visto_enjambre (formación en cuadrado, más obstáculos) | MAPPO entrenado en colaborativo | 80% | En el límite (74,7% de media en 3 semillas) |
| show_luces (6 drones, formación V) | MAPPO entrenado en colaborativo | 27% | No |

La política aprende a esquivar lo que ve en su ventana de 7×7, pero no planifica a largo plazo: los muros largos generan callejones sin salida que A\* resuelve porque conoce el mapa completo.

---

## 3. Variabilidad entre semillas de entrenamiento

Tres entrenamientos independientes de cada modelo (semillas 0, 1 y 2), 100 episodios cada uno (`results/eval/semillas_resumen.csv`):

| Modelo | Escenario | Éxito (media ± desvío) | Colisiones | Tiempo |
|---|---|---|---|---|
| PPO dinamico | dinamico | 100,0% ± 0,0 | 0,37 ± 0,17 | 14,9 ± 0,6 |
| PPO dinamico | no_visto_grande | 90,7% ± 1,2 | 10,37 ± 0,72 | 33,6 ± 1,0 |
| PPO dinamico | no_visto_muros | 57,3% ± 4,2 | 1,61 ± 0,52 | 56,0 ± 2,1 |
| PPO dinamico | no_visto_rapido | 99,0% ± 1,0 | 1,06 ± 0,37 | 16,1 ± 0,7 |
| MAPPO colaborativo | colaborativo | 88,0% ± 2,6 | 1,04 ± 0,07 | 36,7 ± 0,4 |
| MAPPO colaborativo | show_luces (transferido) | 49,0% ± 19,3 | 1,37 ± 0,29 | 51,7 ± 4,6 |
| MAPPO colaborativo | no_visto_enjambre | 74,7% ± 4,6 | 3,38 ± 1,23 | 47,4 ± 2,1 |

Los resultados de un dron son estables entre semillas. La transferencia del enjambre a una formación distinta varía mucho (de 27% a 70% según la semilla).

---

## 4. Ablaciones

**Crítico centralizado (MAPPO) vs crítico local (IPPO).** Con este presupuesto, el crítico centralizado no mostró una ventaja clara: IPPO logró 92% en colaborativo contra 86% de MAPPO, y MAPPO fue mejor en el escenario no visto (80% vs 74%). Las diferencias están dentro de la variabilidad entre semillas. Coincide con lo reportado por Yu et al. (2022) y de Witt et al. (2020), donde IPPO resulta competitivo en tareas cooperativas sencillas.

**Memoria de celdas visitadas.** Agregar a la observación una capa con las celdas que el dron ya visitó mejoró la generalización. Comparación con el mismo protocolo, antes de fijar la semilla de muestreo por episodio:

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
| Éxito del 92% | 98–100% con un dron; 86–92% en enjambre de 4; 70% en el show de 6 | Coincide en orden de magnitud |
| Colisiones −81% (4,2 → 0,8) | −86% a −98% vs A\* plan fijo; −59% a −86% vs A\* reactivo con ruido o en el show; sin diferencia vs A\* reactivo en dinámico | Se reproduce frente al heurístico con plan fijo |
| Tiempo de misión −22% vs A\* | +30% a +170% más lento que A\* reactivo; −19% solo con GPS ruidoso vs A\* plan fijo | No se reproduce |
| 85% de eficacia en escenario no visto | 90–100% en 2 de 3 escenarios de un dron; 80% en enjambre; 54% con muros | Se reproduce parcialmente |
| Planificación 45 → 18 ms | PPO ~0,4–0,6 ms/decisión, A\* 0,03–0,2 ms en grillas de 10 a 16 celdas | En grillas pequeñas A\* es más rápido; el costo de A\* crece con el tamaño del mapa y el de la red no |

## 6. Limitaciones

- Grilla 2D discreta en vez de simulación 3D (AirSim queda como trabajo futuro).
- La política solo ve una ventana local de 7×7: no tiene un mapa global, y por eso falla en laberintos y muros largos.
- Presupuestos de entrenamiento chicos (≤ 1M de pasos) por correr en CPU; con más entrenamiento, el enjambre probablemente mejore.
- No se modela energía de batería; el largo de la ruta (`largo_ruta` en los CSV) sirve como aproximación.
