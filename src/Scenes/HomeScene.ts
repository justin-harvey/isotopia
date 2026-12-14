import { InteriorScene } from './InteriorScene';
import { SceneName } from './enums/SceneNames';
import { ArcadeMachine } from './components/ArcadeMachine';

// HOME (brown storefront in town) — the player's cozy Gray, Maine house, and
// home base with an EXIT back to town. Features a retro DOOM Chemistry Escape
// arcade cabinet on the right side of the living room.
export default class HomeScene extends InteriorScene {
    constructor() {
        super(SceneName.Home, 'home-interior.png', [], 'room_home', 'tf1');
    }

    create(): void {
        super.create();

        // Retro DOOM Chemistry Escape arcade cabinet beside the TV wall.
        // Step onto the glowing PLAY mat at (11, 11) or click/tap the cabinet to play.
        new ArcadeMachine(this, {
            tileX: 11,
            tileY: 10,
            padOffsetX: 0,
            padOffsetY: 1,
            url: 'assets/arcade/doom-chemistry/index.html',
            title: 'DOOM CHEMISTRY ESCAPE',
        });
    }
}
