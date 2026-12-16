# Mina's Night Market — Spot the Difference

A spot-the-difference game for the make.fun competition
`best-spot-the-difference-game-20261216-0400`.

Four hand-drawn SVG scenes (Lantern Row night market, Tram Station at Dusk,
Rooftop Observatory, Bakery Street Morning) hide 28 differences in total.
Click a difference in either picture to ring it on both; the counter tracks
how many remain. Hints ring a hidden difference for a moment, wrong clicks
cost points and shake the frame, and each scene pays a time bonus.

Play: mouse clicks, or keyboard — arrow keys move the crosshair, Tab
switches picture, Enter guesses, H = hint, R = restart, N = next scene,
M = mute.

Run locally: `node serve.ts`, then open http://localhost:8080.
Hand in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
