# CENTURION 2 — VTP-05 civilian research report

29 November 2026. **HOLD — aerodynamic validation.** Isolated point-mass ASK 21 glider experiment. Not a production FDM, training qualification, or real flight planning tool. No weapons, military aircraft, control laws, or operational missions. No changes to production or deployment.

## Local experimental results

- 29 dynamic simulations; 122,400 integration ticks; 8,727 telemetry samples.
- 115/115 numerical audit checks, 12/12 regression checks, 21/21 generic red-team checks passed in the local research package.
- 36 digitized flight-manual polar points; 10 used for calibration at 470 kg, 26 withheld. Of the 26: 24 PASS, 1 FAIL, 1 NOT EVALUABLE.
- RMS (same evaluable held-out points): at 470 kg, 0.121639 -> 0.009853 m/s; at 570 kg, 0.122681 -> 0.022758 m/s.
- At 570 kg and 107 km/h: 0.9470 vs 0.890 m/s; +0.0570 m/s, over the 0.05 m/s individual threshold. At 570 kg and 72 km/h: outside domain, no extrapolation.
- Maximum sampled disagreement with DOP853 for the same equations: 0.00024951 m, 0.00011794 m/s. This is numerical verification, not aircraft validation.
- Prior minimum-sink speed discrepancies at 469 and 563 kg remain unresolved.
- Local package manifest verified before publication; results are not a fresh GitHub CI run.

## Provenance and limitations

Source: [third-party transcription of the ASK 21 manual polar](https://github.com/MrChillStorm/ASK21/blob/main/fdm/polar_fm.csv), Git blob `9fb43e584fc4412a54ae533bd8b42e7d381ee24c`. Not original raw flight-test measurements. Original graph and source conditions have not been independently verified. No third-party model imported. Internal screening limits, not regulatory tolerances. Constant density and gravity, local coordinates, fixed lift coefficient per run, no actual attitude dynamics or controls, no stall or ground-contact model. Calibration and holdout from the same source are not fully independent validation.

The original executable ZIP, raw local outputs and checksum manifest are retained in the conversation. This branch is a research publication only. Do not merge into the production engine or use it for actual flight planning or training. Independent review and independently verified flight data remain necessary.

## v0.6 static civil reference screening (3 December 2026)

Run `python3 polar_screen_v06.py`. The original v0.5 dynamic model and protocol are unchanged. The new descriptive interpolation uses 10 alternating rows per mass group and checks the remaining eight per group. No extrapolation. Source blob verified. Results: 15/16 within the original pointwise tolerance; one remaining failure. The split differs from v0.5 and uses the same previously examined source, so no direct improvement or independent validation is claimed. See `polar-screen-v06.json`. Verdict remains HOLD. No production integration.
