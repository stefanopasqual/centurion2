# CENTURION 2 — Research audit, 2026-11-29

HOLD overall. Archive SHA-256: `00548b464b0a391d24f3d13eb647256364ca006406af6cf11ad1a5a7ffcdb546`.

23/23 static GLB and geometry checks, 143 embedded image records, 3/3 negative controls. Six hangar regression tests passed in prior CI. Browser runtime NOT RUN. A380 original GLB missing; F-104 absent; J-20 external preview; texture conversion warnings for Typhoon, F-15E and Su-57. No aerodynamic validation of military aircraft. Civil ASK 21: 115/115 numerical checks, 24/26 held-out polar points pass, 1 fail, 1 outside domain. See [civil research report](https://github.com/stefanopasqual/centurion2/tree/research/vtp05-civilian/civilian-vtp05). No training qualification, no production changes. Archive includes offline audit script, individual reports and logs. No protected site or third-party meshes redistributed.

Source build: GitHub Actions 46270962103, commit a02f0f2ff6c24ad46b026bf5e93454ae591918e0.
