// Quadratic easings: position under constant gravity is quadratic in time,
// so ease-out on the way up (decelerating) and ease-in on the way down (accelerating).
const EASE_OUT_QUAD = 'cubic-bezier(0.5, 1, 0.89, 1)';
const EASE_IN_QUAD = 'cubic-bezier(0.11, 0, 0.5, 0)';

let revealed = false;    // the first launch has landed and set the reveal going
let revealDone = false;  // ...and the reveal has finished (later clicks misfire)

// Checked at click time, so it follows the visitor's current system setting
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// "Click me!" nudge: appears if the mug still hasn't been clicked this long after the page loads
const HINT_DELAY = 5000;
let mugClicked = false;
const hintTimer = setTimeout(showClickHint, HINT_DELAY);

function clickLogo(mug) {
    mugClicked = true;
    mug.removeAttribute('data-tooltip'); // it's been clicked: the cursor's "Click me!" goes too
    clearTimeout(hintTimer);
    hideClickHint();

    if (reducedMotion.matches) {
        // No launch, no reels: the same reveal as a short series of fades
        if (!revealed) {
            revealed = true;
            revealCalmly();
        }
        return;
    }

    if (mug.classList.contains('clicked')) return; // already in the air
    if (revealed && !revealDone) return;           // let the reveal finish first
    mug.classList.add('clicked');

    // It only gets one real launch; after that it just sputters
    if (revealed) {
        misfire(mug).then(() => mug.classList.remove('clicked'));
        return;
    }

    const { landed, settled } = launchMug(mug);
    landed.then(() => {
        revealed = true;
        revealName().then(revealDescriptors).then(revealNav).then(() => { revealDone = true; });
    });
    settled.then(() => mug.classList.remove('clicked'));
}

// A dud launch: the mug crouches like it's about to blast off, sputters, manages a feeble
// little pop (a fifth of its height), and drops back with a small squash and a sheepish
// wobble. Resolves once it's settled.
function misfire(mug) {
    const pop = mug.offsetHeight * 0.2;
    const CROUCH = 110, SPUTTER = 120, UP = 110, DOWN = 110, SETTLE = 200;
    const total = CROUCH + SPUTTER + UP + DOWN + SETTLE;
    const at = ms => ms / total;
    const sputterAt = step => at(CROUCH + (SPUTTER * step) / 4);
    const top = CROUCH + SPUTTER + UP, land = top + DOWN;

    return mug.animate([
        { translate: '0 0', scale: '1 1', rotate: '0deg', offset: 0, easing: 'ease-out' },
        { translate: '0 0', scale: '1.12 0.86', rotate: '0deg', offset: at(CROUCH) },                    // winds up...
        { translate: '-2px 0', scale: '1.13 0.85', rotate: '-3deg', offset: sputterAt(1) },              // ...sputters...
        { translate: '2px 0', scale: '1.1 0.88', rotate: '3deg', offset: sputterAt(2) },
        { translate: '-1px 0', scale: '1.13 0.85', rotate: '-2deg', offset: sputterAt(3), easing: EASE_OUT_QUAD },
        { translate: '0 0', scale: '0.95 1.07', rotate: '0deg', offset: at(CROUCH + SPUTTER) },          // ...and pops
        { translate: `0 ${-pop}px`, scale: '1 1', rotate: '-4deg', offset: at(top), easing: EASE_IN_QUAD },
        { translate: '0 0', scale: '1.1 0.9', rotate: '0deg', offset: at(land), easing: 'ease-out' },    // plop
        { translate: '0 0', scale: '0.98 1.02', rotate: '3deg', offset: at(land + SETTLE * 0.4), easing: 'ease-in-out' },
        { translate: '0 0', scale: '1 1', rotate: '-1.5deg', offset: at(land + SETTLE * 0.75), easing: 'ease-in-out' },
        { translate: '0 0', scale: '1 1', rotate: '0deg', offset: 1 },
    ], total).finished.catch(() => {});
}

// Crouch, shoot up off the top of the screen, fall back under gravity, squash on landing.
// `landed` resolves at the moment of impact, `settled` once the mug is fully at rest.
function launchMug(mug) {
    const CROUCH = 120, RISE = 600, FALL = 600, SETTLE = 280;
    const landTime = CROUCH + RISE + FALL;
    const total = landTime + SETTLE;

    // High enough to clear the top of the viewport
    const apex = mug.getBoundingClientRect().bottom + 40;

    // Height: ends exactly at impact
    const flight = mug.animate([
        { translate: '0 0', offset: 0 },
        { translate: '0 0', offset: CROUCH / landTime, easing: EASE_OUT_QUAD },
        { translate: `0 ${-apex}px`, offset: (CROUCH + RISE) / landTime, easing: EASE_IN_QUAD },
        { translate: '0 0', offset: 1 },
    ], { duration: landTime });

    const at = ms => ms / total;

    const squash = mug.animate([
        { scale: '1 1', offset: 0 },
        { scale: '1.15 0.8', offset: at(CROUCH) },                // crouch before takeoff
        { scale: '0.88 1.18', offset: at(CROUCH + 80) },          // stretch on takeoff
        { scale: '1 1', offset: at(CROUCH + 300) },
        { scale: '1 1', offset: at(landTime - 200) },
        { scale: '0.9 1.12', offset: at(landTime - 30) },         // stretch while falling fast
        { scale: '1.22 0.76', offset: at(landTime) },             // impact squash
        { scale: '0.96 1.05', offset: at(landTime + 140) },
        { scale: '1 1', offset: 1 },
    ], { duration: total });

    mug.animate([
        { rotate: '0deg', offset: 0 },
        { rotate: '0deg', offset: at(CROUCH) },
        { rotate: '-8deg', offset: at(CROUCH + RISE) },
        { rotate: '5deg', offset: at(landTime) },
        { rotate: '0deg', offset: 1 },
    ], { duration: total });

    return { landed: flight.finished, settled: squash.finished };
}

// Before the reveal both titles share one slot as wide as the wider one, so the mug can't
// shift while they swap. After the swap the old title is removed for good, and the slot
// fits the name alone.
function swapTitles(oldTitle, newTitle) {
    oldTitle.remove();
    newTitle.classList.remove('is-hidden');
}

// The mug's impact jolts the old title down and out, then the name drops in from above
// and lands with its own little squash and bounce.
async function revealName() {
    const [oldTitle, newTitle] = document.querySelectorAll('.title-text');

    await oldTitle.animate([
        { translate: '0 0', scale: '1 1', opacity: 1 },
        { translate: '0 0', scale: '1.04 0.85', opacity: 1, offset: 0.25, easing: 'ease-in' }, // jolted by the impact
        { translate: '0 0.6em', scale: '1 1', opacity: 0 },
    ], { duration: 260 }).finished;

    // The old title has done its job: take it out of the layout so the slot shrinks to fit
    // the name (no leftover gap before the mug). The name drops straight into its final
    // spot; the mug, which has to move over (and re-centre if the line count changed),
    // hops there from where it was rather than jumping.
    const mug = document.querySelector('.logo');
    const before = mug.getBoundingClientRect();
    swapTitles(oldTitle, newTitle);
    const after = mug.getBoundingClientRect();
    const dx = before.left - after.left, dy = before.top - after.top;

    // The name drops in; the mug's first hop touches down at the same moment it does, so the
    // two land as one beat. Whatever comes next waits for both to settle
    const DROP = 650;
    const TOUCHDOWN = 0.55; // share of the drop at which the name lands
    const hop = (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)
        ? hopOver(mug, dx, dy, DROP * TOUCHDOWN)
        : Promise.resolve();

    const drop = newTitle.animate([
        { translate: '0 -1.2em', scale: '1 1', opacity: 0, easing: EASE_IN_QUAD },
        { translate: '0 0', scale: '1 1', opacity: 1, offset: TOUCHDOWN, easing: 'ease-out' },
        { translate: '0 0', scale: '1.05 0.88', offset: 0.68, easing: 'ease-out' },   // landing squash
        { translate: '0 -0.12em', scale: '0.99 1.02', offset: 0.82, easing: EASE_IN_QUAD }, // small bounce
        { translate: '0 0', scale: '1 1', opacity: 1 },
    ], { duration: DROP, fill: 'backwards' }).finished;

    await Promise.all([drop, hop]);
}

// The mug skips over to its new spot, starting (dx, dy) px away from it: a quick crouch, a
// hop, a smaller second hop, then a little wobble as it settles. It stretches as it takes
// off, squashes on each landing and leans into the direction it's travelling. A short move
// (like the small up/down shift on phones) gets a single hop. Its first landing comes
// landAt ms from now. Resolves once it has settled.
function hopOver(mug, dx, dy, landAt) {
    const distance = Math.hypot(dx, dy);
    const twoHops = distance > 30;
    const lean = Math.abs(dx) < 4 ? 0 : -Math.sign(dx); // top of the mug tips toward where it's going
    const height = Math.min(42, distance * 0.35 + 12);   // first hop's height (px)

    // Timeline (ms): crouch, hop 1, (hop 2), settle
    const CROUCH = 70;
    const HOP1 = Math.max(200, landAt - CROUCH);
    const HOP2 = twoHops ? 190 : 0;
    const SETTLE = 150;
    const total = CROUCH + HOP1 + HOP2 + SETTLE;
    const at = ms => ms / total;

    // where each hop lands, as a share of the way: the first covers most of the distance
    const land1 = twoHops ? 0.68 : 1;
    const point = (share, lift = 0) => `${dx * (1 - share)}px ${dy * (1 - share) - lift}px`;

    const t1 = CROUCH, t1Apex = t1 + HOP1 / 2, t2 = t1 + HOP1, t2Apex = t2 + HOP2 / 2, t3 = t2 + HOP2;

    // Path: rise easing out to each apex, fall easing in to each landing, like gravity
    const path = [
        { translate: point(0), offset: 0 },
        { translate: point(0), offset: at(t1), easing: EASE_OUT_QUAD },
        { translate: point(land1 / 2, height), offset: at(t1Apex), easing: EASE_IN_QUAD },
        { translate: point(land1), offset: at(t2) },
    ];
    if (twoHops) {
        path[path.length - 1].easing = EASE_OUT_QUAD;
        path.push(
            { translate: point((land1 + 1) / 2, height * 0.4), offset: at(t2Apex), easing: EASE_IN_QUAD },
            { translate: point(1), offset: at(t3) },
        );
    }
    path.push({ translate: '0 0', offset: 1 });

    // Body: squash and stretch from its base, plus the lean and the final wobble
    const body = [
        { scale: '1 1', rotate: '0deg', offset: 0 },
        { scale: '1.1 0.88', rotate: `${lean * -3}deg`, offset: at(t1) },             // crouch
        { scale: '0.92 1.1', rotate: `${lean * 8}deg`, offset: at(t1 + 60) },         // stretch on take-off
        { scale: '1 1', rotate: `${lean * 8}deg`, offset: at(t1Apex) },
        { scale: '1.14 0.86', rotate: '0deg', offset: at(t2) },                        // land
    ];
    if (twoHops) {
        body.push(
            { scale: '0.96 1.05', rotate: `${lean * 5}deg`, offset: at(t2 + 50) },
            { scale: '1 1', rotate: `${lean * 5}deg`, offset: at(t2Apex) },
            { scale: '1.08 0.92', rotate: '0deg', offset: at(t3) },                    // smaller landing
        );
    }
    body.push(
        { scale: '0.98 1.02', rotate: `${lean * -3}deg`, offset: at(t3 + SETTLE * 0.45) }, // wobble
        { scale: '1 1', rotate: '0deg', offset: 1 },
    );

    // (easing per keyframe, so the body's poses line up with the path's timeline)
    mug.animate(path, total);
    return mug.animate(body.map(frame => ({ ...frame, transformOrigin: '50% 100%', easing: 'ease-in-out' })), total)
        .finished.catch(() => {}); // (cancelled: carry on anyway)
}

// Slot machine: every reel starts spinning at once, then they stop one after another
// (left to right on desktop, top to bottom on mobile), each overshooting slightly and
// settling. The spinning happens inside each descriptor's clipped window, so the text
// never crosses into the title. Each separator grows from a point, rotating as it grows,
// once the reel after it has stopped.
function revealDescriptors() {
    const line = document.querySelector('.descriptors');
    const reels = [...line.querySelectorAll('.descriptor-text')];
    const separators = [...line.querySelectorAll('.separator')];

    const SPIN = 110;          // one pass of a reel through its window (ms)
    const FIRST_SPINS = 3;     // passes before the first reel stops
    const EXTRA_SPINS = 2;     // each later reel spins this many passes longer
    const STOP = 450;          // the final, slowing slide into place
    const GROW = 450;          // separator growth

    const stopTime = i => (FIRST_SPINS + i * EXTRA_SPINS) * SPIN + STOP;

    line.classList.remove('is-hidden');

    const spins = reels.map((reel, i) => {
        const passes = FIRST_SPINS + i * EXTRA_SPINS;
        const total = stopTime(i);
        const keyframes = [];

        // Fast passes: enter from above, exit below, jump back to the top (blurred, like a reel)
        for (let p = 0; p < passes; p++) {
            const start = (p * SPIN) / total, end = ((p + 1) * SPIN) / total;
            keyframes.push(
                { offset: start, translate: '0 -100%', filter: 'blur(1.5px)', easing: 'linear' },
                { offset: end, translate: '0 100%', filter: 'blur(1.5px)' },
            );
        }

        // Final pass: slows into place, overshoots a touch and settles
        const stopStart = (passes * SPIN) / total;
        keyframes.push(
            { offset: stopStart, translate: '0 -100%', filter: 'blur(1px)', easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
            { offset: stopStart + (1 - stopStart) * 0.7, translate: '0 8%', filter: 'blur(0)', easing: 'ease-in-out' },
            { offset: 1, translate: '0 0', filter: 'blur(0)' },
        );

        return reel.animate(keyframes, { duration: total }).finished;
    });

    // Separator i sits between reels i and i+1: it appears once reel i+1 has stopped
    const grows = separators.map((separator, i) => separator.animate([
        { scale: '0', rotate: '-360deg' },
        { scale: '1', rotate: '0deg' },
    ], {
        duration: GROW,
        delay: stopTime(i + 1) - 150,
        easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)', // decelerates into its final size, no overshoot
        fill: 'backwards',
    }).finished);

    return Promise.all([...spins, ...grows]);
}

// The bar's pieces (←, the page name, →) rise up from below the bottom of the screen one
// after another, overshoot a little and settle, like they were bumped up by the landing.
function revealNav() {
    const nav = document.querySelector('.page-nav');
    const pieces = [...nav.children];

    nav.classList.remove('is-hidden');

    return Promise.all(pieces.map((piece, i) => piece.animate([
        { translate: '0 150%', opacity: 0, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        { translate: '0 -12%', opacity: 1, offset: 0.7, easing: 'ease-in-out' },
        { translate: '0 0', opacity: 1 },
    ], {
        duration: 600,
        delay: i * 90,
        fill: 'backwards',
    }).finished));
}

// Reduced-motion version of the whole reveal: nothing moves, each piece just fades in turn
async function revealCalmly() {
    const [oldTitle, newTitle] = document.querySelectorAll('.title-text');
    const descriptors = document.querySelector('.descriptors');
    const nav = document.querySelector('.page-nav');
    const fade = (el, from, to, duration) =>
        el.animate([{ opacity: from }, { opacity: to }], { duration, easing: 'ease-out' }).finished;

    await fade(oldTitle, 1, 0, 200);
    swapTitles(oldTitle, newTitle);
    await fade(newTitle, 0, 1, 350);

    descriptors.classList.remove('is-hidden');
    await fade(descriptors, 0, 1, 400);

    nav.classList.remove('is-hidden');
    await fade(nav, 0, 1, 400);
}

// Arriving straight at another page (a link to #history, say): there's no mug to click
// there, so skip the reveal and put the home screen in its revealed state right away
function revealInstantly() {
    if (revealed) return;
    revealed = true;
    revealDone = true;
    mugClicked = true;
    clearTimeout(hintTimer);
    document.querySelector('.logo').removeAttribute('data-tooltip');
    const [oldTitle, newTitle] = document.querySelectorAll('.title-text');
    swapTitles(oldTitle, newTitle);
    document.querySelector('.descriptors').classList.remove('is-hidden');
    document.querySelector('.page-nav').classList.remove('is-hidden');
}

// The text writes itself in, the arrow draws itself from the text down to the mug, and the
// arrowhead flicks on; then it stays put until the mug is clicked.
function showClickHint() {
    if (mugClicked) return;
    const hint = document.querySelector('.click-hint');
    const text = hint.querySelector('.click-hint-text');
    const curl = hint.querySelector('.click-hint-curl');
    const head = hint.querySelector('.click-hint-head');

    hint.classList.add('is-shown');

    if (reducedMotion.matches) {
        // Nothing writes or draws: the finished hint just fades in
        hint.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' });
        return;
    }

    // Each stroke has pathLength="1", so a dash of 1 offset by 1 is "not drawn yet".
    // At exactly that offset the next dash starts right on the path's end, and with round
    // line caps that zero-length dash shows up as a dot at the tip, so the stroke is also kept
    // transparent until the instant it starts drawing.
    const draw = (path, duration, delay) => path.animate([
        { strokeDasharray: 1, strokeDashoffset: 1, opacity: 0 },
        { strokeDasharray: 1, strokeDashoffset: 0.999, opacity: 1, offset: 0.001 },
        { strokeDasharray: 1, strokeDashoffset: 0, opacity: 1 },
    ], { duration, delay, easing: 'ease-in-out', fill: 'backwards' }).finished;

    // "Written" left to right: a clip edge sweeps across the text like a pen, then the arrow
    // carries on from where the text ends. The clip reaches a little past the text box on
    // every side so the handwriting font's loops and overhangs aren't cut off.
    const WRITE = 650, CURL = 700, HEAD = 180;
    text.animate([
        { clipPath: 'inset(-25% 100% -25% -10%)' },
        { clipPath: 'inset(-25% -10% -25% -10%)' },
    ], { duration: WRITE, easing: 'cubic-bezier(0.4, 0.1, 0.6, 0.9)', fill: 'backwards' });
    draw(curl, CURL, WRITE).catch(() => {}); // cancelled if the mug is clicked mid-draw
    draw(head, HEAD, WRITE + CURL).catch(() => {});
}

// Quick fade-out (if it's showing at all), then tidy up every hint animation
function hideClickHint() {
    const hint = document.querySelector('.click-hint');
    if (!hint.classList.contains('is-shown')) return;

    hint.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' })
        .finished.then(() => {
            hint.classList.remove('is-shown');
            hint.getAnimations({ subtree: true }).forEach(a => a.cancel());
        });
}
