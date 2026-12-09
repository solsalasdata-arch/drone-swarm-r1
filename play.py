"""Visualización interactiva del enjambre (Pygame).

    python play.py                       # escenario colaborativo con MAPPO
    python play.py --scenario dinamico   # un dron con PPO

Teclas:
    ESPACIO  pausa / continuar          R  nuevo episodio
    TAB      cambiar método (DRL / A* reactivo / A* plan fijo)
    1-9      cambiar escenario           D  obstáculos dinámicos on/off
    + / -    más / menos obstáculos      N  sensores: perfecto → GPS → Kalman
    A / Z    más / menos drones (solo escenarios multiagente)
    ↑ / ↓    velocidad                   S  guardar captura en results/figures/
"""
import argparse
import os

import numpy as np
import pygame

from swarm import scenarios
from swarm.astar import AStarAgent
from swarm.core import GridSwarm
from swarm.sensors import SensorConfig
from swarm.utils import MODELS_DIR, RESULTS_DIR

BG, GRID, STATIC, DYN, TEXT = (250, 250, 250), (225, 225, 225), (60, 60, 60), (140, 140, 140), (25, 25, 25)
DRONE_COLORS = [(37, 125, 224), (244, 114, 48), (0, 184, 148), (242, 166, 0), (238, 127, 172), (0, 138, 23),
                (106, 76, 226), (120, 120, 120)]
SCENES = ["estatico", "dinamico", "ruido_gps", "ruido_kalman", "no_visto_grande", "no_visto_muros",
          "colaborativo", "show_luces", "no_visto_enjambre"]
SENSOR_MODES = ["perfecto", "gps", "kalman"]


def load_drl(cfg):
    """Busca un modelo DRL compatible con el escenario (PPO para 1 dron, MAPPO para enjambre)."""
    if cfg.n_agents == 1:
        from evaluate import SB3Policy

        for name in (f"ppo_{cfg.name}_s0", "ppo_dinamico_s0"):
            p = os.path.join(MODELS_DIR, name + ".zip")
            if os.path.exists(p):
                return SB3Policy(p), name
    else:
        from swarm.mappo import MAPPOPolicy

        p = os.path.join(MODELS_DIR, "mappo_colaborativo_s0.pt")
        if os.path.exists(p):
            return MAPPOPolicy(p, deterministic=False), "mappo_colaborativo_s0"
    return None, None


class App:
    def __init__(self, scenario):
        pygame.init()
        self.font = pygame.font.SysFont("dejavusans", 15)
        self.cell = 48
        self.method = 0
        self.fps = 6
        self.paused = False
        self.seed = 0
        self.set_scenario(scenario)

    def set_scenario(self, name, cfg=None):
        self.cfg = cfg or scenarios.get(name)
        self.drl, self.drl_name = load_drl(self.cfg)
        self.methods = ([("DRL: " + self.drl_name, self.drl)] if self.drl else []) + [
            ("A* reactivo", AStarAgent(True)), ("A* plan fijo", AStarAgent(False))]
        self.method %= len(self.methods)
        w = self.cfg.size * self.cell
        self.screen = pygame.display.set_mode((w + 300, max(w, 520)))
        pygame.display.set_caption("Enjambre de drones - DRL vs A*")
        self.reset()

    def reset(self):
        self.seed += 1
        self.sim = GridSwarm(self.cfg, seed=self.seed)
        self.sim.reset()
        self.trails = [[tuple(p)] for p in self.sim.pos]
        self.methods[self.method][1].reset()

    def modify(self, **kw):
        self.set_scenario(self.cfg.name, self.cfg.with_(**kw))

    def step(self):
        if self.sim.all_reached or self.sim.timeout:
            return
        self.sim.step(self.methods[self.method][1].act_all(self.sim))
        for i, p in enumerate(self.sim.pos):
            if self.trails[i][-1] != tuple(p):
                self.trails[i].append(tuple(p))

    def to_px(self, x, y):
        c = self.cell
        return x * c + c // 2, (self.cfg.size - 1 - y) * c + c // 2

    def draw(self):
        s, c, sim = self.screen, self.cell, self.sim
        s.fill(BG)
        n = self.cfg.size
        for k in range(n + 1):
            pygame.draw.line(s, GRID, (k * c, 0), (k * c, n * c))
            pygame.draw.line(s, GRID, (0, k * c), (n * c, k * c))
        for x, y in np.argwhere(sim.static):
            px, py = self.to_px(x, y)
            pygame.draw.rect(s, STATIC, (px - c // 2 + 2, py - c // 2 + 2, c - 4, c - 4), border_radius=4)
        for x, y in sim.dyn:  # obstáculos dinámicos: rombos grises
            px, py = self.to_px(x, y)
            r = c // 2 - 6
            pygame.draw.polygon(s, DYN, [(px, py - r), (px + r, py), (px, py + r), (px - r, py)])
        for i in range(sim.n):
            col = DRONE_COLORS[i % len(DRONE_COLORS)]
            gx, gy = self.to_px(*sim.goals[i])
            pygame.draw.rect(s, col, (gx - c // 3, gy - c // 3, 2 * c // 3, 2 * c // 3), width=3, border_radius=4)
            if len(self.trails[i]) > 1:
                pygame.draw.lines(s, col, False, [self.to_px(*p) for p in self.trails[i]], 2)
            px, py = self.to_px(*sim.pos[i])
            pygame.draw.circle(s, col, (px, py), c // 3 - 2)
            pygame.draw.circle(s, (255, 255, 255), (px, py), c // 3 - 2, 2)
            if self.cfg.sensor.mode != "perfecto":  # posición estimada por el sensor
                ex, ey = self.to_px(*sim.est[i])
                pygame.draw.circle(s, col, (int(ex), int(ey)), 5, 1)

        x0 = n * c + 16
        status = "EN CURSO"
        if sim.all_reached:
            status = "MISIÓN CUMPLIDA"
        elif sim.timeout:
            status = "TIEMPO AGOTADO"
        lines = [
            f"Escenario: {self.cfg.name}",
            f"Método: {self.methods[self.method][0]}",
            f"Drones: {sim.n}   Grilla: {n}x{n}",
            f"Obst. estáticos: {self.cfg.n_static}  dinámicos: {self.cfg.n_dynamic}",
            f"Sensores: {self.cfg.sensor.mode}",
            "",
            f"Paso: {sim.t}/{self.cfg.max_steps}",
            f"En meta: {int(sim.reached.sum())}/{sim.n}",
            f"Colisiones: {int(sim.collisions.sum())}",
            f"Estado: {status}",
            "",
            "ESPACIO pausa  R reiniciar",
            "TAB método  1-9 escenario",
            "D dinámicos  +/- obstáculos",
            "N sensores  A/Z drones",
            "flechas velocidad  S captura",
        ]
        for k, t in enumerate(lines):
            s.blit(self.font.render(t, True, TEXT), (x0, 16 + 22 * k))
        pygame.display.flip()

    def handle(self, ev):
        k = ev.key
        cfg = self.cfg
        if k == pygame.K_SPACE:
            self.paused = not self.paused
        elif k == pygame.K_r:
            self.reset()
        elif k == pygame.K_TAB:
            self.method = (self.method + 1) % len(self.methods)
            self.seed -= 1
            self.reset()
        elif pygame.K_1 <= k <= pygame.K_9:
            self.set_scenario(SCENES[k - pygame.K_1])
        elif k == pygame.K_d:
            self.modify(n_dynamic=0 if cfg.n_dynamic else 6)
        elif k in (pygame.K_PLUS, pygame.K_EQUALS, pygame.K_KP_PLUS):
            self.modify(n_static=cfg.n_static + 3)
        elif k in (pygame.K_MINUS, pygame.K_KP_MINUS):
            self.modify(n_static=max(0, cfg.n_static - 3))
        elif k == pygame.K_n:
            mode = SENSOR_MODES[(SENSOR_MODES.index(cfg.sensor.mode) + 1) % 3]
            self.modify(sensor=SensorConfig(mode=mode, gps_sigma=0 if mode == "perfecto" else 1.0, lidar_flip_prob=0.05 if mode != "perfecto" else 0))
        elif k == pygame.K_a and cfg.n_agents > 1:
            self.modify(n_agents=min(8, cfg.n_agents + 1))
        elif k == pygame.K_z and cfg.n_agents > 2:
            self.modify(n_agents=cfg.n_agents - 1)
        elif k == pygame.K_UP:
            self.fps = min(30, self.fps + 2)
        elif k == pygame.K_DOWN:
            self.fps = max(1, self.fps - 2)
        elif k == pygame.K_s:
            self.screenshot()

    def screenshot(self, path=None):
        path = path or os.path.join(RESULTS_DIR, "figures", f"captura_{self.cfg.name}.png")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        pygame.image.save(self.screen, path)
        return path

    def run(self):
        clock = pygame.time.Clock()
        while True:
            for ev in pygame.event.get():
                if ev.type == pygame.QUIT:
                    return
                if ev.type == pygame.KEYDOWN:
                    self.handle(ev)
            if not self.paused:
                self.step()
            self.draw()
            clock.tick(self.fps)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="colaborativo", choices=SCENES)
    ap.add_argument("--snapshot", type=int, default=None, help="ejecuta N pasos sin ventana y guarda una captura")
    args = ap.parse_args()
    if args.snapshot is not None:
        os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
    app = App(args.scenario)
    if args.snapshot is not None:
        for _ in range(args.snapshot):
            app.step()
        app.draw()
        print("Captura:", app.screenshot())
        return
    app.run()


if __name__ == "__main__":
    main()
