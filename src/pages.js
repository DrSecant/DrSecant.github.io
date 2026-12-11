/* Pages: the site is a set of screens (the <section class="page">s inside <main class="pages">)
   and only one shows at a time. The address picks which: #info, #history and so on, or no
   #… at all for home. Links to a page, typing an address, bookmarks and the browser's back and
   forward buttons all land here. Styles: the "pages" rules in style.css. */

const HOME = 'home';
const calmMotion = window.matchMedia('(prefers-reduced-motion: reduce)'); // fades instead of slides

document.addEventListener('DOMContentLoaded', () => {
    const pages = [...document.querySelectorAll('.pages > .page')];

    // The page the address points to; anything else (no #, or an unknown one) means home
    function pageFromAddress() {
        const id = decodeURIComponent(location.hash.slice(1));
        return pages.find(page => page.id === id && id !== HOME) ?? pages.find(page => page.id === HOME);
    }

    // ---- The bar: ← [ name ˄ ] → ----
    const prev = document.querySelector('.nav-prev');
    const next = document.querySelector('.nav-next');
    const menuButton = document.querySelector('.nav-current');
    const currentLabel = menuButton.querySelector('.nav-current-label');
    const list = document.getElementById('nav-list');
    // each page's name, as the list spells it
    const nameOf = page => list.querySelector(`a[href="#${page.id}"]`)?.textContent ?? page.id;

    // Point an arrow at a neighbouring page
    function aimArrow(arrow, page, label) {
        arrow.href = `#${page.id}`;
        arrow.setAttribute('aria-label', `${label} page: ${nameOf(page)}`);
        arrow.dataset.tooltip = arrow === prev ? `← ${nameOf(page)}` : `${nameOf(page)} →`;
    }

    // The arrows wrap round: ← from the first page goes to the last, → from the last to the first
    const neighbour = (page, step) => pages[(pages.indexOf(page) + step + pages.length) % pages.length];

    function updateBar(page) {
        aimArrow(prev, neighbour(page, -1), 'Previous');
        aimArrow(next, neighbour(page, 1), 'Next');
        currentLabel.textContent = nameOf(page);
        menuButton.setAttribute('aria-label', `${nameOf(page)}: show all pages`);
    }

    // ---- The list of pages ----
    // Pops up from the button with a little overshoot, the names rising in one after another;
    // closes with a quick shrink. Closes on choosing a page, Escape, or a click anywhere else
    const isOpen = () => menuButton.getAttribute('aria-expanded') === 'true';

    function openMenu({ focusFirst = false } = {}) {
        if (isOpen()) return;
        menuButton.setAttribute('aria-expanded', 'true');
        list.getAnimations().forEach(a => a.cancel());
        list.hidden = false;
        if (!calmMotion.matches) {
            list.animate([
                { scale: '0.6', opacity: 0 },
                { scale: '1.04', opacity: 1, offset: 0.65 },
                { scale: '1', opacity: 1 },
            ], { duration: 260, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' });
            [...list.children].reverse().forEach((item, i) => item.animate([
                { translate: '0 0.6em', opacity: 0 },
                { translate: '0 0', opacity: 1 },
            ], { duration: 220, delay: 40 + i * 30, easing: 'ease-out', fill: 'backwards' }));
        }
        // opened from the keyboard: start on the page you're on
        if (focusFirst) (list.querySelector('[aria-current="page"]') ?? list.querySelector('a')).focus();
    }

    function closeMenu({ returnFocus = false } = {}) {
        if (!isOpen()) return;
        menuButton.setAttribute('aria-expanded', 'false');
        if (returnFocus) menuButton.focus();
        if (calmMotion.matches) {
            list.hidden = true;
            return;
        }
        list.animate([{ scale: '1', opacity: 1 }, { scale: '0.85', opacity: 0 }], { duration: 120, easing: 'ease-in' })
            .finished.then(() => { if (!isOpen()) list.hidden = true; }, () => {});
    }

    // (event.detail is 0 for a keyboard "click")
    menuButton.addEventListener('click', event => isOpen()
        ? closeMenu()
        : openMenu({ focusFirst: event.detail === 0 }));

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && isOpen()) closeMenu({ returnFocus: true });
    });

    document.addEventListener('pointerdown', event => {
        if (isOpen() && !event.target.closest('.nav-menu')) closeMenu();
    });

    // tabbing out of the menu closes it
    document.querySelector('.nav-menu').addEventListener('focusout', event => {
        if (isOpen() && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget) closeMenu();
    });

    // ---- Page transitions ----
    // Going forward, the page you're on slides off to the left and the next one slides in from
    // the right (the other way going back). Neither page moves as one block: its pieces go one
    // after another, the first leading and the rest trailing behind. The outgoing pieces wind
    // back a touch before whooshing off; the incoming ones lean into their travel, overshoot
    // and settle. A jump of more than one page (from the list) is quicker and blurred.
    // The new page only sets off as the last of the old one clears the screen, so the two never
    // cross and their text can't overlap.
    const OUT = 340, IN = 580;     // each piece's own slide (ms)
    const OUT_SPREAD = 70;         // from the first outgoing piece setting off to the last, however many
    const IN_STAGGER = 60;         // between one incoming piece and the next
    const HANDOVER = 50;           // how long before the old page is quite gone the new one sets off
    const WHOOSH = 'cubic-bezier(0.55, 0, 0.75, 0.05)';      // speeding up as it leaves
    const ARRIVE = 'cubic-bezier(0.2, 0.75, 0.3, 1)';        // braking hard as it arrives

    // The things that slide: a page's top-level content, looking past single wrappers (so the
    // home screen's title, mug and descriptors go separately). Bare text: the whole page
    function piecesOf(page) {
        let box = page;
        while (box.children.length === 1) box = box.children[0];
        return box.children.length ? [...box.children] : [page];
    }

    let sliding = []; // animations of the slide in progress

    function slide(from, to, direction, jump) {
        from.classList.add('is-leaving'); // stays visible until its pieces are gone
        const { outgoing, incoming } = calmMotion.matches
            ? fade(from, to)
            : whoosh(from, to, direction, jump);

        const thisSlide = sliding = [...outgoing, ...incoming];
        Promise.all(outgoing.map(a => a.finished)).then(() => {
            // (unless a newer slide has taken over this page since)
            if (sliding === thisSlide) from.classList.remove('is-leaving');
            outgoing.forEach(a => a.cancel()); // hidden now, so its pieces can go back in place unseen
        }, () => {});
    }

    // For visitors who ask for less motion: nothing travels, one page just fades into the next
    function fade(from, to) {
        return {
            outgoing: [from.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' })],
            incoming: [to.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 100, easing: 'ease-out', fill: 'backwards' })],
        };
    }

    function whoosh(from, to, direction, jump) {
        const speed = jump ? 0.75 : 1;
        const away = `${-direction * 110}vw`, enter = `${direction * 110}vw`;
        // tops lead the way (but not on something very tall, like the timeline, or a long text on a
        // phone: its ends would lean so far over that they'd show too soon)
        const tooTall = Math.min(window.innerWidth, window.innerHeight);
        const leanOf = piece => (piece.offsetHeight > tooTall ? 0 : direction);
        // motion blur for a jump only (otherwise filter is left alone, so the mug keeps its shadow)
        const blur = px => (jump ? { filter: `blur(${px}px)` } : {});

        const leaving = piecesOf(from);
        const outStagger = OUT_SPREAD / Math.max(1, leaving.length - 1);
        const inDelay = OUT + (leaving.length > 1 ? OUT_SPREAD : 0) - HANDOVER;

        const outgoing = leaving.map((piece, i) => piece.animate([
            { translate: '0 0', ...blur(0), easing: 'ease-out' },
            { translate: `${direction * 14}px 0`, ...blur(0), offset: 0.22, easing: WHOOSH }, // wind-up
            { translate: `${away} 0`, ...blur(6) },
        ], { duration: OUT * speed, delay: i * outStagger * speed, fill: 'forwards' }));

        const incoming = piecesOf(to).map((piece, i) => piece.animate([
            { translate: `${enter} 0`, transform: `skewX(${leanOf(piece) * 10}deg)`, ...blur(6), easing: ARRIVE },
            { translate: `${-direction * 16}px 0`, transform: `skewX(${-leanOf(piece) * 3}deg)`, ...blur(0), offset: 0.7, easing: 'ease-in-out' }, // overshoot
            { translate: '0 0', transform: 'skewX(0deg)', ...blur(0) },
        ], { duration: IN * speed, delay: (inDelay + i * IN_STAGGER) * speed, fill: 'backwards' }));

        return { outgoing, incoming };
    }

    // A new move while one is still sliding: jump the old one to its end first
    function finishSlide() {
        // (only ones still going: finishing one that's been cleared away would bring it back)
        sliding.filter(a => a.playState === 'running' || a.playState === 'paused').forEach(a => a.finish());
        sliding = [];
        for (const page of pages) page.classList.remove('is-leaving');
    }

    // ---- Keeping everyone with us ----
    // A screen reader hears the new page's name (and the tab shows it); and if keyboard focus
    // was inside the page that's leaving, it moves to the new page rather than being lost.
    // Focus on the bar stays put, so ← or → can be pressed again and again
    const announcer = document.getElementById('page-announcer');
    const SITE_TITLE = document.title;
    // each page is a named region, so landing on one says which it is
    for (const page of pages) page.setAttribute('aria-label', nameOf(page));

    function announce(page) {
        document.title = page.id === HOME ? SITE_TITLE : `${nameOf(page)} · ${SITE_TITLE}`;
        announcer.textContent = `${nameOf(page)} page`;
    }

    // Its first heading if it has one, else the page itself
    function focusPage(page) {
        const target = page.querySelector('h1, h2, h3') ?? page;
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1'); // focusable from script only
        target.focus({ preventScroll: true });
    }

    let current = null;

    // direction: 1 slides forward (content leaves to the left), -1 back. Left out, it follows
    // the order of the pages. jump: more than one page away (quicker and blurred)
    function showPage(page, direction, jump) {
        if (page === current) return;
        const previous = current;
        const focusWasInside = previous?.contains(document.activeElement); // (before it goes inert)
        current = page;
        for (const other of pages) {
            const isCurrent = other === page;
            other.classList.toggle('is-current', isCurrent);
            other.inert = !isCurrent; // hidden pages can't be tabbed into or read out
        }
        if (previous) {
            finishSlide();
            const steps = pages.indexOf(page) - pages.indexOf(previous);
            slide(previous, page, direction ?? Math.sign(steps), jump ?? (Math.abs(steps) > 1 && direction === undefined));
        }
        // links to the page showing are marked, for screen readers (and styling later)
        for (const link of document.querySelectorAll('a[href^="#"]')) {
            if (link.getAttribute('href') === `#${page.id}`) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        }
        updateBar(page);
        if (previous) {
            announce(page);
            if (focusWasInside) focusPage(page);
        }
    }

    function goTo(page, direction) {
        if (page === current) return;
        // a new history entry, so the back button returns to the page before
        const address = page.id === HOME ? location.pathname + location.search : `#${page.id}`;
        history.pushState(null, '', address);
        showPage(page, direction);
    }

    // Links to a page switch to it instead of jumping down to it
    document.addEventListener('click', event => {
        const link = event.target.closest?.('a[href^="#"]');
        if (!link || event.defaultPrevented || event.button !== 0
            || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // let "open in new tab" through
        const page = pages.find(page => `#${page.id}` === link.getAttribute('href'));
        if (!page) return;
        event.preventDefault();
        if (list.contains(link)) closeMenu({ returnFocus: event.detail === 0 });
        // the arrows always slide their own way, even wrapping round from the last page to the first
        goTo(page, link === next ? 1 : link === prev ? -1 : undefined);
    });

    // Back / forward, or an address edited by hand. These go the short way round the loop of
    // pages, so undoing a wrap (Contact → Home, then back) slides straight back one page
    function followAddress() {
        const page = pageFromAddress();
        if (page === current) return;
        const n = pages.length;
        const steps = ((pages.indexOf(page) - pages.indexOf(current)) % n + n + Math.floor(n / 2)) % n - Math.floor(n / 2);
        showPage(page, Math.sign(steps), Math.abs(steps) > 1);
    }
    window.addEventListener('popstate', followAddress);
    window.addEventListener('hashchange', followAddress);

    // ---- Accessibility and Mobile Page Navigation ----
    // Both only once the bar is showing (after the mug's reveal), like the arrows they stand in for
    const navReady = () => !document.querySelector('.page-nav').classList.contains('is-hidden');
    const step = direction => goTo(neighbour(current, direction), direction);

    document.addEventListener('keydown', event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        if (!navReady() || isOpen() || event.defaultPrevented || event.repeat
            || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        // leave the keys alone while typing, or inside anything that uses them itself
        if (event.target.closest?.('input, textarea, select, [contenteditable], [role="slider"], [role="tablist"]')) return;
        event.preventDefault();
        step(event.key === 'ArrowRight' ? 1 : -1);
    });

    // Swipe: a quick, mostly sideways flick on a touch screen. Finger moving left → next page.
    // (.pages has touch-action: pan-y, so up/down still scrolls a long page natively, and pinch-zoom still works)
    const SWIPE_MIN = 50;      // px
    const SWIPE_MAX_MS = 700;
    let swipeStart = null;

    const pagesBox = document.querySelector('.pages');
    pagesBox.addEventListener('pointerdown', event => {
        // this behavior is overridden inside carousels (see: projects.js)
        swipeStart = event.pointerType === 'touch' && event.isPrimary && !event.target.closest('.carousel-track')
            ? { x: event.clientX, y: event.clientY, t: event.timeStamp }
            : null;
    });
    pagesBox.addEventListener('pointerup', event => {
        if (!swipeStart || !event.isPrimary) return;
        const dx = event.clientX - swipeStart.x, dy = event.clientY - swipeStart.y;
        const quick = event.timeStamp - swipeStart.t < SWIPE_MAX_MS;
        swipeStart = null;
        if (navReady() && quick && Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) {
            step(dx < 0 ? 1 : -1);
        }
    });
    pagesBox.addEventListener('pointercancel', () => { swipeStart = null; });

    // First load: arriving straight at another page skips the mug reveal
    const first = pageFromAddress();
    if (first.id !== HOME) revealInstantly();
    showPage(first);
});
