import { InteriorScene } from './InteriorScene';
import { SceneName } from './enums/SceneNames';
import { ArcadeMachine } from './components/ArcadeMachine';

// HOME (brown storefront in town) — the player's cozy Gray, Maine house, and
// home base with an EXIT back to town. Standing next to the CRT TV on the right
// wall triggers a hidden Easter egg to play DOOM Chemistry Escape.
export default class HomeScene extends InteriorScene {
    constructor() {
        super(SceneName.Home, 'home-interior.png', [], 'room_home', 'tf1');
    }

    create(): void {
        super.create();

        // Hidden TV Easter egg: stand in front of the CRT TV on the right wall
        // (or tap the TV) to be asked if you want to turn it on.
        new ArcadeMachine(this, {
            tileX: 12,
            tileY: 10,
            hidden: true,
            triggerTiles: [
                { x: 11, y: 9 },
                { x: 12, y: 10 },
                { x: 13, y: 11 },
            ],
            hitZone: { x: 13.5, y: 9.0, width: 3, height: 3 },
            promptSpeaker: 'Old CRT TV',
            promptText: 'Turn on the TV?',
            url: 'assets/arcade/doom-chemistry/index.html',
            title: 'DOOM CHEMISTRY ESCAPE',
        });
    }
}
