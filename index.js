// Quadratic easings: position under constant gravity is quadratic in time,
// so ease-out on the way up (decelerating) and ease-in on the way down (accelerating).
const EASE_OUT_QUAD = 'cubic-bezier(0.5, 1, 0.89, 1)';
const EASE_IN_QUAD = 'cubic-bezier(0.11, 0, 0.5, 0)';

let revealed = false;

// Checked at click time, so it follows the visitor's current system setting
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function clickLogo(mug) {
    if (reducedMotion.matches) {
        // No launch, no reels: the same reveal as a short series of fades
        if (!revealed) {
            revealed = true;
            revealCalmly();
        }
        return;
    }

    if (mug.classList.contains('clicked')) return; // already airborne
    mug.classList.add('clicked');

    const { landed, settled } = launchMug(mug);
    landed.then(() => {
        if (revealed) return; // the reveal only plays on the first landing
        revealed = true;
        revealName().then(revealDescriptors).then(revealNav);
    });
    settled.then(() => mug.classList.remove('clicked'));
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

// The mug's impact jolts the old title down and out, then the name drops in from above
// and lands with its own little squash and bounce.
async function revealName() {
    const [oldTitle, newTitle] = document.querySelectorAll('.title-text');

    await oldTitle.animate([
        { translate: '0 0', scale: '1 1', opacity: 1 },
        { translate: '0 0', scale: '1.04 0.85', opacity: 1, offset: 0.25, easing: 'ease-in' }, // jolted by the impact
        { translate: '0 0.6em', scale: '1 1', opacity: 0 },
    ], { duration: 260 }).finished;

    // The new title may take a different number of lines; the mug re-centres on it,
    // so glide it from where it was rather than letting it jump
    const mug = document.querySelector('.logo');
    const mugTopBefore = mug.getBoundingClientRect().top;
    oldTitle.classList.add('is-hidden');
    newTitle.classList.remove('is-hidden');
    const shift = mugTopBefore - mug.getBoundingClientRect().top;
    if (Math.abs(shift) > 0.5) {
        mug.animate([
            { translate: `0 ${shift}px` },
            { translate: '0 0' },
        ], { duration: 350, easing: 'ease-out' });
    }

    await newTitle.animate([
        { translate: '0 -1.2em', scale: '1 1', opacity: 0, easing: EASE_IN_QUAD },
        { translate: '0 0', scale: '1 1', opacity: 1, offset: 0.55, easing: 'ease-out' },
        { translate: '0 0', scale: '1.05 0.88', offset: 0.68, easing: 'ease-out' },   // landing squash
        { translate: '0 -0.12em', scale: '0.99 1.02', offset: 0.82, easing: EASE_IN_QUAD }, // small bounce
        { translate: '0 0', scale: '1 1', opacity: 1 },
    ], { duration: 650, fill: 'backwards' }).finished;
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

// The links rise up from below the bottom of the screen one after another, overshoot a
// little and settle, like they were bumped up by the landing.
function revealNav() {
    const nav = document.querySelector('.sticky-bar');
    const links = [...nav.querySelectorAll('a')];

    nav.classList.remove('is-hidden');

    return Promise.all(links.map((link, i) => link.animate([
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
    const nav = document.querySelector('.sticky-bar');
    const fade = (el, from, to, duration) =>
        el.animate([{ opacity: from }, { opacity: to }], { duration, easing: 'ease-out' }).finished;

    await fade(oldTitle, 1, 0, 200);
    oldTitle.classList.add('is-hidden');
    newTitle.classList.remove('is-hidden');
    await fade(newTitle, 0, 1, 350);

    descriptors.classList.remove('is-hidden');
    await fade(descriptors, 0, 1, 400);

    nav.classList.remove('is-hidden');
    await fade(nav, 0, 1, 400);
}
