// Interactive retro arcade cabinet placed inside an Isotopia building.
// Draws a crisp pixel-art DOOM Chemistry cabinet with a glowing CRT screen and
// a pulsing "PLAY" mat in front of it. Players can either walk onto the mat or
// click/tap the cabinet directly to launch the full DOOM Chemistry Escape game.

import 'phaser';
import GameScene from '../GameScene';
import GlobalInfo from '../../GlobalInfo';
import { openArcade, promptArcade, isArcadeOpen } from '../../ui/ArcadeOverlay';

const CABINET_TEX = 'doom_chem_arcade_cabinet';

function ensureCabinetTexture(scene: Phaser.Scene): void {
    if (scene.textures.exists(CABINET_TEX)) return;

    // 20x28 crisp pixel-art upright arcade cabinet
    const w = 20;
    const h = 28;
    const tex = scene.textures.createCanvas(CABINET_TEX, w, h);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;

    const px = (x: number, y: number, rw: number, rh: number, color: string): void => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, rw, rh);
    };

    // Soft drop shadow at base
    px(2, 26, 16, 2, 'rgba(0, 0, 0, 0.35)');

    // Cabinet outer silhouette (dark slate wood/metal)
    px(3, 1, 14, 25, '#1e293b');
    px(2, 2, 16, 24, '#243247');
    px(4, 2, 12, 23, '#334155');

    // Side trim stripes (neon emerald)
    px(2, 2, 1, 23, '#00ff88');
    px(17, 2, 1, 23, '#00ff88');

    // Top marquee box (glowing DOOM CHEM header)
    px(4, 2, 12, 4, '#091512');
    px(5, 3, 10, 2, '#00ff88');
    px(6, 3, 2, 2, '#d9ffe9');
    px(10, 3, 4, 1, '#a7ffcb');

    // CRT bezel + recessed screen
    px(4, 7, 12, 9, '#0f172a');
    px(5, 8, 10, 7, '#06261a');
    // Mini 3D raycast hallway lines on CRT
    px(5, 8, 10, 2, '#0b3d2a');
    px(7, 10, 6, 3, '#00cc77');
    px(9, 10, 2, 2, '#7dffbe');
    px(5, 13, 10, 2, '#134e3a');
    // Screen glint
    px(6, 9, 1, 1, '#eafff5');

    // Slanted control deck with joystick + arcade buttons
    px(3, 16, 14, 3, '#1e293b');
    px(4, 16, 12, 2, '#475569');
    // Red joystick
    px(6, 16, 1, 2, '#cbd5e1');
    px(5, 15, 3, 2, '#ef4444');
    // Action buttons
    px(11, 17, 2, 1, '#00ff88');
    px(14, 17, 2, 1, '#facc15');

    // Lower front panel + coin door
    px(4, 19, 12, 7, '#1b2433');
    px(7, 20, 6, 5, '#0f172a');
    px(8, 21, 1, 2, '#f97316'); // coin return glow
    px(11, 21, 1, 2, '#f97316');

    tex.refresh();
}

export interface ArcadeMachineOptions {
    tileX: number;
    tileY: number;
    padOffsetX?: number;
    padOffsetY?: number;
    /** When true, hides the cabinet/sign/mat so it acts as a secret Easter egg. */
    hidden?: boolean;
    /** Optional explicit list of walkable tiles that trigger the interaction. */
    triggerTiles?: { x: number; y: number }[];
    /** Optional invisible click/tap zone in tile coordinates (used when hidden). */
    hitZone?: { x: number; y: number; width: number; height: number };
    /** When set, asks a Yes/No confirmation prompt before opening the arcade. */
    promptSpeaker?: string;
    promptText?: string;
    url?: string;
    title?: string;
}

export class ArcadeMachine {
    constructor(scene: GameScene, opts: ArcadeMachineOptions) {
        const tw = scene.map.tileWidth;
        const th = scene.map.tileHeight;
        const padX = opts.tileX + (opts.padOffsetX ?? 0);
        const padY = opts.tileY + (opts.padOffsetY ?? 1);

        const destroyables: Phaser.GameObjects.GameObject[] = [];

        const launch = (): void => {
            if (GlobalInfo._gameProgress.inDialogue || isArcadeOpen()) return;
            if (opts.promptText) {
                promptArcade({
                    speaker: opts.promptSpeaker,
                    prompt: opts.promptText,
                    url: opts.url,
                    title: opts.title,
                });
            } else {
                openArcade(opts.url, opts.title);
            }
        };

        if (opts.hidden) {
            // Invisible click/tap target (e.g., over the painted CRT TV in Home)
            if (opts.hitZone) {
                const hz = opts.hitZone;
                const zone = scene.add.zone(
                    hz.x * tw,
                    hz.y * th,
                    hz.width * tw,
                    hz.height * th,
                ).setOrigin(0.5).setDepth(20).setInteractive({ useHandCursor: true });
                zone.on('pointerdown', launch);
                destroyables.push(zone);
            }
        } else {
            ensureCabinetTexture(scene);

            const cabX = opts.tileX * tw + tw / 2;
            const cabY = opts.tileY * th + th / 2;

            // Place pixel-art cabinet sprite anchored cleanly on its tile
            const sprite = scene.add.image(cabX, cabY + 2, CABINET_TEX)
                .setOrigin(0.5, 0.78)
                .setDisplaySize(tw * 1.35, th * 1.85)
                .setDepth(20)
                .setInteractive({ useHandCursor: true });

            // Subtle CRT screen glow aura pulsing around the cabinet
            const glow = scene.add.rectangle(cabX, cabY - 4, tw * 1.0, th * 0.7, 0x00ff88, 0.16)
                .setDepth(19);
            scene.tweens.add({
                targets: glow,
                alpha: { from: 0.08, to: 0.28 },
                duration: 950,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.easeInOut',
            });

            // Floating retro arcade sign above the cabinet
            const sign = scene.add.text(cabX, cabY - th * 1.15, 'DOOM CHEM', {
                fontFamily: 'Courier New',
                fontSize: '7px',
                color: '#00ff88',
                backgroundColor: '#071410',
                padding: { x: 2, y: 1 },
                fontStyle: 'bold',
            }).setOrigin(0.5).setDepth(21).setResolution(4);

            // Glowing PLAY floor mat on the adjacent walkable tile
            const matX = padX * tw + tw / 2;
            const matY = padY * th + th / 2;
            const mat = scene.add.rectangle(matX, matY, tw, th, 0x00ff88, 0.22)
                .setStrokeStyle(1, 0x00ff88, 0.9)
                .setDepth(5)
                .setInteractive({ useHandCursor: true });
            const matLabel = scene.add.text(matX, matY, 'PLAY', {
                fontFamily: 'Courier New',
                fontSize: '6px',
                color: '#d9ffe9',
                fontStyle: 'bold',
            }).setOrigin(0.5).setDepth(6).setResolution(4);

            scene.tweens.add({
                targets: [mat, matLabel],
                alpha: { from: 0.55, to: 1 },
                duration: 900,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.easeInOut',
            });

            sprite.on('pointerdown', launch);
            mat.on('pointerdown', launch);
            destroyables.push(sprite, glow, sign, mat, matLabel);
        }

        // Step-onto trigger (armed only after stepping off so closing the prompt
        // or arcade never immediately re-opens it)
        const tiles = opts.triggerTiles ?? [
            { x: opts.tileX, y: opts.tileY },
            { x: padX, y: padY },
        ];
        const triggerKeys = new Set(tiles.map(t => `${t.x},${t.y}`));
        const onPad = (): boolean => {
            try {
                const p = scene.gridEngine.getPosition(scene.playerName);
                return triggerKeys.has(`${p.x},${p.y}`);
            } catch {
                return false;
            }
        };
        let armed = !onPad();
        const reArm = (): void => { armed = !onPad(); };
        scene.events.on('wake', reArm);

        const sub = scene.gridEngine.movementStopped().subscribe(({ charId }) => {
            if (charId !== scene.playerName) return;
            if (!onPad()) { armed = true; return; }
            if (!armed) return;
            armed = false;
            launch();
        });

        scene.events.once('shutdown', () => {
            sub.unsubscribe();
            scene.events.off('wake', reArm);
            destroyables.forEach(obj => obj.destroy());
        });
    }
}
