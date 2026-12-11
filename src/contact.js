/* The Contact page: loads its content (pages/contact.html) into <section id="contact">, and
   keeps the send button disabled until both fields are filled in properly. Sending launches the
   button's paper airplane off the side of the screen while Formspree, which emails the message
   on, is handed a cleaned-up copy.
   Styles: contact.css. */

// Asked for straight away, so it's normally there before anyone reaches the page
const contactContent = fetch('pages/contact.html').then(response => {
    if (!response.ok) throw new Error(`pages/contact.html: ${response.status}`);
    return response.text();
});
contactContent.catch(() => {}); // (a failure is dealt with below, once there's a page to show it on)

// What the cursor's tooltip says over the send button (and the hint under it)
const CONTACT_HINTS = {
    noEmail: 'Where should we send our carrier pigeons?',
    badEmail: 'I think there\'s something missing from that email.',
    noMessage: 'I\'m all ears! Just drop a quick note.',
    ready: 'Ready for takeoff!',
    flying: 'Off it goes!',
    resting: 'Our pigeons are catching their breath. One moment!',
};

// What's shown under the button once it's clear how sending went
const CONTACT_RESULTS = {
    sent: 'Your message has landed. Thanks for saying hello!',
    badEmail: 'That email address was turned away. Could you double-check it?',
    tooMany: 'The skies are a bit crowded right now. Please try again in a minute.',
    unsure: 'I lost sight of that one, so it may not have arrived. Your message is still here if you\'d like to try again.',
    failed: 'That one didn\'t make it. Your message is still here, so please try again in a bit.',
};

// The form's public address at Formspree (not a secret: it can only be used to send to it)
const CONTACT_ENDPOINT = 'https://formspree.io/f/xpprpzbv';
const SEND_TIMEOUT = 15000; // ms to wait for an answer
const REST = 30000;         // ms before another message can be sent

// One ordinary address: name@domain.tld. Stricter than the browser's own check, which is happy
// with "me@home". No spaces, commas or angle brackets, so it can never be a list of addresses
const EMAIL_NAME = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i;
const EMAIL_DOMAIN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$/i;

function isEmail(text) {
    const at = text.lastIndexOf('@');
    const name = text.slice(0, at), domain = text.slice(at + 1);
    return at > 0 && text.length <= 254 && name.length <= 64
        && EMAIL_NAME.test(name) && EMAIL_DOMAIN.test(domain);
}

// At least one character you can see: spaces, blank lines and invisible characters don't count
const hasText = text => /[\p{L}\p{N}\p{P}\p{S}]/u.test(text);

// ---- Sending ----
// Takes out what can't be seen but could cause trouble: control characters (bar tabs and new
// lines), the ones that make text read in a different order than it's written, and invisible
// spacers. Everything visible is left exactly as typed.
const HIDDEN_CHARACTERS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;
const cleanText = text => text.replace(/\r\n?/g, '\n').replace(HIDDEN_CHARACTERS, '').trim();

// Resolves to the name of one of the CONTACT_RESULTS; never throws
async function sendMessage({ email, message, trap }) {
    const data = new FormData();
    data.set('email', email);     // Formspree makes this the reply-to address
    data.set('message', message);
    data.set('subject', 'New message from your website'); // fixed: nothing typed goes in the headers
    data.set('_gotcha', trap);    // filled in only by bots; Formspree quietly drops those
    try {
        const response = await fetch(CONTACT_ENDPOINT, {
            method: 'POST',
            body: data,
            headers: { Accept: 'application/json' },
            credentials: 'omit',
            signal: AbortSignal.timeout(SEND_TIMEOUT),
        });
        // Only a clear yes counts (not something like a captcha). Formspree's own
        // words are never shown on the page
        const answer = await response.json().catch(error => {
            if (error.name === 'TimeoutError') throw error;
            return null;
        });
        if (response.ok && answer?.ok === true) return 'sent';
        console.error('Formspree refused the message:', response.status, answer);
        if (response.status === 429) return 'tooMany';
        if (Array.isArray(answer?.errors) && answer.errors.some(error => error?.field === 'email')) return 'badEmail';
        return 'failed';
    } catch (error) {
        console.error(error);
        return error.name === 'TimeoutError' ? 'unsure' : 'failed';
    }
}

// ---- The flight ----
// The airplane winds up, bursts out through the top of the button, rolls over to show its side,
// and flies off to the right: a gentle climb, a dip from a third of the way across, a loop, and
// away. It leaves a trail of dashes that fade behind it.
const planeCalm = window.matchMedia('(prefers-reduced-motion: reduce)'); // a fade instead of a flight

const WIND_UP = 170, BURST = 200, ROLL = 300; // ms, before it sets off
const PLANE_SCALE = 1.4;                      // how much bigger it is in the air than in the button
const DASH = 9, DASH_GAP = 9;                 // px
const DASH_LIFE = 1300;                       // ms each dash lasts

const SVG_NS = 'http://www.w3.org/2000/svg';

// Waits out of sight from the start (see .flying-plane in contact.css)
function buildPlane() {
    const plane = document.createElement('div');
    plane.className = 'flying-plane';
    plane.setAttribute('aria-hidden', 'true');
    plane.innerHTML = ['Top', 'Side'].map(view =>
        `<svg viewBox="0 0 48 48"><use href="./assets/Paper-Plane-${view}.svg#icon" /></svg>`).join('');
    document.body.append(plane);
    return plane;
}

// The route from (x, y) to just past the right edge of the screen, as a list of closely spaced
// points: { x, y, along: px travelled so far, angle: which way it's heading, time: 0 to 1 }
function planRoute(x, y, size) {
    const across = window.innerWidth - x; // the part that's seen: the dip and loop are placed within it
    const radius = Math.max(24, Math.min(across * 0.17, window.innerHeight * 0.13, 110)); // of the loop
    const rise = radius * 0.5;
    const crest = { x: x + across / 3, y: y - rise };                // the dip starts here
    const low = { x: x + across * 0.54, y: y + radius * 0.7 };       // the bottom of the dip, and of the loop
    const drift = radius * 0.4;                                      // the loop carries it along a little
    const out = { x: low.x + drift, y: low.y };
    const end = { x: x + across + size * 2, y: y - rise * 2.5 };

    const points = [];
    const curve = (a, b, c, d, steps) => {
        for (let i = points.length ? 1 : 0; i <= steps; i++) {
            const t = i / steps, u = 1 - t;
            const mix = axis => u * u * u * a[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t * t * t * d[axis];
            points.push({ x: mix('x'), y: mix('y') });
        }
    };
    // (each piece ends level and the next starts level, so there are no corners)
    const dip = (low.x - crest.x) / 2, exit = end.x - out.x;
    curve({ x, y }, { x: x + across * 0.11, y: y - rise * 0.6 }, { x: crest.x - across * 0.12, y: crest.y }, crest, 30);
    curve(crest, { x: crest.x + dip, y: crest.y }, { x: low.x - dip, y: low.y }, low, 30);
    for (let i = 1; i <= 60; i++) {
        const turn = (i / 60) * 2 * Math.PI;
        points.push({
            x: low.x + radius * Math.sin(turn) + drift * (i / 60),
            y: low.y - radius * (1 - Math.cos(turn)),
        });
    }
    curve(out, { x: out.x + exit * 0.45, y: out.y }, { x: out.x + exit * 0.7, y: end.y + rise }, end, 30);

    // Distance and heading. Headings carry on past ±180° so the loop turns all the way round
    points[0].along = 0;
    for (let i = 1; i < points.length; i++) {
        const from = points[i - 1], to = points[i];
        to.along = from.along + Math.hypot(to.x - from.x, to.y - from.y);
        const heading = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
        const before = from.angle ?? heading;
        to.angle = before + (((heading - before + 540) % 360 + 360) % 360 - 180);
        if (i === 1) from.angle = to.angle;
    }

    // Timing: it picks up speed as it sets off, gains more on the way down and slows on the way up
    const length = points[points.length - 1].along;
    const top = low.y - 2 * radius;
    let clock = 0;
    points[0].time = 0;
    for (let i = 1; i < points.length; i++) {
        const { y: height, along } = points[i];
        const fallen = Math.max(0, (height - top) / (2 * radius));
        const speed = (0.6 + 0.8 * Math.sqrt(fallen)) * Math.min(1, 0.35 + 0.65 * along / (length * 0.12));
        clock += (along - points[i - 1].along) / speed;
        points[i].time = clock;
    }
    for (const point of points) point.time /= clock;
    return points;
}

// The trail: short strokes along the route, each appearing as the plane's tail passes it
function layTrail(trail, route, flight, size) {
    const pointAt = (along, from = 0) => {
        let i = Math.max(1, from);
        while (i < route.length - 1 && route[i].along < along) i++;
        const a = route[i - 1], b = route[i];
        const share = (along - a.along) / (b.along - a.along);
        const mix = key => a[key] + (b[key] - a[key]) * share;
        return { x: mix('x'), y: mix('y'), time: mix('time'), i };
    };
    const length = route[route.length - 1].along;
    const fades = [];
    for (let start = 0, i = 0; start + DASH + size / 2 < length; start += DASH + DASH_GAP) {
        const a = pointAt(start, i), middle = pointAt(start + DASH / 2, a.i), b = pointAt(start + DASH, a.i);
        i = a.i;
        const dash = document.createElementNS(SVG_NS, 'path');
        dash.setAttribute('d', `M${a.x} ${a.y} L${middle.x} ${middle.y} L${b.x} ${b.y}`);
        trail.append(dash);
        fades.push(dash.animate([
            { opacity: 0 },
            { opacity: 0.9, offset: 0.05 },
            { opacity: 0.9, offset: 0.4 },
            { opacity: 0 },
        ], {
            delay: WIND_UP + BURST + ROLL + pointAt(start + DASH + size / 2, b.i).time * flight,
            duration: DASH_LIFE,
            fill: 'both',
        }).finished);
    }
    return Promise.all(fades);
}

// Little lines bursting from the spot where it breaks through the button's edge
function burst(trail, x, y) {
    for (const angle of [-160, -125, -90, -55, -20]) {
        const line = document.createElementNS(SVG_NS, 'path');
        const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180);
        line.setAttribute('d', `M${x + cos * 12} ${y + sin * 12} L${x + cos * 22} ${y + sin * 22}`);
        trail.append(line);
        line.animate([
            { translate: '0 0', opacity: 0 },
            { translate: '0 0', opacity: 1, offset: 0.05 },
            { translate: `${cos * 20}px ${sin * 20}px`, opacity: 0 },
        ], { delay: WIND_UP + BURST * 0.4, duration: 420, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'both' });
    }
}

// Resolves once the plane is off the screen and a fresh one is in the button
async function flyPlane(plane, button) {
    const icon = button.querySelector('.contact-plane');
    if (planeCalm.matches) {
        await icon.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], 900).finished;
        return;
    }

    const iconBox = icon.getBoundingClientRect(), buttonBox = button.getBoundingClientRect();
    const half = iconBox.width / 2, size = iconBox.width * PLANE_SCALE;
    const x = iconBox.left + half, y = iconBox.top + iconBox.height / 2;
    const clear = { x: x + size * 0.5, y: buttonBox.top - size * 0.7 }; // just out of the button
    const route = planRoute(clear.x, clear.y, size);
    const flight = Math.min(3200, 1400 + route[route.length - 1].along * 0.7); // ms

    const trail = document.createElementNS(SVG_NS, 'svg');
    trail.setAttribute('class', 'plane-trail');
    trail.setAttribute('aria-hidden', 'true');
    document.body.append(trail);
    burst(trail, x + size * 0.35, buttonBox.top);
    layTrail(trail, route, flight, size).then(() => trail.remove(), () => trail.remove());

    icon.classList.add('is-away');
    plane.classList.add('is-flying');

    // The button gives as the plane pushes off, and springs back
    button.animate([
        { scale: '1 1' },
        { scale: '1.01 0.9', offset: 0.35 },
        { scale: '0.985 1.1', offset: 0.55 },
        { scale: '1.005 0.96', offset: 0.78 },
        { scale: '1 1' },
    ], { duration: WIND_UP + BURST + 150, easing: 'ease-in-out' });

    // Where it is and which way it points
    const takeOff = WIND_UP + BURST + ROLL, total = takeOff + flight;
    const place = (px, py) => `${px - half}px ${py - half}px`;
    const path = plane.animate([
        { translate: place(x, y), rotate: '0deg', offset: 0, easing: 'ease-out' },
        { translate: place(x - 10, y + 5), rotate: '-14deg', offset: WIND_UP / total, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { translate: place(clear.x, clear.y), rotate: '-32deg', offset: (WIND_UP + BURST) / total, easing: 'ease-in-out' },
        ...route.map(point => ({
            translate: place(point.x, point.y),
            rotate: `${point.angle}deg`,
            offset: (takeOff + point.time * flight) / total,
        })),
    ], { duration: total, fill: 'both' });

    // The roll: the top view narrows to an edge, then the side view opens out from it
    const [topView, sideView] = plane.children;
    const at = ms => ms / takeOff;
    const edgeOn = at(WIND_UP + BURST + ROLL / 2);
    const big = PLANE_SCALE;
    const roll = [
        topView.animate([
            { scale: '1 1', offset: 0 },
            { scale: '0.85 1.1', offset: at(WIND_UP) },
            { scale: `${big * 1.1} ${big}`, offset: at(WIND_UP + BURST), easing: 'ease-in' },
            { scale: `${big} 0`, offset: edgeOn },
            { scale: `${big} 0`, offset: 1 },
        ], { duration: takeOff, fill: 'both' }),
        sideView.animate([
            { scale: `${big} 0`, offset: 0 },
            { scale: `${big} 0`, offset: edgeOn, easing: 'ease-out' },
            { scale: `${big} ${big}`, offset: 1 },
        ], { duration: takeOff, fill: 'both' }),
    ];

    await path.finished;
    plane.classList.remove('is-flying');
    [path, ...roll].forEach(animation => animation.cancel());

    // A fresh one slides into the button
    icon.classList.remove('is-away');
    await icon.animate([
        { translate: '-2.5rem 0', opacity: 0 },
        { translate: '0 0', opacity: 1 },
    ], { duration: 350, easing: 'cubic-bezier(0.2, 0.75, 0.3, 1)' }).finished;
}

document.addEventListener('DOMContentLoaded', async () => {
    const page = document.getElementById('contact');
    try {
        page.innerHTML = await contactContent; // our own file, never anything a visitor typed
    } catch (error) {
        console.error(error);
        page.textContent = 'The contact form couldn\'t load. Please refresh to try again.';
        return;
    }

    const form = page.querySelector('.contact');
    const { email, message } = form.elements;
    const send = form.querySelector('.contact-send');
    const hint = form.querySelector('.contact-hint');
    const result = form.querySelector('.contact-result');
    let restUntil = 0; // no more messages before this time

    // The first thing keeping the message from being sent, or null if it's good to go
    function findProblem() {
        const address = email.value.trim();
        if (!address) return { field: email, hint: CONTACT_HINTS.noEmail };
        if (!isEmail(address)) return { field: email, hint: CONTACT_HINTS.badEmail };
        if (!hasText(message.value)) return { field: message, hint: CONTACT_HINTS.noMessage };
        if (Date.now() < restUntil) return { field: null, hint: CONTACT_HINTS.resting };
        return null;
    }

    const plane = buildPlane();
    let flying = false; // one at a time (stays true until it's clear how sending went)

    function updateSend() {
        const problem = findProblem();
        const words = flying ? CONTACT_HINTS.flying : problem?.hint ?? CONTACT_HINTS.ready;
        send.setAttribute('aria-disabled', String(flying || Boolean(problem)));
        if (send.dataset.tooltip !== words) send.dataset.tooltip = hint.textContent = words;
    }
    form.addEventListener('input', () => {
        if (!flying) result.textContent = ''; // on to the next message: the last one's news is old
        updateSend();
    });
    updateSend();

    function rest() {
        restUntil = Date.now() + REST;
        setTimeout(updateSend, REST + 50);
    }

    form.addEventListener('submit', async event => {
        // Prevent the browser from submitting the form and reloading the page.
        event.preventDefault();
        if (flying) return;

        // Focus the field that isn't valid
        const problem = findProblem();
        if (problem) {
            problem.field?.focus();
            return;
        }

        // Lock the fields and prepare the message to be sent.
        const letter = {
            email: email.value.trim(),
            message: cleanText(message.value),
            trap: form.elements._gotcha.value,
        };
        flying = email.readOnly = message.readOnly = true;
        result.textContent = '';
        updateSend();

        // Wait for the email to be sent and the plane animation to complete.
        const [outcome] = await Promise.all([
            sendMessage(letter),
            flyPlane(plane, send).catch(() => {}), // (a hiccup in the animation can be ignored)
        ]);

        flying = email.readOnly = message.readOnly = false;
        if (outcome === 'sent') form.reset(); // clear the form if the message was sent successfully
        if (outcome === 'sent' || outcome === 'tooMany') rest();
        updateSend();
        result.textContent = CONTACT_RESULTS[outcome];
    });
});
