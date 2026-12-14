# Dry Fire Drills

Every preset drill in the Dry Fire Bot (`/drill`, `/drills`, `/routine`, `/wall`). Pars are dry fire pars in seconds. Grandmaster pars are set per drill, and every other USPSA class's par comes from the class percentages (GM 100%, M 95%, A 85%, B 75%, C 60%, D 40%).

## Standard wall

![Paster wall diagram](assets/wall.png)

Stand 10 feet from the wall. Hang 4 targets at eye height, 3 feet apart, built from 1-inch pasters:  
**T1** (left) 2-inch square, 4 pasters in a 2x2 block: A-zone at about 10 yards  
**T2** single paster: A-zone at about 20 yards  
**T3** single paster with the bottom half taped over: hard cover at about 20 yards  
**T4** (right) 2-inch square: A-zone at about 10 yards  
At 10 feet, target size in inches = 20 / the yards you want to simulate. Stack more pasters for closer targets (3x3 is about 7 yards).

## How to use the par

Set your par so you make about 7 or 8 of 10 reps. When it gets easy, press **Par -0.1**. A rep counts only if the dot (or front sight) was inside the target when the hammer fell and you can call where it was. If your gun gives one real press per rep, press on the first target and call the rest by seeing the dot settle on each one.

## Fundamentals

### Trigger press

- **Targets:** Standard wall. Uses T2 (single paster).
- **Start:** Gun up on T2, sights or dot settled, finger on the trigger.
- **Do:** Press the instant you hear each beep. The dot or front sight must not move during the press. A string is 10 beeps with the timing randomized so you can't predict it. You don't need to reset the trigger: after the first press, pull the dead trigger with the same force as a live one. Stay on target the whole string. Run one string strong hand only, then one weak hand only. Pick Easy, Medium or Hard for how close together the beeps come.
- **Beeps:** 10 per string, at random gaps. Easy 1.5–2.5s apart, Medium 1–2s, Hard 0.5–1.5s
- **Reps:** 2 strings, rest 10s between strings
- **Bot name:** `trigger`

An exercise, not timed. The same for every class.

### Draw, close target

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press once on T1.
- **Reps:** 10, rest 4s between reps
- **Bot name:** `draw`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.75 | 0.80 | 0.90 | 1.00 | 1.25 | 1.90 |

### Draw, far target

- **Targets:** Standard wall. Uses T2 (single paster).
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press once on T2. See the dot settle inside the paster before you press.
- **Reps:** 10, rest 4s between reps
- **Bot name:** `draw-far`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.95 | 1.00 | 1.10 | 1.25 | 1.60 | 2.35 |

### Draw, hard cover

- **Targets:** Standard wall. Uses T3 (paster with the bottom half taped over).
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press once on the open top half of T3. A press on the tape doesn't count.
- **Reps:** 8, rest 4s between reps
- **Bot name:** `draw-hardcover`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.05 | 1.10 | 1.25 | 1.40 | 1.75 | 2.60 |

### Draw from surrender

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Holstered, wrists above shoulders.
- **Do:** At the beep, draw and press once on T1.
- **Reps:** 10, rest 4s between reps
- **Bot name:** `surrender`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.85 | 0.90 | 1.00 | 1.15 | 1.40 | 2.10 |

### Draw to 2 targets

- **Targets:** Standard wall. Uses T1 and T2.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw, press on T1, snap your eyes to T2 and stop the dot inside the paster. Next rep start on T4 and go to T3.
- **Reps:** 8, rest 4s between reps
- **Bot name:** `draw-2`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.00 | 1.05 | 1.20 | 1.35 | 1.65 | 2.50 |

### Transitions, all 4

- **Targets:** Standard wall. Uses T1 to T4.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press on T1, then move the dot to T2, T3 and T4, stopping it inside each one. Go right to left on the next rep.
- **Reps:** 8, rest 5s between reps
- **Bot name:** `transitions`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.35 | 1.40 | 1.60 | 1.80 | 2.25 | 3.40 |

### Transitions from ready

- **Targets:** Standard wall. Uses T1 to T4.
- **Start:** Gun up, aimed at T1, finger off the trigger.
- **Do:** At the beep, press on T1 and drive the dot across T2, T3 and T4. Eyes go first, gun follows. Switch direction every rep.
- **Reps:** 10, rest 4s between reps
- **Bot name:** `transitions-ready`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.85 | 0.90 | 1.00 | 1.15 | 1.40 | 2.10 |

### Wide transitions

- **Targets:** Standard wall. Uses T1 and T4 (9 feet apart).
- **Start:** Gun up, aimed at T1.
- **Do:** At the beep, press on T1, drive the gun to T4 with your legs and hips, then come back to T1. Three stops inside the squares.
- **Reps:** 8, rest 4s between reps
- **Bot name:** `wide`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.95 | 1.00 | 1.10 | 1.25 | 1.60 | 2.35 |

### Reload

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Gun up and aimed at T1, empty or dummy mag in the gun, spare on your belt.
- **Do:** At the beep, reload and press once on T1.
- **Reps:** 10, rest 6s between reps
- **Bot name:** `reload`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.85 | 0.90 | 1.00 | 1.15 | 1.40 | 2.10 |

### Draw, shot, reload, shot

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press on T1 (first par beep), reload, and get the dot back inside T1 (second par beep).
- **Reps:** 6, rest 8s between reps
- **Bot name:** `shot-reload-shot`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.75 / 1.75 | 0.80 / 1.85 | 0.90 / 2.05 | 1.00 / 2.35 | 1.25 / 2.90 | 1.90 / 4.40 |

### Strong hand only

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press once on T1 with your strong hand only. Support hand flat on your chest.
- **Reps:** 8, rest 4s between reps
- **Bot name:** `strong-hand`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.00 | 1.05 | 1.20 | 1.35 | 1.65 | 2.50 |

### Weak hand only

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Gun in your strong hand at low ready.
- **Do:** At the beep, pass the gun to your weak hand and press once on T1, weak hand only.
- **Reps:** 8, rest 5s between reps
- **Bot name:** `weak-hand`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.15 | 1.20 | 1.35 | 1.55 | 1.90 | 2.85 |

### Strong hand transitions

- **Targets:** Standard wall. Uses T1 to T4.
- **Start:** Gun up, aimed at T1, strong hand only. Support hand flat on your chest.
- **Do:** At the beep, press on T1 and drive the dot across T2, T3 and T4, stopping it inside each one. Switch direction every rep.
- **Reps:** 8, rest 4s between reps
- **Bot name:** `strong-transitions`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.05 | 1.10 | 1.25 | 1.40 | 1.75 | 2.60 |

### Weak hand transitions

- **Targets:** Standard wall. Uses T1 to T4.
- **Start:** Gun up, aimed at T1, weak hand only. Strong hand flat on your chest.
- **Do:** At the beep, press on T1 and drive the dot across T2, T3 and T4, stopping it inside each one. Switch direction every rep.
- **Reps:** 8, rest 4s between reps
- **Bot name:** `weak-transitions`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.20 | 1.25 | 1.40 | 1.60 | 2.00 | 3.00 |

### Reload and weak hand

- **Targets:** Standard wall. Uses T1 and T3.
- **Start:** Gun up and aimed at T1, empty or dummy mag in the gun, spare on your belt.
- **Do:** At the beep, reload, switch to weak hand only, and press on the open half of T3.
- **Reps:** 8, rest 8s between reps
- **Bot name:** `reload-weak`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.70 | 1.80 | 2.00 | 2.25 | 2.85 | 4.25 |

### Table start

- **Targets:** Standard wall. Uses T1. Put a table or shelf in front of you.
- **Start:** Unloaded gun flat on the table, hands flat beside it.
- **Do:** At the beep, pick the gun up, build your grip and press once on T1.
- **Reps:** 8, rest 5s between reps
- **Bot name:** `table-start`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.95 | 1.00 | 1.10 | 1.25 | 1.60 | 2.35 |

### Turn and draw

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Facing away from the wall, wrists above shoulders.
- **Do:** At the beep, turn, then draw (the gun stays holstered until you face the wall) and press once on T1.
- **Reps:** 8, rest 5s between reps
- **Bot name:** `turn-draw`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.10 | 1.15 | 1.30 | 1.45 | 1.85 | 2.75 |

### Step into a position

- **Targets:** Standard wall. Uses T2. Mark your 10-foot spot on the floor.
- **Start:** Holstered, two steps to the side of your mark.
- **Do:** At the beep, draw as you move, land on the mark with the gun already up, and press once on T2. Switch sides every rep.
- **Reps:** 8, rest 6s between reps
- **Bot name:** `step-in`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.40 | 1.45 | 1.65 | 1.85 | 2.35 | 3.50 |

### Bill drill (dry)

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Holstered, wrists above shoulders.
- **Do:** At the beep, draw and press on T1 (first par beep), then work the trigger 5 more times while holding the dot inside the square. All 6 done by the second par beep.
- **Reps:** 6, rest 5s between reps
- **Bot name:** `bill`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 0.75 / 1.60 | 0.80 / 1.70 | 0.90 / 1.90 | 1.00 / 2.15 | 1.25 / 2.65 | 1.90 / 4.00 |

### Designated target

- **Targets:** Standard wall. Uses T1, T2 and T4. T2 is the designated target.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and get 2 sight pictures on T2, 2 on T1, back to T2 for 2, 2 on T4, then 2 more on T2. Change the designated target every few reps.
- **Reps:** 5, rest 8s between reps
- **Bot name:** `designated`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 3.20 | 3.35 | 3.75 | 4.25 | 5.35 | 8.00 |

### Unloaded table start

- **Targets:** Standard wall. Uses T1. Put a table or shelf in front of you.
- **Start:** Empty gun flat on the table, slide forward. Empty or dummy mag beside it. Hands flat on the table.
- **Do:** At the beep, pick up the gun, seat the mag, rack the slide and press once on T1.
- **Reps:** 8, rest 6s between reps
- **Bot name:** `table-mag`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.70 | 1.80 | 2.00 | 2.25 | 2.85 | 4.25 |

## Positions and movement

### Pivot draw

- **Targets:** Standard wall. Uses T1 (2-inch square).
- **Start:** Standing side-on, the wall on your weak-hand side, wrists above shoulders.
- **Do:** At the beep, turn your feet and hips to the wall, draw as you square up and press once on T1. The gun stays holstered until you face the wall.
- **Reps:** 8, rest 5s between reps
- **Bot name:** `pivot`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.00 | 1.05 | 1.20 | 1.35 | 1.65 | 2.50 |

### Move between marks

- **Targets:** Standard wall. Uses T1 to T4. Put two floor marks 6 feet apart on your 10-foot line.
- **Start:** On the left mark, holstered, hands relaxed at sides.
- **Do:** At the beep, draw, press on T1 and stop on T2 (first par beep). Move to the right mark with the gun pointed at the wall and your finger out of the trigger guard, then T3 and T4 (second par beep). Start from the right mark on the next rep.
- **Reps:** 6, rest 8s between reps
- **Bot name:** `move-marks`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.00 / 2.40 | 1.05 / 2.55 | 1.20 / 2.80 | 1.35 / 3.20 | 1.65 / 4.00 | 2.50 / 6.00 |

## Steel Challenge

### Steel Challenge: first plate

- **Targets:** Standard wall. Uses any one target as the plate. Change it every few reps.
- **Start:** Holstered, wrists above shoulders, eyes already on the plate.
- **Do:** At the beep, draw straight to the plate and press once.
- **Reps:** 10, rest 4s between reps
- **Bot name:** `steel-first`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.00 | 1.05 | 1.20 | 1.35 | 1.65 | 2.50 |

### Steel Challenge: 5 plates

- **Targets:** Standard wall. Uses T1 to T4 plus one more 2-inch square, low and in the middle, as the stop plate.
- **Start:** Holstered, wrists above shoulders.
- **Do:** At the beep, draw and stop the dot inside each plate, stop plate last. Run 5 strings like a real stage.
- **Reps:** 5, rest 6s between reps
- **Bot name:** `steel-5`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.90 | 2.00 | 2.25 | 2.55 | 3.15 | 4.75 |

## Classifier style

### Classifier 25-09 run

- **Targets:** Standard wall. Uses T1 to T4. The wall is laid out for this classifier.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and get 2 sight pictures on each target, reload, switch to weak hand only, then 1 sight picture on each target.
- **Reps:** 3, rest 15s between reps
- **Bot name:** `cm-25-09`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 6.40 | 6.75 | 7.55 | 8.55 | 10.65 | 16.00 |

### El Presidente (CM 99-11 style)

- **Targets:** Standard wall. Uses T1, T2 and T4.
- **Start:** Facing away from the wall, wrists above shoulders.
- **Do:** At the beep, turn, draw, stop the dot on each of the three targets, reload, then on each of the three again.
- **Reps:** 5, rest 10s between reps
- **Bot name:** `el-prez`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 3.00 | 3.15 | 3.55 | 4.00 | 5.00 | 7.50 |

### Standards: strong to weak

- **Targets:** Standard wall. Uses T1 and T4.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press on T1 strong hand only (first par beep), pass the gun over and get on T4 weak hand only (second par beep).
- **Reps:** 5, rest 8s between reps
- **Bot name:** `strong-weak-string`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.00 / 2.30 | 1.05 / 2.40 | 1.20 / 2.70 | 1.35 / 3.05 | 1.65 / 3.85 | 2.50 / 5.75 |

### Reload between arrays

- **Targets:** Standard wall. Uses T1 to T4.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw, press on T1 and stop on T2, reload while your eyes go to T3, then T3 and T4.
- **Reps:** 6, rest 8s between reps
- **Bot name:** `reload-array`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 2.30 | 2.40 | 2.70 | 3.05 | 3.85 | 5.75 |

### Standards: long shot

- **Targets:** Standard wall. Uses T2. Step back to 15 feet, where the paster is an A-zone at about 30 yards.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw and press once on T2. The dot must be still inside the paster when the hammer falls.
- **Reps:** 8, rest 5s between reps
- **Bot name:** `long-shot`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.15 | 1.20 | 1.35 | 1.55 | 1.90 | 2.85 |

### Standards: hard cover pair

- **Targets:** Standard wall. Uses T3 and T2.
- **Start:** Holstered, hands relaxed at sides.
- **Do:** At the beep, draw to the open half of T3, press, then move to T2 and stop inside the paster.
- **Reps:** 8, rest 5s between reps
- **Bot name:** `hardcover-pair`

| GM | M | A | B | C | D |
|---|---|---|---|---|---|
| 1.25 | 1.30 | 1.45 | 1.65 | 2.10 | 3.10 |

## Routines

### Daily warm-up

A short everyday session.

1. Trigger press × 5
2. Draw, close target × 5
3. Draw, far target × 5
4. Transitions from ready × 5
5. Reload × 5

Bot name: `warmup`

### 25-09 focus

Builds up to full runs of classifier 25-09.

1. Trigger press × 10
2. Draw, close target × 6
3. Draw, far target × 6
4. Reload × 8
5. Transitions, all 4 × 6
6. Reload and weak hand × 8
7. Classifier 25-09 run × 3

Bot name: `25-09-focus`

### Classifier prep

The skills classifiers test most.

1. Turn and draw × 4
2. El Presidente (CM 99-11 style) × 3
3. Standards: hard cover pair × 4
4. Standards: strong to weak × 3
5. Standards: long shot × 4

Bot name: `classifier-prep`

### One-hand work

Strong and weak hand only.

1. Trigger press × 6
2. Strong hand only × 5
3. Weak hand only × 5
4. Reload and weak hand × 5
5. Standards: strong to weak × 4

Bot name: `one-hand`

### Reload session

Nothing but mag changes.

1. Reload × 8
2. Draw, shot, reload, shot × 5
3. Reload and weak hand × 5
4. Reload between arrays × 4

Bot name: `reloads`

### Steel Challenge night

Draws and strings for steel.

1. Steel Challenge: first plate × 6
2. Draw from surrender × 5
3. Steel Challenge: 5 plates × 5

Bot name: `steel-night`

### Match prep

A bit of everything before match day.

1. Draw to 2 targets × 4
2. Step into a position × 4
3. Wide transitions × 4
4. Draw, hard cover × 4
5. Table start × 3

Bot name: `match-prep`

### Starts and movement

Table starts, turns and moving between positions.

1. Table start × 3
2. Unloaded table start × 4
3. Turn and draw × 4
4. Pivot draw × 4
5. Step into a position × 4
6. Move between marks × 4

Bot name: `starts-movement`
