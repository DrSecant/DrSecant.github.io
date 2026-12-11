/* The Projects page: loads its content (pages/projects.html) into <section id="projects">, and
   gives each project's pictures their arrows and dots.
   Styles: projects.css. */

// Asked for straight away, so it's normally there before anyone reaches the page
const projectsContent = fetch('pages/projects.html').then(response => {
    if (!response.ok) throw new Error(`pages/projects.html: ${response.status}`);
    return response.text();
});
projectsContent.catch(() => {}); // (a failure is dealt with below, once there's a page to show it on)

// The pictures sit side by side in a strip that scrolls sideways and stops on each one
// (projects.css), so swiping is the browser's own. This adds the other ways to move: arrows, dots
// and the keyboard. Going past either end wraps round to the other
function addCarouselControls(carousel) {
    const track = carousel.querySelector('.carousel-track');
    const count = track.children.length;
    if (count < 2) return; // one picture has nowhere to go

    const controls = document.createElement('div');
    controls.className = 'carousel-controls';

    function addArrow(icon, label, step) {
        const arrow = document.createElement('button');
        arrow.type = 'button';
        arrow.className = 'carousel-arrow';
        arrow.setAttribute('aria-label', label);
        arrow.dataset.tooltip = label;
        arrow.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="./assets/${icon}.svg#icon" /></svg>`;
        arrow.addEventListener('click', () => goTo(shown + step));
        controls.append(arrow);
    }

    addArrow('Arrow-Left', 'Previous picture', -1);
    const dots = [...track.children].map((_, i) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'carousel-dot';
        dot.setAttribute('aria-label', `Picture ${i + 1} of ${count}`);
        dot.addEventListener('click', () => goTo(i));
        controls.append(dot);
        return dot;
    });
    addArrow('Arrow-Right', 'Next picture', 1);

    // Tells screen readers which picture an arrow or dot has moved to
    const announcement = document.createElement('p');
    announcement.className = 'visually-hidden';
    announcement.setAttribute('aria-live', 'polite');

    track.after(controls, announcement);

    let shown = 0;        // the picture showing, or the one being scrolled to
    let onTheWay = false; // scrolling there because of an arrow, dot or key?
    let settling;

    function mark(i) {
        shown = i;
        dots.forEach((dot, n) => {
            if (n === i) dot.setAttribute('aria-current', 'true');
            else dot.removeAttribute('aria-current');
        });
        track.dataset.end = i === 0 ? 'first' : i === count - 1 ? 'last' : ''; // (for projects.css)
    }

    function goTo(i) {
        mark((i + count) % count);
        onTheWay = true;
        track.scrollTo({ left: shown * track.clientWidth, behavior: calmMotion.matches ? 'instant' : 'smooth' });
        announcement.textContent = `Picture ${shown + 1} of ${count}: ${track.children[shown].querySelector('figcaption').textContent}`;
        settleSoon();
    }

    // The dots follow a swipe as it happens, but don't flicker through the pictures passed on the
    // way to a chosen one
    const followScroll = () => mark(Math.round(track.scrollLeft / track.clientWidth));

    function settleSoon() {
        clearTimeout(settling);
        settling = setTimeout(() => {
            onTheWay = false;
            followScroll();
        }, 150);
    }

    track.addEventListener('scroll', () => {
        if (!onTheWay) followScroll();
        settleSoon();
    }, { passive: true });

    // Left and right change the picture while the keyboard is anywhere in the carousel
    // (pages.js would otherwise change the page; it skips keys that are already dealt with)
    carousel.addEventListener('keydown', event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        goTo(shown + (event.key === 'ArrowRight' ? 1 : -1));
    });

    mark(0);
}

document.addEventListener('DOMContentLoaded', async () => {
    const page = document.getElementById('projects');
    try {
        page.innerHTML = await projectsContent;
    } catch (error) {
        console.error(error);
        page.textContent = 'This page couldn\'t load. Please refresh to try again.';
        return;
    }
    page.querySelectorAll('.carousel').forEach(addCarouselControls);
});
