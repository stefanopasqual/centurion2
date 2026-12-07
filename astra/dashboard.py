"""Dashboard da terminale in stile Reel.

  ┌ worker ┐┌ worker ┐┌ worker ┐      i worker in alto e in basso (2 o 3 per riga)
  ┌ astra ──────┐┌ revisione ┐┌ integrazione ┐   lo staff al centro
  ┌ worker ┐┌ worker ┐┌ worker ┐
  ◆ progetto · astra + N agenti · compiti 3/8 · $12.40 / $30.00

Richiede `rich`.
"""
from __future__ import annotations

import threading
from collections import deque

from rich.layout import Layout
from rich.live import Live
from rich.panel import Panel
from rich.text import Text

LINES_PER_PANE = 9

# Pannelli centrali: ogni agente di staff finisce in uno di questi.
STAFF_PANES = {
    "ASTRA": ("astra", "orchestrator"),
    "Architetto": ("astra", "orchestrator"),
    "Integratore": ("integrazione", "merge e collaudo"),
    "Collaudatore": ("integrazione", "merge e collaudo"),
}
REVIEW_PANE = ("revisione", "auditor e revisori")


class Dashboard:
    def __init__(self, workers: list[str], staff: list[str], title: str, costs):
        self.workers, self.staff, self.title, self.costs = workers, staff, title, costs
        self.pane_of = {name: name for name in workers}
        self.members: dict[str, list[str]] = {name: [name] for name in workers}
        for name in staff:
            pane, _ = STAFF_PANES.get(name, REVIEW_PANE)
            self.pane_of[name] = pane
            self.members.setdefault(pane, []).append(name)
        self.subtitles = {p: s for p, s in [*STAFF_PANES.values(), REVIEW_PANE]}
        self.buffers = {pane: deque(maxlen=LINES_PER_PANE) for pane in self.members}
        self.status = {name: "in attesa" for name in workers}
        self.done, self.total = 0, 0
        self._lock = threading.Lock()
        self._live: Live | None = None

    # ------------------------------------------------------------------ eventi
    def event(self, agent: str, msg: str) -> None:
        with self._lock:
            pane = self.pane_of.get(agent, "revisione")
            buf = self.buffers.setdefault(pane, deque(maxlen=LINES_PER_PANE))
            shared = len(self.members.get(pane, [])) > 1
            buf.append((agent if shared else "", msg))
            if agent in self.status and msg.startswith("▶"):
                self.status[agent] = msg[1:].strip()[:40]
            elif agent in self.status and msg.startswith("✓"):
                self.status[agent] = "libero"
        self._refresh()

    def progress(self, done: int, total: int) -> None:
        self.done, self.total = done, total
        self._refresh()

    def _refresh(self) -> None:
        if self._live:
            self._live.update(self.render())

    # ------------------------------------------------------------------ disegno
    @staticmethod
    def _style(msg: str) -> tuple[str, str]:
        if msg.startswith("$"):
            return "● ", "green"
        if msg.startswith("▶") or msg.startswith("→"):
            return "  ", "magenta"
        if msg.startswith("✎"):
            return "  ", "cyan"
        if msg.startswith("⇄"):
            return "  ", "bold cyan"
        if msg.startswith("✓"):
            return "  ", "bold green"
        if msg.startswith("✗"):
            return "  ", "bold red"
        if msg.startswith("⚠"):
            return "  ", "bold yellow"
        return "  ", ""

    def _pane(self, pane: str) -> Panel:
        body = Text()
        for who, msg in self.buffers.get(pane, []):
            bullet, style = self._style(msg)
            body.append(bullet)
            if who:
                body.append(f"{who.lower()} ", style="dim")
            body.append(msg[:140] + "\n", style=style)
        cost = sum(self.costs.by_agent.get(m, 0.0) for m in self.members.get(pane, []))
        name = pane.lower().replace(" ", "-")
        model = ""
        if pane in self.status:
            model = "claude " + pane.split()[0].lower()
            sub = f"{self.status[pane]} · ${cost:.2f}"
        else:
            sub = f"{self.subtitles.get(pane, '')} · ${cost:.2f}"
        title = f"[bold]{name}[/]" + (f"  [dim]{model}[/]" if model else "")
        return Panel(body, title=title, subtitle=sub, title_align="left", border_style="grey50")

    def render(self) -> Layout:
        cols = 2 if len(self.workers) <= 4 else 3
        rows = [self.workers[i:i + cols] for i in range(0, len(self.workers), cols)]
        top, bottom = rows[: (len(rows) + 1) // 2], rows[(len(rows) + 1) // 2:]

        def row(names):
            lay = Layout()
            lay.split_row(*[Layout(self._pane(n)) for n in names],
                          *[Layout(Text(" ")) for _ in range(cols - len(names))])
            return lay

        center = Layout()
        staff_panes = [p for p in ("astra", "revisione", "integrazione") if p in self.members]
        center.split_row(*[Layout(self._pane(p), ratio=3 if p == "astra" else 2) for p in staff_panes])

        busy = sum(1 for s in self.status.values() if s not in ("in attesa", "libero"))
        status = Text(f" ◆ {self.title} · astra + {len(self.workers)} agenti ({busy} al lavoro)", style="cyan")
        if self.total:
            status.append(f" · compiti {self.done}/{self.total}", style="cyan")
        status.append(f"   ${self.costs.total:.2f}", style="bold yellow")
        status.append(f" / ${self.costs.budget:.2f}", style="dim")
        root = Layout()
        root.split_column(*[Layout(row(r)) for r in top], Layout(center),
                          *[Layout(row(r)) for r in bottom], Layout(status, size=1))
        return root

    def __enter__(self):
        self._live = Live(self.render(), refresh_per_second=4, screen=True)
        self._live.__enter__()
        return self

    def __exit__(self, *exc):
        live, self._live = self._live, None
        live.__exit__(*exc)
