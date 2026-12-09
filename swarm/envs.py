"""Entornos con API estándar sobre el simulador `GridSwarm`.

- `DroneNavEnv`: Gymnasium, un dron (compatible con Stable-Baselines3).
- `SwarmParallelEnv`: PettingZoo ParallelEnv, N drones con observaciones locales
  y un estado global (`state()`) para el crítico centralizado (CTDE).
"""
import functools

import gymnasium as gym
import numpy as np
from gymnasium import spaces
from pettingzoo import ParallelEnv

from . import scenarios
from .core import N_ACTIONS, GridSwarm, ScenarioConfig


def _resolve(scenario) -> ScenarioConfig:
    return scenarios.get(scenario) if isinstance(scenario, str) else scenario


class DroneNavEnv(gym.Env):
    """Navegación de un dron con obstáculos (estáticos y/o dinámicos) y sensores opcionalmente ruidosos."""

    metadata = {"render_modes": ["ansi"]}

    def __init__(self, scenario="estatico", render_mode=None):
        super().__init__()
        cfg = _resolve(scenario)
        if cfg.n_agents != 1:
            cfg = cfg.with_(n_agents=1)
        self.cfg = cfg
        self.render_mode = render_mode
        self.sim = GridSwarm(cfg)
        self.action_space = spaces.Discrete(N_ACTIONS)
        self.observation_space = spaces.Box(-np.inf, np.inf, shape=(cfg.obs_dim,), dtype=np.float32)

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        if seed is not None:
            self.sim.seed(seed)
        self.sim.reset()
        return self.sim.observe(0), self._info()

    def _info(self, extra=None):
        info = {
            "collisions": int(self.sim.collisions[0]),
            "success": bool(self.sim.reached[0]),
            "steps": self.sim.t,
            "path_len": int(self.sim.path_len[0]),
            "est_error": float(np.linalg.norm(self.sim.est[0] - self.sim.pos[0])),
        }
        if extra:
            info.update(extra)
        return info

    def step(self, action):
        rewards, _ = self.sim.step([int(action)])
        terminated = self.sim.all_reached
        truncated = (not terminated) and self.sim.timeout
        return self.sim.observe(0), float(rewards[0]), terminated, truncated, self._info()

    def render(self):
        if self.render_mode == "ansi":
            return self.sim.render_text()
        return None


class SwarmParallelEnv(ParallelEnv):
    """Enjambre de N drones (PettingZoo Parallel API).

    Los drones que llegan a su meta quedan en ella (como en un espectáculo de luces)
    y siguen en la lista de agentes hasta el final del episodio con acción ignorada,
    lo que simplifica el entrenamiento MAPPO con número fijo de agentes.
    """

    metadata = {"render_modes": ["ansi"], "name": "drone_swarm_v1"}

    def __init__(self, scenario="colaborativo", render_mode=None, seed=None):
        self.cfg = _resolve(scenario)
        self.sim = GridSwarm(self.cfg, seed=seed)
        self.possible_agents = [f"dron_{i}" for i in range(self.cfg.n_agents)]
        self.agents = []
        self.render_mode = render_mode

    @functools.lru_cache(maxsize=None)
    def observation_space(self, agent):
        return spaces.Box(-np.inf, np.inf, shape=(self.cfg.obs_dim,), dtype=np.float32)

    @functools.lru_cache(maxsize=None)
    def action_space(self, agent):
        return spaces.Discrete(N_ACTIONS)

    @property
    def state_space(self):
        return spaces.Box(-np.inf, np.inf, shape=(self.cfg.state_dim,), dtype=np.float32)

    def state(self):
        return self.sim.global_state()

    def _obs(self):
        return {a: self.sim.observe(i) for i, a in enumerate(self.possible_agents)}

    def _infos(self):
        return {
            a: {"collisions": int(self.sim.collisions[i]), "reached": bool(self.sim.reached[i])}
            for i, a in enumerate(self.possible_agents)
        }

    def reset(self, seed=None, options=None):
        if seed is not None:
            self.sim.seed(seed)
        self.sim.reset()
        self.agents = list(self.possible_agents)
        return self._obs(), self._infos()

    def step(self, actions):
        acts = [int(actions.get(a, 0)) for a in self.possible_agents]
        rewards, _ = self.sim.step(acts)
        done = self.sim.all_reached
        trunc = (not done) and self.sim.timeout
        obs = self._obs()
        rew = {a: float(rewards[i]) for i, a in enumerate(self.possible_agents)}
        terms = {a: done for a in self.possible_agents}
        truncs = {a: trunc for a in self.possible_agents}
        infos = self._infos()
        if done or trunc:
            self.agents = []
        return obs, rew, terms, truncs, infos

    def render(self):
        if self.render_mode == "ansi":
            return self.sim.render_text()
        return None
