// Full-screen retro arcade cabinet overlay that hosts the vendored
// DOOM Chemistry Escape game (assets/arcade/doom-chemistry/index.html)
// inside an isolated iframe while pausing Isotopia movement & HUD.

import GlobalInfo from '../GlobalInfo';

let isOpen = false;
let isPromptOpen = false;
let activeOverlay: HTMLDivElement | null = null;

function setDialogue(active: boolean): void {
    GlobalInfo._gameProgress.inDialogue = active;
    GlobalInfo.emit('inDialogue', active);
}

export function isArcadeOpen(): boolean {
    return isOpen || isPromptOpen;
}

export function promptArcade(opts?: {
    speaker?: string;
    prompt?: string;
    url?: string;
    title?: string;
}): void {
    if (isOpen || isPromptOpen) return;
    isPromptOpen = true;
    setDialogue(true);

    const speaker = opts?.speaker ?? 'Old CRT TV';
    const prompt = opts?.prompt ?? 'Turn on the TV?';

    const overlay = document.createElement('div');
    overlay.className = 'npc-dialog-overlay';
    overlay.innerHTML = `
        <div class="npc-dialog">
            <div class="npc-speaker">${speaker}</div>
            <div class="npc-line">${prompt}</div>
            <div class="npc-dialog-actions">
                <button type="button" class="npc-next arcade-prompt-yes">Yes ▶</button>
                <button type="button" class="npc-next npc-next--secondary arcade-prompt-no">No</button>
            </div>
        </div>`;

    const yesBtn = overlay.querySelector('.arcade-prompt-yes') as HTMLButtonElement;
    const noBtn = overlay.querySelector('.arcade-prompt-no') as HTMLButtonElement;

    const cleanup = (): void => {
        window.removeEventListener('keydown', onKey);
        overlay.remove();
        isPromptOpen = false;
    };

    const dismiss = (): void => {
        cleanup();
        setDialogue(false);
    };

    const confirm = (): void => {
        cleanup();
        openArcade(opts?.url, opts?.title);
    };

    const onKey = (e: KeyboardEvent): void => {
        if (e.key === 'Escape') {
            e.preventDefault();
            dismiss();
        }
    };

    yesBtn.addEventListener('click', confirm);
    noBtn.addEventListener('click', dismiss);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) dismiss();
    });
    window.addEventListener('keydown', onKey);

    document.body.appendChild(overlay);
    yesBtn.focus();
}

export function closeArcade(): void {
    if (!isOpen) return;
    isOpen = false;

    if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch { /* ignore */ }
    }
    if (document.fullscreenElement && activeOverlay && activeOverlay.contains(document.fullscreenElement)) {
        try { void document.exitFullscreen(); } catch { /* ignore */ }
    }

    if (activeOverlay) {
        // Clear iframe src first so DOOM Chemistry's audio/rAF loop halts cleanly.
        const iframe = activeOverlay.querySelector('iframe');
        if (iframe) iframe.src = 'about:blank';
        activeOverlay.remove();
        activeOverlay = null;
    }

    setDialogue(false);
    window.focus();
}

export function openArcade(
    url = 'assets/arcade/doom-chemistry/index.html',
    title = 'DOOM CHEMISTRY ESCAPE',
): void {
    if (isOpen) return;
    isOpen = true;
    setDialogue(true);

    const overlay = document.createElement('div');
    overlay.className = 'arcade-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);

    overlay.innerHTML = `
        <div class="arcade-cabinet">
            <div class="arcade-marquee">
                <div class="arcade-marquee-title">
                    <span class="arcade-led" aria-hidden="true"></span>
                    <span>${title}</span>
                </div>
                <div class="arcade-marquee-actions">
                    <button type="button" class="arcade-btn arcade-btn--fs" title="Toggle Fullscreen">⛶ Fullscreen</button>
                    <button type="button" class="arcade-btn arcade-btn--exit">← Back to Isotopia</button>
                </div>
            </div>
            <div class="arcade-screen-wrap">
                <iframe
                    class="arcade-frame"
                    src="${url}"
                    title="${title}"
                    allow="fullscreen"
                    allowfullscreen
                ></iframe>
            </div>
        </div>
    `;

    const cabinet = overlay.querySelector('.arcade-cabinet') as HTMLDivElement;
    const iframe = overlay.querySelector('.arcade-frame') as HTMLIFrameElement;
    const exitBtn = overlay.querySelector('.arcade-btn--exit') as HTMLButtonElement;
    const fsBtn = overlay.querySelector('.arcade-btn--fs') as HTMLButtonElement;

    exitBtn.addEventListener('click', () => closeArcade());

    fsBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            cabinet.requestFullscreen?.().catch(() => { /* ignore */ });
        } else {
            document.exitFullscreen?.().catch(() => { /* ignore */ });
        }
    });

    // Focus the iframe once loaded so keyboard controls (WASD, 1-4, Space, E)
    // go straight into DOOM Chemistry Escape.
    iframe.addEventListener('load', () => {
        try { iframe.contentWindow?.focus(); } catch { /* ignore */ }
    });

    // Clicking the dark backdrop outside the cabinet closes it.
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeArcade();
    });

    activeOverlay = overlay;
    document.body.appendChild(overlay);
}
