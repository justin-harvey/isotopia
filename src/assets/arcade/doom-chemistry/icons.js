/*
 * Lab icon set: small inline SVG symbols used in place of emoji.
 * Every icon is drawn on a 24x24 grid with `currentColor`, so it takes the
 * colour and font-size of the text around it.
 *
 *   LabIcons.svg('flask')          -> '<svg ...>' string for innerHTML templates
 *   LabIcons.html('{{flask}} Hi')  -> HTML-escaped text with {{name}} tokens as icons
 *   LabIcons.set(el, '{{flask}} Hi') -> sets el's content to the above
 *   <i data-icon="flask"></i>      -> filled in automatically by LabIcons.hydrate()
 */
(function () {
    'use strict';

    const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

    const ICONS = {
        // Test tube (replaces the test-tube emoji)
        flask: `<path ${S} d="M9 3h6M10 3v13a2 2 0 0 0 4 0V3"/><path fill="currentColor" d="M10 11h4v5a2 2 0 0 1-4 0z"/>`,
        // Erlenmeyer flask (replaces the alembic emoji)
        beaker: `<path ${S} d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path fill="currentColor" d="M7.2 15h9.6l2 4.1a.8.8 0 0 1-.7 1.2H5.9a.8.8 0 0 1-.7-1.2z"/>`,
        microscope: `<path ${S} d="M6 21h12M8 21a6 6 0 0 1 4-10M14 21a5 5 0 0 0 4-7"/><path ${S} d="M10 4l4 2-3 6-4-2z"/><path ${S} d="M12 3l1-2"/>`,
        atom: `<circle fill="currentColor" cx="12" cy="12" r="1.8"/><ellipse ${S} cx="12" cy="12" rx="10" ry="4"/><ellipse ${S} cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse ${S} cx="12" cy="12" rx="10" ry="4" transform="rotate(-60 12 12)"/>`,
        dna: `<path ${S} d="M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10"/><path ${S} d="M8.5 5h7M9 9.5h6M9 14.5h6M8.5 19h7"/>`,
        bolt: `<path fill="currentColor" d="M13 2L4 14h6l-1 8 9-12h-6z"/>`,
        flame: `<path ${S} d="M12 22c4 0 7-2.7 7-6.8 0-3.4-2.2-5.5-3.6-7.6-.6 1.8-1.6 3-2.9 3.4C13 7.6 11.6 4.5 9 2c.3 3.3-1.4 5.5-2.9 7.6C4.9 11.4 5 13.6 5 15.2 5 19.3 8 22 12 22z"/><path fill="currentColor" d="M12 21c-1.8 0-3-1.2-3-2.8 0-1.8 1.6-2.7 3-5 1.4 2.3 3 3.2 3 5 0 1.6-1.2 2.8-3 2.8z"/>`,
        columns: `<path ${S} d="M3 9l9-6 9 6M4 9h16M3 21h18M4 18h16M6 9v9M10 9v9M14 9v9M18 9v9"/>`,
        battery: `<rect ${S} x="2" y="7" width="18" height="10" rx="2"/><path ${S} d="M22 11v2"/><rect fill="currentColor" x="5" y="10" width="9" height="4" rx=".5"/>`,
        timer: `<circle ${S} cx="12" cy="13" r="8"/><path ${S} d="M12 13V9M10 2h4M12 2v3M19 6l1.5-1.5"/>`,
        scale: `<path ${S} d="M12 3v18M7 21h10M4 7h16M12 4a1 1 0 1 0 0-.01"/><path ${S} d="M6 7l-3 7a3 3 0 0 0 6 0zM18 7l-3 7a3 3 0 0 0 6 0z"/>`,
        shield: `<path ${S} d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z"/><path ${S} d="M8.5 12l2.5 2.5 4.5-5"/>`,
        key: `<circle ${S} cx="7.5" cy="12" r="4.5"/><path ${S} d="M12 12h10M18 12v4M21 12v3"/>`,
        portal: `<path ${S} d="M21 12a9 9 0 1 1-4-7.5"/><path ${S} d="M17 12a5 5 0 1 1-2.5-4.3"/><circle fill="currentColor" cx="12" cy="12" r="1.6"/>`,
        biohazard: `<path ${S} d="M12 3 2 20h20z"/><path ${S} d="M12 9v5"/><circle fill="currentColor" cx="12" cy="17" r="1.2"/>`,
        heart: `<path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.3C.8 8.1 3 4 6.8 4c2.2 0 3.6 1.2 5.2 3 1.6-1.8 3-3 5.2-3C21 4 23.2 8.1 21.6 11.7 19.5 16.4 12 21 12 21z"/>`,
        lock: `<rect ${S} x="4" y="11" width="16" height="10" rx="2"/><path ${S} d="M8 11V7a4 4 0 0 1 8 0v4"/><circle fill="currentColor" cx="12" cy="16" r="1.5"/>`,
        unlock: `<rect ${S} x="4" y="11" width="16" height="10" rx="2"/><path ${S} d="M8 11V7a4 4 0 0 1 7.7-1.5"/><circle fill="currentColor" cx="12" cy="16" r="1.5"/>`,
        bulb: `<path ${S} d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>`,
        check: `<circle ${S} cx="12" cy="12" r="10"/><path ${S} d="M7 12.5l3.2 3.2L17 9"/>`,
        cross: `<circle ${S} cx="12" cy="12" r="10"/><path ${S} d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>`,
        help: `<circle ${S} cx="12" cy="12" r="10"/><path ${S} d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5"/><circle fill="currentColor" cx="12" cy="17.5" r="1.2"/>`,
        soundOn: `<path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z"/><path ${S} d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>`,
        soundOff: `<path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z"/><path ${S} d="M16 9l6 6M22 9l-6 6"/>`,
        star: `<path fill="currentColor" d="M12 2l3 6.3 6.9.9-5 4.8 1.2 6.9L12 17.6 5.9 20.9 7.1 14l-5-4.8 6.9-.9z"/>`,
        sparkle: `<path fill="currentColor" d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9zM5 15l.7 1.6 1.6.7-1.6.7L5 20.6l-.7-1.6-1.6-.7 1.6-.7z"/>`,
        rocket: `<path ${S} d="M12 2c3.5 2 5 6 5 10l-2 5H9l-2-5c0-4 1.5-8 5-10z"/><circle ${S} cx="12" cy="10" r="2"/><path ${S} d="M7 12l-3 3v3l3-1M17 12l3 3v3l-3-1M10 20l2 2 2-2"/>`,
        trophy: `<path ${S} d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H3v1a4 4 0 0 0 4 4M17 6h4v1a4 4 0 0 1-4 4M12 14v4M8 21h8M9 18h6"/>`,
        medal: `<path ${S} d="M8 2l4 7 4-7"/><circle ${S} cx="12" cy="15" r="6"/><path fill="currentColor" d="M12 11.5l1.1 2.2 2.4.3-1.8 1.6.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.6 2.4-.3z"/>`,
        retry: `<path ${S} d="M20 11a8 8 0 1 0-2.3 6.3"/><path ${S} d="M20 4v7h-7"/>`
    };

    function svg(name, extraClass) {
        const body = ICONS[name];
        if (!body) return '';
        const cls = extraClass ? `lab-icon ${extraClass}` : 'lab-icon';
        return `<svg class="${cls} lab-icon-${name}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
    }

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    const TOKEN = /\{\{([a-zA-Z]+)\}\}/g;

    // Escape plain text, then swap {{name}} tokens for icons.
    function html(text) {
        return escapeHtml(text).replace(TOKEN, (match, name) => (ICONS[name] ? svg(name) : match));
    }

    // Strip {{name}} tokens (for canvas text, titles, aria labels).
    function plain(text) {
        return String(text).replace(TOKEN, '').replace(/\s{2,}/g, ' ').trim();
    }

    function set(el, text) {
        if (el) el.innerHTML = html(text);
    }

    function hydrate(root) {
        (root || document).querySelectorAll('[data-icon]').forEach(el => {
            el.innerHTML = svg(el.getAttribute('data-icon'));
        });
    }

    // Shared styling so icons sit on the text baseline like a glyph.
    const style = document.createElement('style');
    style.textContent = `
        .lab-icon { display:inline-block; width:1.1em; height:1.1em; vertical-align:-0.2em; flex-shrink:0; overflow:visible; }
        i[data-icon] { font-style:normal; display:inline-flex; align-items:center; }
        .lab-icon-gold { color:#ffd700; }
        .lab-icon-silver { color:#c0c7d1; }
        .lab-icon-bronze { color:#cd7f32; }
        .lab-icon-big { width:1.6em; height:1.6em; vertical-align:-0.45em; }
    `;
    document.head.appendChild(style);

    window.LabIcons = { svg, html, plain, set, hydrate, names: Object.keys(ICONS) };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => hydrate());
    } else {
        hydrate();
    }
})();
