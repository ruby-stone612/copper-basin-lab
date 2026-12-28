# Ninth Block

A small third-person crime story for the browser. Cal Reyne comes home after six years, a day late for his brother's funeral. Five chapters, two endings. City, story and characters are original.

## Run

    cd block9
    python -m http.server 8000

Open http://localhost:8000 and click Start. No internet and no build step needed.

**Infinite health.** Hits still flash and shake the camera, but health never goes down. For the old rule (health stops at 20) set \`infiniteHealth: false\` under PLAYER in \`src/config.js\`; for normal danger also set \`cannotDie: false\`. A mission can still fail: time runs out, Mags dies, or the car in chapter 1 is wrecked.

## Controls

WASD move or drive, mouse look, Shift sprint, C walk slowly, Space jump or handbrake, F get in or out, E use, 1 2 3 guns, H put gun away, right mouse aim, left mouse fire, R reload, G horn, Q radio, M map, V movie mode (black bars, no on-screen display except subtitles, film grain), F3 statistics, P or Esc pause.

## PLAN

- Data flow: input > one fixed step (player, people, camera, cars, world, pickups, missions, sky, effects, sound) > draw > picture effects > HUD.
- Base: config, rng, input, physics, assets, main. Picture: shaders, world, sky, post, effects. Play: character, camera, weapons, player, vehicles, npc, pickups. Story: missions, story. Interface: hud, debug, style.css. Sound: sounds, music, audio.
- Build order: Blender scripts (\`assets/scripts\`) > .blend and .glb > base > city and light > people and guns > cars and traffic > story > sound and voices.

## ASSUMPTIONS

- "Make me invisible so I will not die" was read as "make me impossible to kill".
- One small district instead of a whole city.
- three.js r170 is included, so nothing is loaded from the internet.
- Voices are computer-generated (Kokoro). Every run uses the same random seed.

## ASSETS

Textures are colour palettes of 64 px; shop signs share one 1024 px image. Collision uses simple shapes in \`src/physics.js\`, not the meshes.

| Object | Purpose | Triangles (near / far) | Collision |
|---|---|---|---|
| City | streets, buildings, signs | 32,732 | yes |
| Coupe, sedan, SUV, van | driving, traffic | 1,638 / 1,364 / 1,358 / 1,346 (one level each) | yes |
| Cal | player | 4,262 / 1,149 | yes |
| Mags | diner owner | 4,430 / 1,148 | yes |
| Vin | villain | 4,382 / 1,150 | yes |
| Rourke | detective | 4,110 / 1,149 | yes |
| 4 civilians | people in the street | 2,800 to 3,100 / about 900 | yes |
| 2 gunmen | enemies | about 2,800 / 899 | yes |
| 42 props | lamps, benches, hydrants and more | 9,134 together | large ones |
| Guns | pistol, submachine gun, shotgun | not counted | no |

Budget: models 10.9 of 15 MB, worst view 116,665 of 120,000 triangles, about 72 of 120 draw calls.

More street props come from [Poly Haven](https://polyhaven.com) (CC0, free for any use, no credit needed) in `assets/street2.pack`, built by `tools/street2.mjs` with Node instead of Blender (`cd tools && npm i && node street2.mjs`). They are placed under `STREET.things` in `src/config.js`. Each new prop is listed with its Poly Haven model, triangle count and authors.

| Prop | Poly Haven model | Triangles | By |
|---|---|---|---|
| wetsign | WetFloorSign_01 | 456 | Fran Calvente |
| chair | plastic_monobloc_chair_01 | 594 | Kuutti Siitonen |
| crate2 | plastic_crate_02 | 1,070 | Fabi_G |
| drum | Barrel_02 | 526 | Jorge Camacho |
| longcrate | wooden_crate_02 | 557 | James Ray Cock, Jurita Burger |
| propane | propane_tank | 701 | Slinc |
| lpg | small_lpg_tank | 414 | Ulan Cabanilla |
| cement | cement_bag | 220 | PierreB3D |
| generator | portable_generator | 3,811 | James Ray Cock |
| milcrate | wooden_military_crate | 1,580 | Prabhjinder Singh |
| case | old_military_crate | 976 | Jack Mavar |
| tote | plastic_container | 490 | PierreB3D |
| barrel3 | barrel_03 | 321 | Serhii Khromov |

## MILESTONES

Walking and camera, cars, gunfights, five chapters, sound and voices. They were built in one go, not delivered one by one.

## TEST CHECKLIST

1. Open the page > title screen with Start.
2. Click Start > mouse is captured, the opening scene plays with voice and subtitles.
3. WASD and mouse > Cal walks, camera follows. Shift > he runs.
4. Space > he jumps.
5. E at a marker > the goal changes.
6. F beside a car > he gets in. WASD > it drives. Space > handbrake. F > he gets out.
7. G > horn. Q > the radio changes.
8. M > map. P or Esc > pause.
9. 1, 2, 3 > guns you own. Right mouse > aim. Left mouse > fire. R > reload. H > gun away.
10. Stand in gunfire in chapter 3 > health stops at 20, Cal does not die.
11. Wreck the car in chapter 1 > mission fails and can be tried again.
12. F3 > frame rate, triangles, draw calls. V > black bars, the display hides apart from subtitles, stronger grain; V again > back to normal.
13. Final choice, chapter 5 > two different endings.
14. Resize the window > the picture still fills it.

## KNOWN ISSUES

- Checked by scripts in Chromium. Clicking Start, mouse capture, losing focus, resizing and the edge of the map were not tested by hand.
- All 17 chapter parts were restarted by script, each run for 20 seconds afterwards, with no errors. Time limits and resizing were not tested again after the last changes. Wrecking your own car in the final chase was never tested.
- 60 frames per second was not measured on a real graphics card.
- No wanted level, no ragdolls, no saved games, nobody visible inside moving traffic.
- Some tuning numbers are in main.js and vehicles.js instead of config.js.
- STUBS: 0 places marked TODO, FIXME or STUB in src.
