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

    def reset(self):
        self.plans = {}

    def _believed_pos(self, sim: GridSwarm, i: int):
        est = np.clip(np.rint(sim.est[i]), 0, sim.cfg.size - 1).astype(int)
        return tuple(est)

    def act(self, sim: GridSwarm, i: int) -> int:
        if sim.reached[i]:
            return 0
        pos = self._believed_pos(sim, i)
        goal = tuple(sim.goals[i])
        if self.replan:
            blocked = sim.static | sim.dyn_mask()
            for j in range(sim.n):
                if j != i:
                    blocked[tuple(sim.pos[j])] = True
            blocked[pos] = False
            path = astar(blocked, pos, goal)
            if path is None:  # sin camino libre ahora: planificar ignorando lo dinámico
                path = astar(sim.static, pos, goal)
        else:
            plan = self.plans.get(i)
            if plan is None:
                plan = astar(sim.static, pos, goal) or [pos]
                self.plans[i] = plan
            # seguir el plan desde la celda (creída) actual
            if pos in plan:
                path = plan[plan.index(pos):]
            else:
                path = astar(sim.static, pos, goal)
        if not path or len(path) < 2:
            return 0
        delta = (path[1][0] - pos[0], path[1][1] - pos[1])
        return _DELTA_TO_ACTION.get(delta, 0)

    def act_all(self, sim: GridSwarm) -> np.ndarray:
        return np.array([self.act(sim, i) for i in range(sim.n)])
