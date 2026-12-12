# Deep RL for Autonomous Drone Swarm Path Planning 🚁

Este repositorio contiene el marco experimental de mi Trabajo Final de la **Licenciatura en Ciencia de Datos (UCASAL)**: planificación autónoma de rutas y coordinación de enjambres de drones mediante **Deep Reinforcement Learning**, comparado contra un planificador clásico **A\***.

📕 **[Trabajo Final completo (PDF)](./Drone_Swarm_DRL_Salas.pdf)** · 📊 **[Presentación de defensa](./Presentacion_Sol_Salas.pdf)** · 📈 **[Resultados reproducibles](./RESULTADOS.md)** · 🎮 **[Simulador interactivo](./docs/simulador.html)** ([versión en línea](https://claude.ai/artifact/G7wmD96BZ638YNUZPu4QmG)) · 🎞️ **[Visor de episodios](./docs/index.html)**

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
| Variante "+ mapa": la observación agrega la pista global del mapa estático | `swarm/core.py` (`global_hint`), `train.py --mapa`, `train_mappo.py --mapa` | 8.3 Líneas futuras |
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
python -m venv .venv
source .venv/bin/activate                   # Windows: .venv\Scripts\activate
# CPU (Linux/Windows; en macOS usar el índice habitual de PyPI)
python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
python -m pip install -e '.[eval,dev,viz]'
python -m pytest -q

# Un dron (PPO, ~10 min por modelo en CPU)
python train.py --scenario dinamico         # 1M pasos; también: estatico, ruido_gps, ruido_kalman
# Enjambre (MAPPO / IPPO, ~15 min en CPU)
python train_mappo.py --scenario colaborativo
python train_mappo.py --scenario colaborativo --critic local

# Evaluación (100 episodios por escenario) → runs/eval/<corrida>/ (no modifica results/)
python evaluate.py
python evaluate_seeds.py --dynamics reactiva-v1  # comparación publicada de semillas
python evaluate.py --scenarios dinamico --episodes 5 --allow-partial

# Visualización
python play.py --scenario show_luces        # ventana interactiva (teclas en pantalla)
python export_episodes.py                   # graba episodios para docs/index.html
python export_policies.py                   # redes para docs/simulador.html
python -m http.server -d docs               # sirve los dos visores y sus módulos 3D
```

Se requiere Python 3.10+. La paridad con JavaScript requiere Node.js en PATH (CI usa 24.22.3 y no permite omitirla). Para reutilizar solo el núcleo, instalar `.` sin extras; `[train]`, `[eval]` y `[dev]` agregan entrenamiento, evaluación y pytest, respectivamente. Para usar solo el visor Pygame con los modelos publicados, basta con `python -m pip install '.[viz]'` (preinstalá PyTorch para CPU como arriba si corresponde). Los scripts, datos y demos viven en el checkout.

### Metrópolis andina y Salta, sin cuenta ni token

**Metrópolis andina** es el entorno 3D inicial en ambos visores: muestra el
enjambre entre torres de 8–25 pisos, con fachadas a pie de calle.
**Salta híbrida** combina el trazado del microcentro con
edificios texturizados de Tevy ajustados a huellas compatibles. Usa fachadas
texturizadas sobre los contornos originales donde no encaja un modelo, y
geometría equivalente a distancia. La opción **Salta (OpenStreetMap)** conserva
la versión de huellas extruidas.
Las metas se ven como puntos de entrega con un aro del color de la ruta.

Los dos entornos cartográficos cargan calles y plazas
de [OpenStreetMap](https://www.openstreetmap.org/copyright) y huellas de edificios de
[Overture Maps](https://docs.overturemaps.org/attribution/) en un radio aproximado
de **1,2 km** alrededor de Plaza 9 de Julio. El visor usa archivos locales, sin
consultar un servicio de mapas durante el vuelo.

Usa la altura o el número de plantas del dato cuando están disponibles
(3 m por planta). Cuando faltan ambos, estima 2–4 plantas, con algunas torres
de 8–15 plantas junto a las avenidas cartografiadas. Materiales, ventanas,
mobiliario y cubiertas son reconstrucciones visuales, no fotogrametría. Si no
carga el archivo de Overture, el visor identifica explícitamente los **volúmenes
estimados**: hileras perimetrales con patios, derivadas de las calles reales.

La grilla se superpone a la red vial al este de la plaza. En **Salta** cada
celda equivale visualmente a **9 m**: medianeras de 4–8 pisos enmarcan las
calles. Seguimiento y Panorámica buscan una vista entre las fachadas, pero
suben si hace falta para ver a todo el enjambre activo. Día es la luz inicial de
ambas ciudades; el control **Luz 3D** permite elegir Atardecer.
Los revoques usan texturas [CC0 acreditadas](docs/assets/CREDITS.md). El cableado
decorativo corre por las fachadas o pasa por encima de la banda de vuelo;
no interviene en los [resultados experimentales](RESULTADOS.md).

Para comprobar ambos visores por HTTP, serví `docs/` en el puerto 18765 y
usá Node.js 24 y Chrome local con depuración remota en el puerto 9225:
`node tests/browser_viewer.mjs`. Podés indicar otros orígenes locales con
`VIEWER_URL` y `CHROME_CDP`, o un directorio existente con `VIEWER_SHOTS`
para guardar las tres capturas en calidad Alta.
**Salta (OpenStreetMap)** conserva la escala anterior de 18 m por celda.
Se omiten las huellas que tocan la grilla o su margen de seguridad;
así solo los edificios y cables del episodio ocupan celdas fijas. Las aves y los
colores de las rutas siguen los datos de cada episodio. No hay alineación
celda por calle ni validación para navegación real.

#### Alternativas gratuitas evaluadas

| Servicio | Condiciones y límites de referencia | Qué aporta |
| --- | --- | --- |
| [Cesium ion Community](https://cesium.com/platform/cesium-ion/pricing/) | Cuenta y token; uso personal/no comercial; 15 GB/mes de streaming en el plan Community. | [Cesium OSM Buildings (96188)](https://ion.cesium.com/assetdepot/96188), teselas 3D de huellas OSM; no fotogrametría. |
| [OSM Buildings](https://github.com/OSMBuildings/OSMBuildings) | Biblioteca con licencia abierta; alojamiento propio sin cuota de proveedor. No contamos con un cupo ni garantía verificados para el servidor de teselas de ejemplo. | Extrusión de huellas; no mejora la cobertura del dato fuente. |
| [ArcGIS Location Platform](https://location.arcgis.com/pricing/) | Cuenta y credencial; hasta 2 millones de teselas de mapa base o 1.000 sesiones de mapa base en el nivel gratuito, según modalidad. | El cupo de mapa base no acredita acceso ni cobertura de una capa 3D específica. |
| [Mapbox GL JS](https://www.mapbox.com/pricing) | Cuenta y token; hasta 50.000 cargas mensuales sin cargo en la modalidad por carga. | Extrusiones vectoriales; depende de los datos disponibles y no es fotogrametría. |
| [MapTiler Cloud Free](https://www.maptiler.com/cloud/pricing/) | Cuenta y clave; prototipo/personal/no comercial; 5.000 sesiones y 2.000 sesiones 3D al mes, con atribución/logo. | Mapas y datos 3D; el cupo no garantiza edificios detallados en Salta. |

### Salta real (Google 3D Tiles)

**Opción gratuita para uso personal y no comercial:** creá una cuenta [Cesium ion Community](https://cesium.com/platform/cesium-ion/pricing/). En [Asset Depot](https://ion.cesium.com/assetdepot/) agregá **Google Photorealistic 3D Tiles** (activo 2275207), y en [Access Tokens](https://ion.cesium.com/tokens/) creá un token con permiso `assets:read` limitado a ese activo y a las URLs de la demo. En el visor elegí **Cesium ion (Community gratuito)** y pegá el token. Community incluye **1.000 teselas raíz por mes**; no es un plan de producción comercial. Para pruebas también se acepta `?iontoken=TU_TOKEN`; preferí el formulario para evitar que el token aparezca en registros de URL.

**Opción directa con Google Maps Platform:**

1. En [Google Cloud Console](https://console.cloud.google.com/apis/library/tile.googleapis.com), habilitá **Map Tiles API** en un proyecto con facturación activa. Las solicitudes están sujetas a [cuotas y cargos de Google](https://developers.google.com/maps/documentation/tile/usage-and-billing).
2. Creá una clave de navegador y restringila a **Map Tiles API** y a los referentes HTTP permitidos (por ejemplo, `http://localhost:8000/*` para pruebas y el origen exacto de despliegue). El navegador envía la clave a Google; no uses una clave de servidor ni la subas al repositorio.
3. Serví `docs/` por HTTP, elegí **Vuelo 3D → Salta real (Google 3D Tiles) → Google Maps Platform** y pegá la clave en el formulario. Con cualquiera de los dos proveedores podés cambiar la ubicación a **San Salvador de Jujuy**. **Borrar credencial** elimina la credencial del proveedor seleccionado en ese navegador. Para pruebas locales también se acepta `?gkey=TU_CLAVE`; se lee antes que el valor guardado y se retira de la barra al cargar, pero la URL inicial puede quedar en registros del servidor. Preferí el formulario.

Sin clave o si Google no entrega las teselas, el visor vuelve a **Metrópolis andina**. La fotogrametría se usa solo como fondo visual; no determina obstáculos, acciones, perfiles de vuelo ni rutas. La escala y la altura son aproximadas y no sirven para navegación real.

`docs/index.html` reproduce fotogramas de episodios grabados en Python con checkpoints y dinámica históricos. `docs/simulador.html` ejecuta un simulador independiente en el navegador: podés cambiar parámetros y dinámica (v1/v2/v3), pero la misma semilla no genera el mismo mapa que en Python.

Con el servidor local abierto, visitá [el visor grabado](http://localhost:8000/) o [el simulador interactivo](http://localhost:8000/simulador.html). Vuelo 3D requiere HTTP y WebGL 2; si abrís los archivos directamente desde el disco, podés usar Vuelo 2D o Grilla clásica. En Vuelo 3D, elegí Seguimiento, Órbita (arrastrá para girar y usá la rueda para acercar), Cenital o FPV del dron 1. La calidad Automática ajusta el renderizado según el rendimiento; elegí Baja para desactivar el posprocesado. Los modelos, las texturas y la iluminación se cargan localmente ([créditos CC0](docs/assets/CREDITS.md)).

`exogena-v3` (optativa con `--dynamics exogena-v3`) conserva el mundo exógeno de v2. Ante un destino disputado que puede quedar libre, la prioridad seudoaleatoria depende de la semilla, el episodio, el paso y la celda de origen, no del orden de los drones ni del método. Los que ceden el paso no suman colisiones; los intentos de intercambio directo o de entrada en una celda que sigue ocupada sí cuentan para el dron que intenta moverse. V1/v2 siguen disponibles y no cambian. En Python, v2/v3 usan ruido LIDAR por episodio/paso/dron; v1 conserva el muestreo al observar para reproducir los resultados publicados.

Para medir latencia CPU: `OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 python benchmark.py --threads 1`. Guarda p50/p95 y tamaño de muestra en `runs/eval/benchmark-*/latencia.csv`, con semilla de calentamiento, hardware e hilos en el manifiesto. Reporta reset por episodio y observación, inferencia o planificación, simulación y paso completo por equipo (la carga del modelo y la agregación de métricas quedan fuera).

Los modelos publicados permiten correr `evaluate.py`, `play.py` y el visor web sin reentrenar. Las evaluaciones usan `exogena-v2` por defecto y aceptan `--dynamics reactiva-v1` para conservar la dinámica histórica. Cada corrida escribe un manifiesto y no se fusiona con corridas previas; `--out-dir` debe apuntar a un directorio nuevo. `./reproducir.sh` reentrena modelos, genera nuevas evaluaciones y actualiza los datos de los visores, pero no reemplaza los CSV de referencia en `results/eval/`.

---

## 📈 Resultados

Los números medidos con este código, la comparación contra A\* y el estado de cada hipótesis están en **[RESULTADOS.md](./RESULTADOS.md)**.

---

## 🛠️ Stack

Python 3.10+, Gymnasium, PettingZoo, Stable-Baselines3, PyTorch, NumPy, Pandas, SciPy, Matplotlib, Pygame.

El Trabajo Final propone AirSim para simulación 3D; este repositorio usa un simulador de grilla propio para que los experimentos se puedan reproducir en cualquier computadora sin GPU. Integrar AirSim queda como trabajo futuro.

## Licencia

MIT
