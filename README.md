# Ninth Block

A small third-person crime story for the browser. Cal Reyne comes home after six years, a day late for his brother's funeral. Five chapters, two endings. City, story and characters are original.

## Run

    cd block9
    python -m http.server 8000

Open http://localhost:8000 and click Start. No internet and no build step needed.

**You cannot die.** Health stops at 20. For normal danger set \`cannotDie: false\` under PLAYER in \`src/config.js\`. A mission can still fail: time runs out, Mags dies, or the car in chapter 1 is wrecked.

## Controls

WASD move or drive, mouse look, Shift sprint, C walk slowly, Space jump or handbrake, F get in or out, E use, 1 2 3 guns, H put gun away, right mouse aim, left mouse fire, R reload, G horn, Q radio, M map, F3 statistics, P or Esc pause.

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
12. F3 > frame rate, triangles, draw calls.
13. Final choice, chapter 5 > two different endings.
14. Resize the window > the picture still fills it.

## KNOWN ISSUES

- Checked by scripts in Chromium. Clicking Start, mouse capture, losing focus, resizing and the edge of the map were not tested by hand.
- Retry, time limits and resizing were not tested again after the last changes. Wrecking your own car in the final chase was never tested.
- 60 frames per second was not measured on a real graphics card.
- No wanted level, no ragdolls, no saved games, nobody visible inside moving traffic.
- Some tuning numbers are in main.js and vehicles.js instead of config.js.
- STUBS: 0 places marked TODO, FIXME or STUB in src.
