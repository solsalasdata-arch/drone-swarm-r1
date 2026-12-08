"""Línea base clásica: planificador A* sobre la misma grilla.

Dos variantes:
- `AStarAgent(replan=True)`: replanifica en cada paso con la posición actual de
  obstáculos dinámicos y de los otros drones (A* reactivo, línea base fuerte).
- `AStarAgent(replan=False)`: planifica una sola vez al inicio con el mapa estático
  (A* "offline", como un plan de vuelo precargado).

El planificador usa la posición *estimada* del dron (con el mismo ruido de sensores
que recibe la política DRL) para que la comparación sea justa.
"""
import heapq

import numpy as np

from .core import ACTIONS, GridSwarm

_DELTA_TO_ACTION = {tuple(d): a for a, d in enumerate(ACTIONS)}


def astar(blocked: np.ndarray, start, goal):
    """Devuelve la lista de celdas desde start hasta goal (incluidas) o None si no hay camino."""
    size = blocked.shape[0]
    start, goal = (int(start[0]), int(start[1])), (int(goal[0]), int(goal[1]))
    if start == goal:
        return [start]

    def h(c):
        return abs(c[0] - goal[0]) + abs(c[1] - goal[1])

    open_heap = [(h(start), 0, start)]
    came = {start: None}
    g = {start: 0}
    while open_heap:
        _, gc, cur = heapq.heappop(open_heap)
        if cur == goal:
            path = [cur]
            while came[path[-1]] is not None:
                path.append(came[path[-1]])
            return path[::-1]
        if gc > g[cur]:
            continue
        for dx, dy in ACTIONS[1:]:
            nb = (cur[0] + dx, cur[1] + dy)
            if not (0 <= nb[0] < size and 0 <= nb[1] < size):
                continue
            if blocked[nb] and nb != goal:
                continue
            ng = gc + 1
            if ng < g.get(nb, np.inf):
                g[nb] = ng
                came[nb] = cur
                heapq.heappush(open_heap, (ng + h(nb), ng, nb))
    return None


class AStarAgent:
    def __init__(self, replan: bool = True):
        self.replan = replan
        self.plans: dict[int, list] = {}
        self.progress: dict[int, int] = {}
        self.searches = 0  # cantidad de búsquedas A* hechas (el plan fijo hace una por dron y episodio)

    def reset(self):
        self.plans = {}
        self.progress = {}
        self.searches = 0

    def _search(self, blocked, start, goal):
        self.searches += 1
        return astar(blocked, start, goal)

    def _believed_pos(self, sim: GridSwarm, i: int):
        est = np.clip(np.rint(sim.est[i]), 0, sim.cfg.size - 1).astype(int)
        return tuple(int(v) for v in est)

    def act(self, sim: GridSwarm, i: int) -> int:
        if sim.reached[i]:
            return 0
        pos = self._believed_pos(sim, i)
        goal = tuple(int(v) for v in sim.goals[i])
        if not self.replan:
            return self._follow_fixed_plan(sim, i, pos, goal)
        blocked = sim.static | sim.dyn_mask()
        for j in range(sim.n):
            if j != i:
                blocked[tuple(sim.pos[j])] = True
        blocked[pos] = False
        path = self._search(blocked, pos, goal)
        if path is None:  # sin camino libre ahora: planificar ignorando lo dinámico
            path = self._search(sim.static, pos, goal)
        if not path or len(path) < 2:
            return 0
        delta = (path[1][0] - pos[0], path[1][1] - pos[1])
        return _DELTA_TO_ACTION.get(delta, 0)

    def _follow_fixed_plan(self, sim: GridSwarm, i: int, pos, goal) -> int:
        """Sigue la ruta calculada al despegar, sin volver a buscar.

        Si la posición creída está en la ruta, avanza el índice hasta ahí. Luego se mueve
        hacia el siguiente punto de la ruta (eje con mayor diferencia primero), aunque el
        ruido del GPS lo haga creer que está fuera de ella.
        """
        if i not in self.plans:
            self.plans[i] = self._search(sim.static, pos, goal) or [pos]
            self.progress[i] = 0
        plan = self.plans[i]
        k = self.progress[i]
        if pos in plan[k:]:
            k = plan.index(pos, k)
        self.progress[i] = k
        target = plan[min(k + 1, len(plan) - 1)]
        dx, dy = target[0] - pos[0], target[1] - pos[1]
        if dx == 0 and dy == 0:
            return 0
        if abs(dx) >= abs(dy):
            return 4 if dx > 0 else 3
        return 1 if dy > 0 else 2

    def act_all(self, sim: GridSwarm) -> np.ndarray:
        return np.array([self.act(sim, i) for i in range(sim.n)])
