"""Escenarios experimentales (Cap. 5 de la tesis).

- estatico: un dron, obstáculos fijos.
- dinamico: un dron, obstáculos fijos + obstáculos que se mueven.
- ruido_gps / ruido_kalman: escenario dinámico con sensores ruidosos (H3).
- colaborativo: 4 drones con metas aleatorias y obstáculos dinámicos.
- show_luces: 6 drones que despegan de una base y forman una V (caso de estudio).
- no_visto_*: escenarios que no se usan en entrenamiento (H4).
"""
from .core import RewardConfig, ScenarioConfig
from .sensors import SensorConfig

GPS_SIGMA = 1.0  # desvío estándar del GPS, en celdas
LIDAR_FLIP = 0.05

SCENARIOS: dict[str, ScenarioConfig] = {
    "estatico": ScenarioConfig(name="estatico", size=10, n_static=18, n_dynamic=0, max_steps=60),
    "dinamico": ScenarioConfig(name="dinamico", size=10, n_static=12, n_dynamic=8, max_steps=60),
    "ruido_gps": ScenarioConfig(
        name="ruido_gps", size=10, n_static=12, n_dynamic=8, max_steps=60,
        sensor=SensorConfig(mode="gps", gps_sigma=GPS_SIGMA, lidar_flip_prob=LIDAR_FLIP),
    ),
    "ruido_kalman": ScenarioConfig(
        name="ruido_kalman", size=10, n_static=12, n_dynamic=8, max_steps=60,
        sensor=SensorConfig(mode="kalman", gps_sigma=GPS_SIGMA, odom_sigma=0.1, lidar_flip_prob=LIDAR_FLIP),
    ),
    # --- Escenarios no vistos (generalización, H4) ---
    "no_visto_grande": ScenarioConfig(name="no_visto_grande", size=16, n_static=45, n_dynamic=16, max_steps=120),
    "no_visto_muros": ScenarioConfig(name="no_visto_muros", size=12, layout="muros", n_static=6, n_dynamic=4, max_steps=100),
    "no_visto_rapido": ScenarioConfig(
        name="no_visto_rapido", size=10, n_static=12, n_dynamic=12, move_prob=1.0, turn_prob=0.4, max_steps=60
    ),
    # --- Multiagente ---
    "colaborativo": ScenarioConfig(
        name="colaborativo", size=12, n_agents=4, n_static=14, n_dynamic=6, max_steps=60,
        formation="aleatoria", min_goal_frac=0.5, reward=RewardConfig(sharing=0.5),
    ),
    "show_luces": ScenarioConfig(
        name="show_luces", size=12, n_agents=6, n_static=8, n_dynamic=4, max_steps=60,
        formation="v", min_goal_frac=0.3, start_zone="base", reward=RewardConfig(sharing=0.5),
    ),
    "no_visto_enjambre": ScenarioConfig(
        name="no_visto_enjambre", size=12, n_agents=4, n_static=18, n_dynamic=8, move_prob=0.9, max_steps=70,
        formation="cuadrado", min_goal_frac=0.3, reward=RewardConfig(sharing=0.5),
    ),
}

SINGLE_TRAIN = ["estatico", "dinamico"]
SINGLE_UNSEEN = ["no_visto_grande", "no_visto_muros", "no_visto_rapido"]
MULTI_TRAIN = ["colaborativo", "show_luces"]
MULTI_UNSEEN = ["no_visto_enjambre"]


def get(name: str) -> ScenarioConfig:
    if name not in SCENARIOS:
        raise KeyError(f"Escenario desconocido '{name}'. Opciones: {sorted(SCENARIOS)}")
    return SCENARIOS[name]
