"""Dashboard da terminale in stile Reel: un riquadro per agente attorno ad ASTRA,
barra di stato in basso con il costo in dollari. Richiede `rich`."""
from __future__ import annotations

import threading
from collections import deque

from rich.layout import Layout
from rich.live import Live
from rich.panel import Panel
from rich.text import Text

LINES_PER_PANE = 9


class Dashboard:
    def __init__(self, agents: list[str], title: str, cost_fn):
        self.agents = agents
        self.title = title
        self.cost_fn = cost_fn
        self.buffers = {name: deque(maxlen=LINES_PER_PANE) for name in ["ASTRA", "Auditor", *agents]}
        self.status = {name: "in attesa" for name in agents}
        self._lock = threading.Lock()
        self._live: Live | None = None

    # chiamato da log() nell'orchestratore
    def event(self, agent: str, msg: str) -> None:
        with self._lock:
            buf = self.buffers.setdefault(agent, deque(maxlen=LINES_PER_PANE))
            buf.append(msg)
            if msg.startswith("▶"):
                self.status[agent] = msg[1:].strip()[:40]
        if self._live:
            self._live.update(self.render())

    def _pane(self, name: str, subtitle: str = "") -> Panel:
        body = Text()
        for line in self.buffers.get(name, []):
            style = "green" if line.startswith("$") else "magenta" if line.startswith("▶") else ""
            if line.startswith("✓"):
                style = "bold green"
            elif line.startswith("✗"):
                style = "bold red"
            body.append(("● " if line.startswith("$") else "  ") + line[:120] + "\n", style=style)
        return Panel(body, title=f"[bold]{name.lower().replace(' ', '-')}[/]", subtitle=subtitle,
                     title_align="left", border_style="grey50")

    def render(self) -> Layout:
        root = Layout()
        rows = [self.agents[i:i + 2] for i in range(0, len(self.agents), 2)]
        top, bottom = rows[: (len(rows) + 1) // 2], rows[(len(rows) + 1) // 2:]

        def row_layout(pair):
            lay = Layout()
            lay.split_row(*[Layout(self._pane(a, self.status.get(a, ""))) for a in pair])
            return lay

        center = Layout()
        center.split_row(
            Layout(self._pane("ASTRA", "orchestrator"), ratio=3),
            Layout(self._pane("Auditor", "verifica"), ratio=2),
        )
        status = Text(f" ◆ {self.title} · astra + {len(self.agents)} agenti", style="cyan")
        status.append(f"   ${self.cost_fn():.2f}", style="bold yellow")
        root.split_column(
            *[Layout(row_layout(r)) for r in top],
            Layout(center),
            *[Layout(row_layout(r)) for r in bottom],
            Layout(status, size=1),
        )
        return root

    def __enter__(self):
        self._live = Live(self.render(), refresh_per_second=4, screen=True)
        self._live.__enter__()
        return self

    def __exit__(self, *exc):
        live, self._live = self._live, None
        live.__exit__(*exc)
