"""MAPPO con entrenamiento centralizado y ejecución descentralizada (CTDE).

- Actor compartido (parameter sharing): cada dron decide solo con su observación local.
- Crítico centralizado: estima el valor con el estado global + la observación del dron.
  Solo se usa durante el entrenamiento; en ejecución cada dron usa únicamente el actor.
- Con `critic="local"` se obtiene IPPO (crítico descentralizado), útil como ablación.

Referencia: Yu et al. (2022), "The Surprising Effectiveness of PPO in Cooperative
Multi-Agent Games".
"""
import os
import time
from dataclasses import asdict, dataclass

import numpy as np
import torch
import torch.nn as nn

from .core import N_ACTIONS, GridSwarm, ScenarioConfig


def mlp(inp, out, hidden=128):
    return nn.Sequential(nn.Linear(inp, hidden), nn.Tanh(), nn.Linear(hidden, hidden), nn.Tanh(), nn.Linear(hidden, out))


class Actor(nn.Module):
    def __init__(self, obs_dim, hidden=128):
        super().__init__()
        self.net = mlp(obs_dim, N_ACTIONS, hidden)

    def forward(self, obs):
        return torch.distributions.Categorical(logits=self.net(obs))


class Critic(nn.Module):
    def __init__(self, inp_dim, hidden=128):
        super().__init__()
        self.net = mlp(inp_dim, 1, hidden)

    def forward(self, x):
        return self.net(x).squeeze(-1)


@dataclass
class MAPPOConfig:
    critic: str = "central"  # "central" (MAPPO/CTDE) | "local" (IPPO)
    n_envs: int = 16
    rollout: int = 64
    total_steps: int = 800_000  # pasos de entorno (no de agente)
    lr: float = 5e-4
    gamma: float = 0.98
    lam: float = 0.95
    clip: float = 0.2
    epochs: int = 6
    minibatches: int = 4
    ent_coef: float = 0.01
    vf_coef: float = 0.5
    max_grad_norm: float = 0.5
    hidden: int = 128
    seed: int = 0


OBS_FLAGS = ("global_hint", "comm", "memory")


class MAPPO:
    """`sampler` (opcional): función (rng, progreso 0..1) -> ScenarioConfig que elige el escenario
    de cada episodio de entrenamiento (mezcla de escenarios / currículum). Todos los escenarios
    que devuelva deben tener la misma observación y el mismo estado global (con relleno) que
    `scenario`, y a lo sumo `scenario.pad_agents` drones."""

    def __init__(self, scenario: ScenarioConfig, cfg: MAPPOConfig, sampler=None):
        self.sc = scenario
        self.cfg = cfg
        self.sampler = sampler
        torch.manual_seed(cfg.seed)
        self.actor = Actor(scenario.obs_dim, cfg.hidden)
        crit_in = scenario.obs_dim + (scenario.state_dim if cfg.critic == "central" else 0)
        self.critic = Critic(crit_in, cfg.hidden)
        self.opt = torch.optim.Adam(list(self.actor.parameters()) + list(self.critic.parameters()), lr=cfg.lr)

    # ------------------------------------------------------------- utilidades
    def _critic_in(self, obs, state):
        """obs: (..., n, obs_dim), state: (..., state_dim)."""
        if self.cfg.critic == "local":
            return obs
        st = np.broadcast_to(state[..., None, :], obs.shape[:-1] + state.shape[-1:])
        return np.concatenate([obs, st], axis=-1)

    def _observe(self, sim: GridSwarm):
        N = self.n_max
        o = np.zeros((N, self.sc.obs_dim), np.float32)
        o[: sim.n] = np.stack([sim.observe(i) for i in range(sim.n)])
        return o, sim.global_state()

    @property
    def n_max(self) -> int:
        return max(self.sc.n_agents, self.sc.pad_agents)

    def _new_episode(self, sim: GridSwarm, rng, progress: float):
        if self.sampler is not None:
            cfg = self.sampler(rng, progress)
            assert cfg.obs_dim == self.sc.obs_dim and cfg.state_dim == self.sc.state_dim and cfg.n_agents <= self.n_max
            sim.cfg, sim.n = cfg, cfg.n_agents
        sim.reset()

    @torch.no_grad()
    def act(self, obs: np.ndarray, deterministic: bool = True) -> np.ndarray:
        dist = self.actor(torch.as_tensor(obs, dtype=torch.float32))
        a = dist.probs.argmax(-1) if deterministic else dist.sample()
        return a.numpy()

    # --------------------------------------------------------- entrenamiento
    def train(self, log_path: str | None = None, verbose: bool = True):
        c, sc = self.cfg, self.sc
        E, T, N = c.n_envs, c.rollout, self.n_max
        rng = np.random.default_rng(c.seed)
        sims = [GridSwarm(sc, seed=int(rng.integers(2**31))) for _ in range(E)]
        for s in sims:
            self._new_episode(s, rng, 0.0)
        obs = np.zeros((E, N, sc.obs_dim), np.float32)
        state = np.zeros((E, sc.state_dim), np.float32)
        for e, s in enumerate(sims):
            obs[e], state[e] = self._observe(s)

        log = []
        ep_stats = []
        steps, it, t0 = 0, 0, time.time()
        while steps < c.total_steps:
            B_obs = np.zeros((T, E, N, sc.obs_dim), np.float32)
            B_cin = np.zeros((T, E, N, self.critic.net[0].in_features), np.float32)
            B_act = np.zeros((T, E, N), np.int64)
            B_logp = np.zeros((T, E, N), np.float32)
            B_val = np.zeros((T, E, N), np.float32)
            B_rew = np.zeros((T, E, N), np.float32)
            B_active = np.zeros((T, E, N), bool)
            B_cont = np.zeros((T, E, N), np.float32)  # 1 si la trayectoria del agente continúa en t+1

            for t in range(T):
                active = np.zeros((E, N), bool)
                for e, s in enumerate(sims):
                    active[e, : s.n] = ~s.reached
                cin = self._critic_in(obs, state)
                with torch.no_grad():
                    dist = self.actor(torch.as_tensor(obs))
                    a = dist.sample()
                    logp = dist.log_prob(a).numpy()
                    v = self.critic(torch.as_tensor(cin)).numpy()
                a = a.numpy()
                B_obs[t], B_cin[t], B_act[t], B_logp[t], B_val[t], B_active[t] = obs, cin, a, logp, v, active
                for e, s in enumerate(sims):
                    n_e = s.n
                    r, _ = s.step(a[e, :n_e])
                    done, trunc = s.all_reached, s.timeout and not s.all_reached
                    still = np.zeros(N, bool)
                    still[:n_e] = ~s.reached
                    B_rew[t, e, :n_e] = r
                    o2, st2 = self._observe(s)
                    if done or trunc:
                        if trunc:  # bootstrap del valor para agentes que no llegaron (truncamiento, no terminal)
                            with torch.no_grad():
                                cin2 = self._critic_in(o2[None], st2[None])[0]
                                v2 = self.critic(torch.as_tensor(cin2)).numpy()
                            B_rew[t, e] += c.gamma * v2 * still
                        B_cont[t, e] = 0.0
                        ep_stats.append((s.all_reached, s.collisions.sum(), s.t, s.reached.mean()))
                        self._new_episode(s, rng, steps / c.total_steps)
                        o2, st2 = self._observe(s)
                    else:
                        B_cont[t, e] = still.astype(np.float32)
                    obs[e], state[e] = o2, st2
            steps += T * E

            # GAE (valor siguiente = valor del mismo agente en t+1 si su trayectoria continúa)
            with torch.no_grad():
                next_v = self.critic(torch.as_tensor(self._critic_in(obs, state))).numpy()
            adv = np.zeros((T, E, N), np.float32)
            gae = np.zeros((E, N), np.float32)
            for t in reversed(range(T)):
                nv = next_v if t == T - 1 else B_val[t + 1]
                delta = B_rew[t] + c.gamma * nv * B_cont[t] - B_val[t]
                gae = delta + c.gamma * c.lam * B_cont[t] * gae
                gae = gae * B_active[t]
                adv[t] = gae
            ret = adv + B_val

            m = B_active.reshape(-1)
            f_obs = torch.as_tensor(B_obs.reshape(-1, sc.obs_dim)[m])
            f_cin = torch.as_tensor(B_cin.reshape(-1, B_cin.shape[-1])[m])
            f_act = torch.as_tensor(B_act.reshape(-1)[m])
            f_logp = torch.as_tensor(B_logp.reshape(-1)[m])
            f_adv = torch.as_tensor(adv.reshape(-1)[m])
            f_ret = torch.as_tensor(ret.reshape(-1)[m])
            f_adv = (f_adv - f_adv.mean()) / (f_adv.std() + 1e-8)
            idx = np.arange(len(f_act))
            for _ in range(c.epochs):
                rng.shuffle(idx)
                for chunk in np.array_split(idx, c.minibatches):
                    j = torch.as_tensor(chunk)
                    a_ = f_adv[j]
                    dist = self.actor(f_obs[j])
                    ratio = torch.exp(dist.log_prob(f_act[j]) - f_logp[j])
                    pg = -torch.min(ratio * a_, torch.clamp(ratio, 1 - c.clip, 1 + c.clip) * a_).mean()
                    vl = ((self.critic(f_cin[j]) - f_ret[j]) ** 2).mean()
                    loss = pg + c.vf_coef * vl - c.ent_coef * dist.entropy().mean()
                    self.opt.zero_grad()
                    loss.backward()
                    nn.utils.clip_grad_norm_(list(self.actor.parameters()) + list(self.critic.parameters()), c.max_grad_norm)
                    self.opt.step()

            it += 1
            if ep_stats:
                recent = np.array(ep_stats[-200:], dtype=float)
                row = (steps, recent[:, 0].mean(), recent[:, 3].mean(), recent[:, 1].mean(), recent[:, 2].mean())
                log.append(row)
                if verbose and it % 10 == 0:
                    print(
                        f"[{steps:>8d} pasos | {time.time() - t0:5.0f}s] éxito equipo={row[1]:.2f} "
                        f"drones en meta={row[2]:.2f} colisiones={row[3]:.2f} duración={row[4]:.1f}",
                        flush=True,
                    )
        if log_path:
            os.makedirs(os.path.dirname(log_path), exist_ok=True)
            with open(log_path, "w") as f:
                f.write("pasos,exito_equipo,fraccion_en_meta,colisiones,duracion\n")
                for r in log:
                    f.write(",".join(f"{v:.4f}" if isinstance(v, float) else str(v) for v in r) + "\n")
        return log

    # ------------------------------------------------------------ guardado
    def save(self, path: str):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        torch.save(
            {"actor": self.actor.state_dict(), "critic": self.critic.state_dict(), "cfg": asdict(self.cfg),
             "obs_dim": self.sc.obs_dim, "scenario": self.sc.name,
             "obs_flags": {k: bool(getattr(self.sc, k)) for k in OBS_FLAGS}},
            path,
        )

    @staticmethod
    def load_actor(path: str, with_flags: bool = False):
        ck = torch.load(path, map_location="cpu", weights_only=False)
        actor = Actor(ck["obs_dim"], ck["cfg"]["hidden"])
        actor.load_state_dict(ck["actor"])
        actor.eval()
        return (actor, ck.get("obs_flags")) if with_flags else actor


class MAPPOPolicy:
    """Ejecución descentralizada: cada dron aplica el actor a su observación local."""

    def __init__(self, path: str, deterministic: bool = True):
        self.actor, self.flags = MAPPO.load_actor(path, with_flags=True)
        self.deterministic = deterministic
        self.obs_len = next(self.actor.parameters()).shape[1]

    def reset(self):
        pass

    @torch.no_grad()
    def act_all(self, sim: GridSwarm) -> np.ndarray:
        if self.flags is not None:
            kw = {"hint": self.flags["global_hint"], "comm": self.flags["comm"], "memory": self.flags["memory"]}
        else:  # modelos viejos: con o sin mapa según el largo de la entrada
            kw = {"hint": self.obs_len > sim.cfg.with_(global_hint=False, comm=False).obs_dim, "comm": False}
        obs = torch.as_tensor(np.stack([sim.observe(i, **kw) for i in range(sim.n)]))
        dist = self.actor(obs)
        return (dist.probs.argmax(-1) if self.deterministic else dist.sample()).numpy()
