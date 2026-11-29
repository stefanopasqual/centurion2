# CENTURION 2 — Virtual Test Pilot v0.5 executable research

Civil-only isolated ASK 21 point-mass glider study, not production or qualified training software. No military model, attitude dynamics, control laws, stall, ground contact, propulsion, or full flight model. Do not use for real flight planning or training.

## Reproduction
From this directory, with Node.js and Python with NumPy/SciPy installed:

    sha256sum -c protocol.sha256
    python calibrate.py
    node flight.mjs
    python audit.py
    node --test test.mjs telemetry.test.mjs
    node redteam.mjs

The audit returns exit 2 intentionally while the aerodynamic verdict is HOLD. Generated CSV/JSON traces are reproduced by the commands, not stored here. Prior output SHA-256 values are listed in first-run.sha256; exact matching depends on runtime and dependency versions. Tests were executed locally, not in a new GitHub CI run. See the parent README for the 36-point dataset source and caveats.

## Prior findings
115/115 numerical checks; 12/12 regression checks; 21/21 generic red-team checks. 24 of 26 holdout points pass, one fails and one is not evaluable. The 29 simulations use constant-density, fixed-lift-coefficient point-mass dynamics. No aircraft or operational training qualification. This publication does not change main or the deployed simulator.
