/* The Info page: loads its content (pages/info.html) into <section id="info">, and dresses the
   photo up when it's clicked.
   Styles: info.css. */

// Asked for straight away, so it's normally there before anyone reaches the page
const infoContent = fetch('pages/info.html').then(response => {
    if (!response.ok) throw new Error(`pages/info.html: ${response.status}`);
    return response.text();
});
infoContent.catch(() => {}); // (a failure is dealt with below, once there's a page to show it on)

const DRESSED_TOOLTIP = 'Looking sharp!';

// Clicking the photo puts the outfit on, for good: only the first click counts. The drawing itself
// is all in info.css
function addOutfit(page) {
    const portrait = page.querySelector('.info-portrait');
    portrait.addEventListener('click', () => {
        portrait.setAttribute('aria-pressed', 'true');
        portrait.dataset.tooltip = DRESSED_TOOLTIP;
    }, { once: true });
}

document.addEventListener('DOMContentLoaded', async () => {
    const page = document.getElementById('info');
    try {
        page.innerHTML = await infoContent;
    } catch (error) {
        console.error(error);
        page.textContent = 'This page couldn\'t load. Please refresh to try again.';
        return;
    }
    addOutfit(page);
});
