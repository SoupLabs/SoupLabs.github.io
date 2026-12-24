import { Cafe } from "./vendor/cafe/cafe.js";
import { Floor } from "./vendor/cafe/floor.js";
import { PLANS } from "./vendor/cafe/plans.js";
import { draw } from "./vendor/sprout/canvas.js";
import { run } from "./vendor/sprout/interpreter.js";

const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// The garden in the bowl, written in Sprout.
const GARDEN = `
plant herb(height, lean) {
  width 4
  let step = 0
  repeat 9 {
    color '#ffffff'
    grow height / 9
    turn lean
    step = step + 1
    if step > 2 and step < 9 {
      color '#ffcf70'
      branch { turn 58   leaf height * 0.19 }
      branch { turn -58  leaf height * 0.19 }
    }
  }
}

plant bloom(height, lean) {
  width 4
  color '#ffffff'
  let step = 0
  repeat 10 {
    grow height / 10
    turn lean
    step = step + 1
    if step == 4 { branch { turn 50  leaf 30 } }
    if step == 6 { branch { turn -50 leaf 30 } }
  }
  color '#2c1220'
  flower random(26, 38)
}

plant tree(size) {
  if size < 12 {
    color '#ffffff'
    flower random(9, 14)
    stop
  }
  color '#2c1220'
  width size / 8
  grow size * random(0.8, 1)
  branch { turn random(14, 32)   tree(size * 0.74) }
  branch { turn random(-32, -14) tree(size * 0.74) }
}

jump 0
branch { turn -90 jump 190 turn 72  herb(random(170, 220), random(0, 3)) }
branch { turn -90 jump 120 turn 84  bloom(random(210, 290), random(-1, 1)) }
branch { turn 90  jump 10  turn -90 tree(random(76, 88)) }
branch { turn 90  jump 120 turn -84 bloom(random(200, 280), random(-1, 1)) }
branch { turn 90  jump 190 turn -72 herb(random(170, 220), random(-3, 0)) }
`;

const FERN = `plant frond(size, lean) {
  if size < 3 { stop }
  width size / 14
  grow size * 0.3
  branch {
    turn 52
    frond(size * 0.42, lean)
  }
  branch {
    turn -52
    frond(size * 0.42, -lean)
  }
  turn lean
  frond(size * 0.86, lean)
}

color '#2f7d4f'
frond(70, 3)`;

/** Returns a function that grows the shapes on a canvas, and keeps them sharp on resize. */
function gardenOn(canvas, duration) {
  let shapes = [];
  let progress = 0;
  let frame = 0;
  new ResizeObserver(() => draw(canvas, shapes, progress)).observe(canvas);
  return (nextShapes) => {
    shapes = nextShapes;
    cancelAnimationFrame(frame);
    const start = performance.now();
    const step = (now) => {
      progress = calm.matches ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      draw(canvas, shapes, progress);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
}

/** Calls back with true or false as an element scrolls in and out of view. */
function onVisible(element, callback) {
  new IntersectionObserver(([entry]) => callback(entry.isIntersecting), { threshold: 0.2 }).observe(element);
}

// The bowl
const growGarden = gardenOn($("garden"), 2600);
let seed = 4;
growGarden(run(GARDEN, { seed }));
$("regrow").addEventListener("click", () => {
  seed = 1 + Math.floor(Math.random() * 99999);
  growGarden(run(GARDEN, { seed }));
});

// Sprout
$("sproutCode").textContent = FERN;
const growFern = gardenOn($("sproutPlant"), 2200);
let fernGrown = false;
onVisible($("sproutPlant"), (visible) => {
  if (visible && !fernGrown) growFern(run(FERN));
  fernGrown ||= visible;
});

// Rush Hour Café: a live shift that only runs while it is on screen
const floor = new Floor($("cafe"));
const plans = ["random", "shortest", "shared"];
let shift = 0;
let cafe;
function openCafe() {
  const plan = plans[shift % plans.length];
  // Three plans in a row face the same customers, then a new day begins.
  cafe = new Cafe({ plan, crowd: 34, trainee: true, seed: 1 + Math.floor(shift / plans.length) });
  floor.reset();
  $("cafePlan").textContent = `Plan: ${PLANS[plan].name.toLowerCase()}`;
  shift++;
}
openCafe();

let cafeFrame = 0;
let last = 0;
let owed = 0;
function playCafe(now) {
  const seconds = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  owed += seconds * 5;
  while (owed >= 0.1) {
    cafe.tick();
    owed -= 0.1;
    if (cafe.done) openCafe();
  }
  floor.draw(cafe, seconds);
  const { served, lost } = cafe.summary();
  $("cafeScore").textContent = `${served} served, ${lost} gave up`;
  cafeFrame = requestAnimationFrame(playCafe);
}
onVisible($("cafe"), (visible) => {
  cancelAnimationFrame(cafeFrame);
  if (!visible) return;
  if (calm.matches) {
    // A single still moment from the middle of the rush.
    while (cafe.time < 90) cafe.tick();
    floor.draw(cafe, 0, true);
    const { served, lost } = cafe.summary();
    $("cafeScore").textContent = `${served} served, ${lost} gave up`;
    return;
  }
  last = performance.now();
  cafeFrame = requestAnimationFrame(playCafe);
});
