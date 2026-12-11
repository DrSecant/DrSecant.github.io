/* The History page: loads its content (pages/history.html) into <section id="history"> and
   spaces the timeline's entries out to match their dates. A hollow circle on the line stands in
   for the scrollbar, and the cards come in from the sides as you reach them.
   Styles: history.css. */

// Asked for straight away, so it's normally there before anyone reaches the page
const historyContent = fetch('pages/history.html').then(response => {
    if (!response.ok) throw new Error(`pages/history.html: ${response.status}`);
    return response.text();
});
historyContent.catch(() => {}); // (a failure is dealt with below, once there's a page to show it on)

const YEAR_CLEARANCE = 1.5; // months: a year this close to a dot isn't marked, as they'd overlap

function spaceTimeline(timeline) {
    const entries = [...timeline.children];
    // (months are counted from the year 0, so the gap between two dates is a subtraction)
    const starts = entries.map(entry => {
        const [year, month] = entry.dataset.start.split('-').map(Number);
        return year * 12 + month - 1;
    });
    const today = new Date();
    const now = today.getFullYear() * 12 + today.getMonth();

    entries.forEach((entry, i) => {
        const start = starts[i], isLast = i === entries.length - 1;
        const end = isLast ? Math.max(now, start) : starts[i + 1];
        entry.style.setProperty('--months', end - start);
        if (isLast) return; // (the line's last stretch is only a fading tail)

        for (let year = Math.ceil(start / 12); year * 12 < end; year++) {
            const january = year * 12;
            if (january - start < YEAR_CLEARANCE || end - january < YEAR_CLEARANCE) continue;
            const mark = document.createElement('span');
            mark.className = 'timeline-year';
            mark.setAttribute('aria-hidden', 'true'); // the entries' own dates say it better
            mark.style.setProperty('--along', (january - start) / (end - start));
            mark.textContent = year;
            entry.append(mark);
        }
    });
}

// ---- The circle ----
// At the top of the page it's around the first dot, at the bottom around the last, and in
// between it moves down the line in step with the scrolling, so it passes over every dot.
const RING_PULL = 17; // px: this close to a dot, it's drawn in and lingers there

function addRing(page, ring) {
    const entries = [...page.querySelectorAll('.timeline-entry')];
    let dots = [];       // how far down the timeline each dot is (px)
    let scrollable = 0;  // how far the page can scroll (px)

    function measure() {
        // (not offsetTop: it's rounded, which leaves the circle slightly off-centre)
        const top = ring.parentElement.getBoundingClientRect().top;
        dots = entries.map(entry => entry.getBoundingClientRect().top - top
            + parseFloat(getComputedStyle(entry, '::after').top));
        scrollable = page.scrollHeight - page.clientHeight;
        ring.hidden = scrollable < 1; // it all fits: nothing to scroll
        place();
    }

    function place() {
        const first = dots[0], last = dots[dots.length - 1];
        let progress = scrollable > 0 ? Math.min(1, Math.max(0, page.scrollTop / scrollable)) : 0;
        if (scrollable - page.scrollTop <= 1) progress = 1; // (zoomed in, the bottom can be a fraction of a pixel short)
        let y = first + progress * (last - first);

        const nearest = dots.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
        const off = (y - nearest) / RING_PULL; // -1 to 1 while in reach
        if (Math.abs(off) < 1) y = nearest + (y - nearest) * (1 - (1 - Math.abs(off)) ** 2);

        ring.style.setProperty('--ring-y', `${y}px`);
        ring.classList.toggle('is-on-dot', Math.abs(y - nearest) < 4);
    }

    page.addEventListener('scroll', place, { passive: true });
    const resized = new ResizeObserver(measure); // (also runs once straight away)
    resized.observe(page);
    resized.observe(page.querySelector('.timeline'));

    // Dragging. The page scrolls the other way underneath, so on screen the circle only travels
    // the difference between the line's length and the scrolling
    let drag = null;
    ring.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.preventDefault(); // no text selection
        ring.setPointerCapture(event.pointerId);
        ring.classList.add('is-dragging');
        drag = { y: event.clientY, scroll: page.scrollTop };
    });
    ring.addEventListener('pointermove', event => {
        if (!drag) return;
        const travel = Math.max(80, dots[dots.length - 1] - dots[0] - scrollable);
        page.scrollTop = drag.scroll + (event.clientY - drag.y) / travel * scrollable;
    });
    ring.addEventListener('lostpointercapture', () => {
        drag = null;
        ring.classList.remove('is-dragging');
    });
}

// How much of the bottom of the page is behind the nav bar (px)
const navSpace = page => parseFloat(getComputedStyle(page).paddingBottom);

// ---- The cards' entrances ----
// Each card waits off its own side of the screen until it's scrolled into view. Once in, it stays
// for the rest of the visit; coming back to the page starts them all over again.
// (The movement itself, or the fade for reduced motion, is in history.css)
const ARRIVE_AT = 72;      // px: how far a card's top is above the nav bar's space when it sets off
const ARRIVE_STAGGER = 110; // ms between cards that set off together
const PAGE_SLIDE = 660;    // ms: lets the old page leave and this one slide in first (see pages.js)

function addEntrances(page) {
    const entries = [...page.querySelectorAll('.timeline-entry')];
    let waiting = [];
    let ready = false;
    let timer;

    function bringIn() {
        if (!ready || !waiting.length) return;
        const view = page.getBoundingClientRect();
        const bottom = view.bottom - navSpace(page);
        let together = 0;
        waiting = waiting.filter(entry => {
            const card = entry.querySelector('.timeline-card').getBoundingClientRect();
            if (card.top > bottom - ARRIVE_AT) return true; // not yet
            entry.classList.remove('is-waiting');
            if (card.bottom > view.top) { // (one that's already been scrolled past is simply there)
                entry.style.setProperty('--wait', `${together++ * ARRIVE_STAGGER}ms`);
                entry.classList.add('is-arriving');
            }
            return false;
        });
    }

    function startVisit() {
        waiting = entries;
        for (const entry of entries) {
            entry.classList.remove('is-arriving');
            entry.classList.add('is-waiting');
        }
        timer = setTimeout(() => {
            ready = true;
            bringIn();
        }, PAGE_SLIDE);
    }

    // pages.js marks the page that's showing with is-current
    let here = false;
    function checkVisit() {
        if (page.classList.contains('is-current') === here) return;
        here = !here;
        ready = false;
        clearTimeout(timer);
        if (here) startVisit();
    }
    new MutationObserver(checkVisit).observe(page, { attributeFilter: ['class'] });
    checkVisit();

    page.addEventListener('scroll', bringIn, { passive: true });
    new ResizeObserver(bringIn).observe(page);
}

// The browser only scrolls the page from the keyboard when focus is inside it. Arriving from the
// bar, focus is still down there, so pass the scrolling keys on
function addScrollKeys(page) {
    page.tabIndex = 0; // can be tabbed to, so the keys work in every browser
    document.addEventListener('keydown', event => {
        if (!page.classList.contains('is-current') || page.contains(document.activeElement)
            || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey
            || document.querySelector('.nav-current[aria-expanded="true"]')) return;
        const screen = (page.clientHeight - navSpace(page)) * 0.85;
        const to = {
            ArrowDown: page.scrollTop + 80,
            ArrowUp: page.scrollTop - 80,
            PageDown: page.scrollTop + screen,
            PageUp: page.scrollTop - screen,
            Home: 0,
            End: page.scrollHeight,
        }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        // (held down, the steps come too fast to animate each one)
        const calm = event.repeat || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        page.scrollTo({ top: to, behavior: calm ? 'instant' : 'smooth' });
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    const page = document.getElementById('history');
    try {
        page.innerHTML = await historyContent;
    } catch (error) {
        console.error(error);
        page.textContent = 'The timeline couldn\'t load. Please refresh to try again.';
        return;
    }
    spaceTimeline(page.querySelector('.timeline'));
    addRing(page, page.querySelector('.timeline-ring'));
    addEntrances(page);
    addScrollKeys(page);
});
