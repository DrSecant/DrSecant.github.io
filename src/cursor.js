/* Custom cursor: markup at the end of index.html, styles in cursor.css. */

// Follows the mouse exactly. Only takes over on devices with a real mouse (precise pointer
// that can hover); touch screens never see it. The system cursor is hidden only after the
// first mouse movement, so if this script fails the normal cursor stays.
//
// Tooltips: hovering anything with a data-tooltip="…" attribute (or inside one) stretches the
// cursor's ball sideways into a pill showing that text; moving off shrinks it back.
//
// Tilt: while moving, the cursor leans toward where it's heading (turning round its tip, so
// the click point never moves) and settles back upright when the mouse stops.
//
// Edges: near the right edge the whole cursor swings round to point up-right, with the pill
// growing leftwards; near the bottom it swings to sit above the tip. It swings back once
// there's room again, so everything stays on screen without anything sliding out of place.
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
const cursorCalm = window.matchMedia('(prefers-reduced-motion: reduce)'); // no tilt, no swing
const EDGE_MARGIN = 8;  // px kept clear between the cursor and the edge of the screen
const EDGE_RETURN = 16; // extra room needed before swinging back, so it doesn't flicker at the line

// Which way the triangle's body points from its tip, in degrees clockwise from "right"
// (matches --cursor-angle in cursor.css). 45 is the usual: body down-right, tip up-left
const REST_ANGLE = 45;
const MAX_TILT = 30;       // the furthest it leans either way, in degrees
const TILT_PER_SPEED = 18; // degrees of lean per px/ms of sideways speed (a brisk flick hits the max)
const TILT_EASE_MS = 70;   // how quickly the lean catches up with the movement; lower is snappier
const SWING_EASE_MS = 60;  // how quickly it swings round at an edge (about 0.2s in all)
const STILL_AFTER_MS = 60; // no mouse event for this long counts as stopped

const toRad = deg => deg * Math.PI / 180;

document.addEventListener('DOMContentLoaded', () => {
    const cursor = document.querySelector('.cursor');
    const ball = cursor.querySelector('.cursor-ball');
    const label = cursor.querySelector('.cursor-label');
    const root = document.documentElement;

    const ballSize = ball.offsetHeight;
    // How far the ball's centre sits from the tip (its left is placed on that centre)
    const ballDistance = ball.offsetLeft / Math.cos(toRad(REST_ANGLE));
    let ballWidth = ballSize; // current target width of the ball/pill
    let tooltip = null;       // text currently shown, or null
    let pointer = null;       // last mouse position, once the mouse has moved

    // ---- Tooltip ----
    function showTooltip(text) {
        if (text === tooltip) return;
        tooltip = text;
        if (text) {
            label.textContent = text;
            ballWidth = Math.max(ballSize, label.offsetWidth);
            ball.style.width = `${ballWidth}px`;
            cursor.classList.add('has-label');
        } else {
            ballWidth = ballSize;
            ball.style.width = '';
            cursor.classList.remove('has-label');
        }
    }

    // Show the tooltip of whatever is under the pointer right now
    function updateTooltip(target) {
        const tagged = target?.closest?.('[data-tooltip]');
        showTooltip(tagged ? tagged.dataset.tooltip : null);
    }

    // ---- Swinging round at the edges ----
    let flipX = false;     // swung to point up-right, pill growing leftwards
    let flipY = false;     // swung so the ball sits above the tip
    let base = REST_ANGLE; // the direction it's pointing right now, part way through a swing

    // How far the cursor reaches right of / below the click point when the ball sits beside it
    // (the ball's outer edge always reaches further than the triangle), against the room left
    function chooseSide() {
        const offset = ballDistance * Math.SQRT1_2; // the ball's centre, sideways and down
        const reachRight = offset + ballWidth - ballSize / 2;
        const reachDown = offset + ballSize / 2;
        const roomRight = root.clientWidth - EDGE_MARGIN - pointer.x;
        // (innerHeight: the page has no doctype, so the html element is as tall as the whole page)
        const roomBelow = window.innerHeight - EDGE_MARGIN - pointer.y;
        flipX = reachRight > roomRight - (flipX ? EDGE_RETURN : 0);
        flipY = reachDown > roomBelow - (flipY ? EDGE_RETURN : 0);
    }

    function targetBase() {
        return (flipX ? 180 - REST_ANGLE : REST_ANGLE) * (flipY ? -1 : 1);
    }

    // ---- Tilt ----
    // Only movement across the triangle's axis makes it lean: the tip swings toward that side,
    // and moving straight along the axis leaves it upright. The speed comes from the mouse
    // events; each frame the lean eases toward a target set by that speed, and once the mouse
    // has gone still the target is 0, so it settles back.
    let speed = 0;        // sideways speed in px/ms (positive: tip swings clockwise)
    let lastMove = null;  // { x, y, t } of the previous mouse event
    let lean = 0;

    function trackSpeed(event) {
        if (lastMove) {
            const dt = event.timeStamp - lastMove.t;
            if (dt > 0) {
                const b = toRad(targetBase());
                const across = Math.sin(b) * (event.clientX - lastMove.x) - Math.cos(b) * (event.clientY - lastMove.y);
                // light smoothing: single events can be uneven
                speed += (across / dt - speed) * (dt > STILL_AFTER_MS ? 1 : 0.5);
            }
        }
        lastMove = { x: event.clientX, y: event.clientY, t: event.timeStamp };
    }

    // ---- Drawing ----
    function draw() {
        // how far through the swing to pointing up-right: 0 with the ball on the right, 1 on the left
        const flip = Math.min(1, Math.max(0, (Math.SQRT1_2 - Math.cos(toRad(base))) / (2 * Math.SQRT1_2)));
        cursor.style.setProperty('--cursor-angle', `${base + lean}deg`);
        cursor.style.setProperty('--cursor-lean', `${lean}deg`);
        cursor.style.setProperty('--pill-flip', flip);
    }

    // One loop for both the lean and the swing; it only runs while there's something to animate
    let frame = 0;
    let lastFrame = 0;

    function animate(now) {
        frame = 0;
        const dt = lastFrame ? Math.min(now - lastFrame, 100) : 16;
        lastFrame = now;
        const ease = ms => 1 - Math.exp(-dt / ms);

        // lean (reduced motion switched on mid-lean counts as stopped, so it settles upright)
        const moving = lastMove && now - lastMove.t < STILL_AFTER_MS && !cursorCalm.matches;
        const leanTarget = moving ? Math.max(-MAX_TILT, Math.min(MAX_TILT, speed * TILT_PER_SPEED)) : 0;
        lean += (leanTarget - lean) * ease(TILT_EASE_MS);
        if (!moving && Math.abs(lean) < 0.05) lean = 0;

        // swing the short way round toward the side chosen for this edge
        const turn = ((targetBase() - base + 540) % 360) - 180;
        base = Math.abs(turn) < 0.05 ? targetBase() : base + turn * ease(SWING_EASE_MS);

        draw();
        if (moving || lean !== 0 || base !== targetBase()) {
            frame = requestAnimationFrame(animate);
        } else {
            lastFrame = 0;
        }
    }

    function stopAnimating() {
        cancelAnimationFrame(frame);
        frame = 0;
        lastFrame = 0;
    }

    // Pick the side for where the pointer is now, then animate there (or jump, for reduced motion)
    function update() {
        chooseSide();
        if (cursorCalm.matches) {
            stopAnimating();
            lean = 0;
            base = targetBase();
            draw();
        } else if (!frame) {
            frame = requestAnimationFrame(animate);
        }
    }

    window.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || !finePointer.matches) return;
        root.classList.add('has-custom-cursor');
        const arriving = !cursor.classList.contains('is-visible');
        pointer = { x: event.clientX, y: event.clientY };
        cursor.style.translate = `${pointer.x}px ${pointer.y}px`;
        cursor.classList.add('is-visible');
        updateTooltip(event.target);
        trackSpeed(event);
        if (arriving) {
            // coming in from off the page: appear already facing the right way, not mid-swing
            chooseSide();
            base = targetBase();
            draw();
        }
        update();
    });

    // The page can change under a mouse that isn't moving: scrolling slides other elements
    // beneath it, and a click can change or remove the hovered element's tooltip (the mug
    // drops its "Click me!"). Look again at what's under the pointer after either; and after
    // a resize the edges have moved
    function recheck() {
        if (!pointer || !cursor.classList.contains('is-visible')) return;
        updateTooltip(document.elementFromPoint(pointer.x, pointer.y));
        update();
    }
    window.addEventListener('scroll', recheck, { passive: true, capture: true }); // (capture: pages scroll on their own)
    window.addEventListener('resize', recheck);
    document.addEventListener('click', () => requestAnimationFrame(recheck));
    // ...and a tooltip can be reworded while the mouse rests on it (the Contact page's send
    // button, as you type)
    new MutationObserver(recheck).observe(document.body, { subtree: true, attributeFilter: ['data-tooltip'] });

    // Gone when the pointer leaves the window; it reappears on the next move back in
    root.addEventListener('mouseleave', () => {
        cursor.classList.remove('is-visible');
        showTooltip(null);
        stopAnimating(); // come back upright, not mid-lean
        lean = 0;
        speed = 0;
        lastMove = null;
    });
});
