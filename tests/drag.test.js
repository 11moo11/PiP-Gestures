// Tests the middle-button drag state machine from the userscript.   Run: node tests/drag.test.js
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "pip-gestures.uc.js"), "utf8");
const a = src.indexOf("// <drag>");
const b = src.indexOf("// </drag>");
if (a < 0 || b < 0) throw new Error("no // <drag> block");
const { createDrag } = new Function(src.slice(a, b) + "\nreturn { createDrag };")();

let failed = 0;
const ok = (label, cond) => {
  console.log((cond ? "PASS" : "FAIL") + "  " + label);
  if (!cond) failed++;
};
function harness() {
  const log = { starts: 0, ends: [], moves: [], total: [0, 0] };
  const drag = createDrag({
    start: () => log.starts++,
    move: (dx, dy) => { log.moves.push([dx, dy]); log.total[0] += dx; log.total[1] += dy; },
    end: (stillMs) => log.ends.push(stillMs),
  });
  return { drag, log };
}
const ev = (button, buttons, x, y) => ({ button, buttons, screenX: x, screenY: y });

let { drag, log } = harness();
ok("middle button down starts a drag", drag.down(ev(1, 4, 500, 400), 0) === true && drag.active && log.starts === 1);
drag.move(ev(0, 4, 510, 405), 10);
drag.move(ev(0, 4, 530, 395), 20);
ok("moves report the change in the cursor's screen position", JSON.stringify(log.moves) === "[[10,5],[20,-10]]");
ok("the deltas add up to the total cursor travel (no drift)", log.total[0] === 30 && log.total[1] === -5);
ok("releasing the middle button ends the drag", drag.up(ev(1, 0, 530, 395), 30) === true && !drag.active && log.ends.length === 1);
ok("moves after the release are ignored", drag.move(ev(0, 0, 600, 600), 40) === false && log.moves.length === 2);

({ drag, log } = harness());
ok("left button doesn't start a drag", drag.down(ev(0, 1, 5, 5), 0) === false && !drag.active);
ok("right button doesn't start a drag", drag.down(ev(2, 2, 5, 5), 0) === false && !drag.active);
drag.down(ev(1, 4, 5, 5), 0);
ok("a left-button release during a middle drag doesn't end it", drag.up(ev(0, 4, 5, 5), 5) === false && drag.active);

({ drag, log } = harness());
drag.down(ev(1, 4, 100, 100), 0);
drag.move(ev(0, 4, 110, 100), 8);
// The mouseup went to another app or window; the next move arrives with the middle button no longer down.
ok("a lost mouseup is recovered on the next move (buttons bit cleared)", drag.move(ev(0, 0, 400, 300), 300) === false && !drag.active && log.ends.length === 1);
ok("...and that move doesn't jerk the window", log.moves.length === 1);

({ drag, log } = harness());
drag.down(ev(1, 4, 0, 0), 0);
drag.move(ev(0, 4, 50, 0), 100);
drag.up(ev(1, 0, 50, 0), 600);
ok("end() reports how long the mouse had been still (500ms here)", log.ends[0] === 500);
({ drag, log } = harness());
drag.down(ev(1, 4, 0, 0), 0);
drag.move(ev(0, 4, 50, 0), 100);
drag.up(ev(1, 0, 50, 0), 110);
ok("a flick-and-release reports a short still time (10ms)", log.ends[0] === 10);

// A window that follows the cursor: it moves under the cursor, but screen coordinates are unaffected.
({ drag, log } = harness());
let win = { x: 300, y: 200 };
const start = { x: 420, y: 260 };
drag.down(ev(1, 4, start.x, start.y), 0);
let cx = start.x, cy = start.y;
for (let i = 1; i <= 50; i++) {
  cx += 7; cy += 3;
  drag.move(ev(0, 4, cx, cy), i * 8);
}
win = { x: 300 + log.total[0], y: 200 + log.total[1] };
ok("after a long drag the window moved exactly as far as the cursor did", win.x === 300 + 350 && win.y === 200 + 150);
ok("the cursor is still at the same spot inside the window as when the drag began",
  cx - win.x === start.x - 300 && cy - win.y === start.y - 200);

({ drag, log } = harness());
drag.down(ev(1, 4, 0, 0), 0);
drag.move(ev(0, 4, 0, 0), 10);
ok("a move with no change in position does nothing", log.moves.length === 0);

process.exit(failed ? 1 : 0);
