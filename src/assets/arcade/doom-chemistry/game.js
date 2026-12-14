// ===== Secret wave arena settings (text, enemy types and difficulty all live here) =====
const ARENA_TEXT = {
    doorLabel: 'Loose Brick Wall',
    pushPrompt: 'Push the loose bricks',
    pushSub: 'This wall sounds hollow...',
    found: '{{sparkle}} SECRET FOUND! A hidden reactor lies behind the bricks (+250 pts)',
    welcome: '{{biohazard}} FREE RADICAL REACTOR: survive the waves! Grab Vitamin C antioxidants.',
    name: 'FREE RADICAL REACTOR',
    minimapLegend: '■ Reactor  ● Radicals  ● Gas',
    waveIncoming: n => `{{biohazard}} Wave ${n}! Neutralize every unstable molecule!`,
    waveCleared: (n, bonus) => `{{check}} Wave ${n} neutralized! +${bonus} pts, +10 HP`,
    antioxidant: calmed => `{{heart}} Vitamin C antioxidant! +15 HP, Neutralizer boosted${calmed ? `, ${calmed} radical${calmed > 1 ? 's' : ''} stabilized` : ''}!`,
    gasHit: '{{biohazard}} Toxic Cl₂ gas cloud! Step out of it!',
    defeat: (n, best) => `{{biohazard}} Reactor overload on Wave ${n}! Best: Wave ${best}. Ejected to the lab with health restored.`,
    kill: pts => `{{bolt}} Neutralized! +${pts}`,
    boostLabel: 'ANTIOXIDANT BOOST'
};
const ARENA_ENEMY_TYPES = [
    { texKey: 'acidSlime', name: 'HCl Acid Vapor', minWave: 1, speed: 58, hp: 1, dmg: 10, pts: 50 },
    { texKey: 'radicalOrb', name: 'Hydroxyl Radical (OH•)', minWave: 2, speed: 84, hp: 1, dmg: 8, pts: 60, radical: true },
    { texKey: 'superoxide', name: 'Superoxide Radical (O₂•⁻)', minWave: 4, speed: 50, hp: 3, dmg: 15, pts: 120, radical: true }
];
const ARENA_TUNING = {
    baseEnemies: 3, enemiesPerWave: 2, maxEnemies: 18, speedPerWave: 6,
    maxGas: 6, gasSpeed: 22, gasDamage: 4,
    antioxidantEvery: 14, antioxidantHeal: 15, boostSeconds: 8,
    healPerWave: 10, defeatHealthFloor: 60
};
// [halo color, core color, label] for the arena-only sprites
const ARENA_TEX = {
    tough: ['#ff5f5f', '#b91c1c', 'O₂⁻'],
    gas: ['#c6f432', '#65a30d', 'Cl₂'],
    pickup: ['#fb923c', '#f97316', 'C']
};

class DoomChemistryGame {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        if (!this.canvas) {
            console.error('Game canvas not found! Make sure gameCanvas element exists.');
            return;
        }

        this.ctx = this.canvas.getContext('2d');
        if (!this.ctx) {
            console.error('Unable to get 2D context from canvas!');
            return;
        }

        // Map grid system (in tile units; 1 tile = TILE_SIZE world pixels)
        this.TILE_SIZE = 64;
        this.MAP_WIDTH = 28;
        this.MAP_HEIGHT = 22;
        this.map = [];
        this.wallTypes = [];
        this.floorMap = []; // 0 = atrium, 1 = upper deck, 2 = ramp, 3 = sunken cryo bay
        this.CEILING_Z = 2.35; // High DOOM hangar ceilings (in tile units)

        // Game state
        this.gameStarted = false;
        this.gameWon = false;
        this.gameOver = false;
        this.isSubmittingAnswer = false;
        this.instructionsVisible = false;

        this.player = {
            x: 2.5 * this.TILE_SIZE,
            y: 10.5 * this.TILE_SIZE,
            angle: 0,
            elevation: 0, // Smooth floor elevation (supports multi-level decks & ramps)
            health: 100,
            maxHealth: 100,
            keys: 0,
            walkSpeed: 3.1 * this.TILE_SIZE,   // pixels/sec
            sprintSpeed: 4.6 * this.TILE_SIZE, // pixels/sec
            turnSpeed: 2.4,                    // rad/sec for keyboard turning
            bobPhase: 0,
            bobAmount: 0
        };

        this.score = 0;
        this.puzzlesSolved = 0;
        this.floorPuzzlesSolved = 0;
        this.currentFloor = 1;
        this.gameMode = 'hangar'; // 'hangar' (sprawling 6), 'full' (sprawling + Floor 2 = 12), 'classic' (compact 6)
        this.maxFloors = 1;
        this.totalPuzzles = 6;
        this.gameTime = 0;
        this.gameStartTime = 0;
        this.lastFrameTime = performance.now();

        // DOOM-inspired features (f_wipe, p_pspr, st_stuff, p_enemy, p_telept, m_cheat)
        this.godMode = false;
        this.cheatBuffer = '';
        this.enemies = [];
        this.teleporter = null;
        this.neutralizerFlash = 0;
        this.neutralizerCooldown = 0;
        this.hitCooldown = 0;
        this.faceMood = 'normal'; // normal | grin | hurt | ouch
        this.faceMoodTimer = 0;
        this.faceLookDir = 0; // -1 left, 0 center, 1 right
        this.faceLookTimer = 1.5;

        // DOOM screen-melt wipe state (inspired by f_wipe.c)
        this.wipeActive = false;
        this.wipeCanvas = document.createElement('canvas');
        this.wipeCtx = this.wipeCanvas.getContext('2d');
        this.wipeOffsets = [];
        this.wipeCols = 80;

        // Input handling
        this.keys = {};
        this.mouseLocked = false;
        this.hoveredTarget = null; // Nearest interactable station or locked door

        // Touch / iPad controls state
        this.isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        this.touchMoveForward = 0;
        this.touchMoveStrafe = 0;
        this.joyTouchId = null;
        this.lookTouchId = null;
        this.lastLookX = 0;

        // Game objects
        this.doors = [];
        this.puzzleStations = [];
        this.items = [];
        this.currentPuzzle = null;

        // 3D Raycasting / Pixel Buffer Rendering
        this.FOV = Math.PI / 2.7; // ~67 degrees
        this.HALF_FOV = this.FOV / 2;
        this.PLANE_LEN = Math.tan(this.HALF_FOV);
        this.MAX_DEPTH = 14; // in tile units
        this.TEXTURE_SIZE = 64;
        this.RENDER_WIDTH = 480;
        this.RENDER_HEIGHT = 270;

        this.renderCanvas = document.createElement('canvas');
        this.renderCtx = this.renderCanvas.getContext('2d');
        this.frameImageData = null;
        this.framePixels = null;
        this.zBuffer = [];

        // Texture system (canvases + pre-extracted RGBA pixel arrays)
        this.textures = {};
        this.textureData = {};

        // Visual feedback
        this.damageFlash = 0;
        this.healFlash = 0;

        // Audio
        this.soundEnabled = true;
        this.audioContext = null;

        // Delightful chemistry puns
        this.chemistryPuns = [
            "{{flask}} I've got my ion you!",
            "{{beaker}} Are you made of Copper and Tellurium? Because you're CuTe!",
            "{{microscope}} I'm reading a book about Helium. I can't put it down!",
            "{{dna}} Never trust atoms, they make up everything!",
            "{{bolt}} I have a joke about chemistry, but I don't think it will get a reaction!",
            "{{sparkle}} What do you call a tooth in a glass of water? A one molar solution!",
            "{{rocket}} H₂O is water, but what is H₂O₄? Drinking!",
            "{{star}} What's a chemist's favorite type of tree? A chemis-tree!"
        ];
        this.currentPunIndex = 0;
        this.lastPunTime = 0;

        // ===== Secret wave arena (Grand Hangar only): text and tuning in one place =====
        this.arenaText = ARENA_TEXT;
        this.arenaEnemyTypes = ARENA_ENEMY_TYPES;
        this.arenaTuning = ARENA_TUNING;
        this.arena = null;
        this.mapOffsetX = 0;

        // Floor 1: High School IB Chemistry — Atomic Structure (Protons, Neutrons, Electrons)
        this.chemistryPuzzles = [
            {
                id: 1,
                type: 'protons',
                title: '{{flask}} Atomic Number & Protons',
                question: 'An atom of Carbon has an atomic number (Z) of 6. How many protons are in its nucleus?',
                options: ['3 protons', '6 protons', '12 protons', '18 protons'],
                correct: 1,
                explanation: 'The atomic number (Z) equals the number of protons in the nucleus — every Carbon atom has 6 protons.',
                reward: 100,
                funFact: 'Changing the number of protons changes the element itself!'
            },
            {
                id: 2,
                type: 'neutrons',
                title: '{{atom}} Finding Neutrons',
                question: 'An atom of Sodium-23 (²³₁₁Na) has atomic number 11 and mass number 23. How many neutrons does it have?',
                options: ['11 neutrons', '12 neutrons', '23 neutrons', '34 neutrons'],
                correct: 1,
                explanation: 'Neutrons = Mass number (A) − Atomic number (Z) = 23 − 11 = 12 neutrons.',
                reward: 150,
                funFact: 'Protons and neutrons together are called nucleons and make up nearly all of an atom’s mass.'
            },
            {
                id: 3,
                type: 'electrons',
                title: '{{bolt}} Neutral Atoms & Electrons',
                question: 'A neutral Oxygen atom has 8 protons. How many electrons orbit its nucleus?',
                options: ['4 electrons', '6 electrons', '8 electrons', '16 electrons'],
                correct: 2,
                explanation: 'In a neutral atom, the number of negatively charged electrons equals the number of positively charged protons (8).',
                reward: 120,
                funFact: 'An electron has ~1/1836 the mass of a proton, yet controls all chemical bonding!'
            },
            {
                id: 4,
                type: 'ions',
                title: '{{battery}} Ions & Electron Count',
                question: 'A Magnesium ion (Mg²⁺) has atomic number 12 and a +2 charge. How many electrons does it have?',
                options: ['10 electrons', '12 electrons', '14 electrons', '24 electrons'],
                correct: 0,
                explanation: 'A +2 charge means the neutral Mg atom (12 electrons) lost 2 electrons: 12 − 2 = 10 electrons.',
                reward: 180,
                funFact: 'Positive ions (cations) form by losing electrons; negative ions (anions) form by gaining electrons.'
            },
            {
                id: 5,
                type: 'isotopes',
                title: '{{dna}} Isotopes Explained',
                question: 'Carbon-12 and Carbon-14 are isotopes of Carbon. What is DIFFERENT between them?',
                options: ['Number of protons', 'Number of neutrons', 'Atomic number (Z)', 'Element symbol'],
                correct: 1,
                explanation: 'Isotopes of the same element have the same number of protons (6), but different numbers of neutrons (6 vs. 8).',
                reward: 200,
                funFact: 'Carbon-14 is used in radiocarbon dating to determine the age of ancient fossils!'
            },
            {
                id: 6,
                type: 'subatomic',
                title: '{{microscope}} Subatomic Particles',
                question: 'Which subatomic particle has NO electric charge (0) and is located inside the nucleus?',
                options: ['Proton', 'Electron', 'Neutron', 'Positron'],
                correct: 2,
                explanation: 'Neutrons are electrically neutral (charge = 0) and sit in the nucleus alongside positively charged protons (+1).',
                reward: 160,
                funFact: 'James Chadwick discovered the neutron in 1932 and won the Nobel Prize in Physics!'
            }
        ];

        // Floor 2: Advanced Chemistry Puzzles
        this.advancedPuzzles = [
            {
                id: 7,
                type: 'orbital-configuration',
                title: '{{atom}} Electron Configuration',
                question: 'What is the ground-state electron configuration of Iron (Fe, atomic number 26)?',
                options: ['[Ar] 3d⁶ 4s²', '[Ar] 3d⁸', '[Ne] 3s² 3p⁶ 3d⁸', '[Kr] 3d⁶ 4s²'],
                correct: 0,
                explanation: 'Iron has 26 electrons: Argon (18) + 4s² (2) + 3d⁶ (6) = [Ar] 3d⁶ 4s².',
                reward: 220,
                funFact: 'Unpaired 3d electrons are what make iron strongly magnetic!'
            },
            {
                id: 8,
                type: 'thermodynamics',
                title: '{{flame}} Thermodynamics Challenge',
                question: 'For an endothermic reaction, which statement is correct?',
                options: [
                    'ΔH < 0, energy is released',
                    'ΔH > 0, energy is absorbed',
                    'ΔH = 0, no energy change',
                    'ΔH < 0, energy is absorbed'
                ],
                correct: 1,
                explanation: 'Endothermic reactions absorb heat from their surroundings, so ΔH > 0.',
                reward: 180,
                funFact: 'Instant cold packs use an endothermic reaction (ammonium nitrate dissolving in water)!'
            },
            {
                id: 9,
                type: 'organic-chemistry',
                title: '{{dna}} Organic Functional Groups',
                question: 'Which functional group defines carboxylic acids (like acetic acid in vinegar)?',
                options: ['-OH (hydroxyl)', '-COOH (carboxyl)', '-CHO (aldehyde)', '-CO- (ketone)'],
                correct: 1,
                explanation: 'Carboxylic acids always contain the -COOH (carboxyl) functional group.',
                reward: 160,
                funFact: 'Citric acid, formic acid, and acetic acid are all carboxylic acids!'
            },
            {
                id: 10,
                type: 'kinetics',
                title: '{{timer}} Reaction Kinetics',
                question: 'If doubling [A] makes the reaction rate 4× faster, what is the reaction order with respect to A?',
                options: ['0 (zero order)', '1 (first order)', '2 (second order)', '3 (third order)'],
                correct: 2,
                explanation: 'Since Rate = k[A]ⁿ and 2ⁿ = 4, n = 2 (second order).',
                reward: 240,
                funFact: 'Catalysts speed up reactions by lowering the activation energy barrier!'
            },
            {
                id: 11,
                type: 'equilibrium',
                title: '{{scale}} Le Chatelier’s Principle',
                question: 'For N₂(g) + 3H₂(g) ⇌ 2NH₃(g), if pressure increases, equilibrium shifts:',
                options: [
                    'Left (toward reactants)',
                    'Right (toward products)',
                    'No change at all',
                    'Reaction stops'
                ],
                correct: 1,
                explanation: 'Higher pressure favors fewer gas moles: 4 moles (left) → 2 moles (right).',
                reward: 200,
                funFact: 'The Haber-Bosch process uses high pressure to produce ammonia for world agriculture!'
            },
            {
                id: 12,
                type: 'electrochemistry',
                title: '{{battery}} Electrochemistry',
                question: 'In a galvanic (voltaic) cell, electrons flow through the external wire from:',
                options: [
                    'Cathode to anode',
                    'Anode to cathode',
                    'Salt bridge to anode',
                    'Electrolyte to cathode'
                ],
                correct: 1,
                explanation: 'Oxidation happens at the anode (releasing electrons), which flow to the cathode.',
                reward: 190,
                funFact: 'Mnemonic: "An Ox" (Anode = Oxidation) and "Red Cat" (Reduction = Cathode)!'
            }
        ];

        // Full Facility Floor 1: Atomic Discovery & Chemistry Pioneers (IB Nature of Science)
        this.discoveryPuzzles = [
            {
                id: 13,
                type: 'dalton',
                title: '{{atom}} John Dalton’s Atomic Theory',
                question: 'In 1803, John Dalton proposed the first modern atomic theory. What did Dalton state about elements and atoms?',
                options: [
                    'Atoms are made mostly of empty space',
                    'All matter is made of tiny atoms, and atoms of the same element are identical',
                    'Electrons orbit the nucleus in fixed energy levels',
                    'Atoms can be created or destroyed during chemical reactions'
                ],
                correct: 1,
                explanation: 'Dalton proposed that matter consists of tiny atoms, atoms of a given element are identical, and they combine in simple whole-number ratios.',
                reward: 120,
                funFact: 'John Dalton also studied color blindness — which is still called "Daltonism" in many languages!'
            },
            {
                id: 14,
                type: 'thomson',
                title: '{{bolt}} J.J. Thomson & the Electron',
                question: 'In 1897, J.J. Thomson used a cathode ray tube to discover which negatively charged subatomic particle?',
                options: ['The proton', 'The neutron', 'The electron', 'The alpha particle'],
                correct: 2,
                explanation: 'Thomson showed that cathode rays bent toward a positive plate, proving they were beams of negatively charged electrons.',
                reward: 140,
                funFact: 'Thomson proposed the "Plum Pudding" model — negative electrons scattered inside a positive sphere.'
            },
            {
                id: 15,
                type: 'rutherford',
                title: '{{portal}} Ernest Rutherford’s Gold Foil',
                question: 'In Ernest Rutherford’s 1909 gold foil experiment, a few alpha particles bounced straight back. What did this prove?',
                options: [
                    'Atoms are solid, uniform spheres',
                    'Electrons are packed inside the nucleus',
                    'Atoms have a tiny, dense, positively charged nucleus',
                    'Atoms contain no empty space at all'
                ],
                correct: 2,
                explanation: 'Most alpha particles passed straight through (mostly empty space), while a few bounced off a tiny, dense, positively charged nucleus.',
                reward: 160,
                funFact: 'Rutherford said it was as shocking as firing a cannonball at tissue paper and having it bounce back!'
            },
            {
                id: 16,
                type: 'bohr',
                title: '{{sparkle}} Niels Bohr’s Atomic Model',
                question: 'In 1913, Niels Bohr improved Rutherford’s model by proposing that electrons move around the nucleus in:',
                options: [
                    'Random straight lines',
                    'Specific, fixed energy levels (shells)',
                    'A solid cloud mixed with protons',
                    'Orbits that never absorb or release energy'
                ],
                correct: 1,
                explanation: 'Bohr proposed quantized energy levels (shells) — electrons absorb or emit specific packets of light when jumping between levels.',
                reward: 160,
                funFact: 'Bohr’s model explained why heated hydrogen gas emits distinct colored lines (its emission spectrum)!'
            },
            {
                id: 17,
                type: 'mendeleev',
                title: '{{columns}} Dmitri Mendeleev’s Periodic Table',
                question: 'When Dmitri Mendeleev organized the periodic table in 1869, why did he famously leave blank spaces in it?',
                options: [
                    'He ran out of room on his chart',
                    'To predict undiscovered elements and their properties',
                    'To separate metals from liquids',
                    'Because noble gases had zero mass'
                ],
                correct: 1,
                explanation: 'Mendeleev left gaps for undiscovered elements (like gallium and germanium) and accurately predicted their properties before they were found!',
                reward: 150,
                funFact: 'Element 101, Mendelevium (Md), is named in his honor!'
            },
            {
                id: 18,
                type: 'lavoisier',
                title: '{{scale}} Antoine Lavoisier & Mass',
                question: 'Antoine Lavoisier, the "Father of Modern Chemistry," established the Law of Conservation of Mass, stating that in a chemical reaction:',
                options: [
                    'Total mass always increases',
                    'Total mass always decreases',
                    'Matter is neither created nor destroyed',
                    'Atoms turn into completely new elements'
                ],
                correct: 2,
                explanation: 'In any closed chemical reaction, the total mass of the reactants equals the total mass of the products — which is why we balance equations.',
                reward: 150,
                funFact: 'Lavoisier also gave both Oxygen and Hydrogen their names!'
            }
        ];

        // Classic Compact Lab: IB Chemistry Foundations
        this.classicPuzzles = [
            {
                id: 19,
                type: 'moseley-periodic',
                title: '{{columns}} Modern Periodic Table',
                question: 'Henry Moseley proved in 1913 that the modern periodic table should be ordered by which property instead of atomic mass?',
                options: [
                    'Atomic number (number of protons)',
                    'Number of neutrons',
                    'Boiling point',
                    'Atomic radius'
                ],
                correct: 0,
                explanation: 'Moseley used X-ray spectra to show that ordering elements by atomic number (Z) fixes inconsistencies in Mendeleev’s original table.',
                reward: 130,
                funFact: 'Ordering by atomic number fixed pairs like Argon (Ar) and Potassium (K) that were swapped by atomic mass!'
            },
            {
                id: 20,
                type: 'equation-balancing',
                title: '{{scale}} Balancing Chemical Equations',
                question: 'Which equation correctly balances the reaction of hydrogen and oxygen to form water?',
                options: [
                    '2H₂ + O₂ → 2H₂O',
                    'H₂ + 2O₂ → H₂O',
                    'H₂ + O₂ → 2H₂O',
                    '3H₂ + O₂ → 3H₂O'
                ],
                correct: 0,
                explanation: '2H₂ + O₂ → 2H₂O has 4 hydrogen atoms and 2 oxygen atoms on both sides, conserving mass.',
                reward: 140,
                funFact: 'Rocket engines burn liquid H₂ and O₂ — their exhaust is pure water vapor!'
            },
            {
                id: 21,
                type: 'vsepr-shape',
                title: '{{microscope}} Molecular Geometry (VSEPR)',
                question: 'According to VSEPR theory, which molecule has a bent (V-shaped) molecular geometry?',
                options: [
                    'CO₂ (carbon dioxide)',
                    'H₂O (water)',
                    'CH₄ (methane)',
                    'NH₃ (ammonia)'
                ],
                correct: 1,
                explanation: 'Water (H₂O) has 2 bonding pairs and 2 lone pairs on oxygen, pushing the H–O–H bonds into a bent ~104.5° shape.',
                reward: 150,
                funFact: 'Water’s bent shape makes it polar — without it, ice wouldn’t float and life on Earth wouldn’t exist!'
            },
            {
                id: 22,
                type: 'avogadro-mole',
                title: '{{flask}} Avogadro’s Constant & the Mole',
                question: 'In IB Chemistry, Avogadro’s constant (6.02 × 10²³) represents the number of particles in one:',
                options: ['Gram', 'Mole', 'Liter', 'Atom'],
                correct: 1,
                explanation: 'One mole of any substance contains exactly 6.02 × 10²³ elementary entities (atoms, molecules, or ions).',
                reward: 140,
                funFact: 'Named after Italian scientist Amedeo Avogadro — chemists even celebrate Mole Day on October 23 (10/23)!'
            },
            {
                id: 23,
                type: 'ph-scale',
                title: '{{beaker}} Acids, Bases & pH',
                question: 'What is the pH of an acidic solution with [H⁺] = 1 × 10⁻⁴ mol dm⁻³?',
                options: ['pH 4', 'pH 10', 'pH 7', 'pH 14'],
                correct: 0,
                explanation: 'Using pH = −log₁₀[H⁺] = −log₁₀(1 × 10⁻⁴) = 4, which is acidic (below 7).',
                reward: 160,
                funFact: 'Each 1-unit drop on the pH scale means the solution is 10 times more acidic!'
            },
            {
                id: 24,
                type: 'boyles-law',
                title: '{{flame}} Boyle’s Gas Law',
                question: 'According to Robert Boyle’s Law (at constant temperature), if you double the pressure on a gas, its volume:',
                options: ['Doubles', 'Halves', 'Stays the same', 'Quadruples'],
                correct: 1,
                explanation: 'Pressure and volume are inversely proportional (P₁V₁ = P₂V₂), so doubling pressure cuts volume in half.',
                reward: 150,
                funFact: 'Scuba divers must never hold their breath while rising — lower water pressure makes air in the lungs expand!'
            }
        ];

        this.allPuzzles = [
            ...this.chemistryPuzzles,
            ...this.advancedPuzzles,
            ...this.discoveryPuzzles,
            ...this.classicPuzzles
        ];

        this.resizeCanvas();
        this.initializeTextures();
        this.init();
    }

    resizeCanvas() {
        const container = document.getElementById('gameContainer');
        const hud = document.getElementById('hud');
        const hudHeight = hud ? hud.offsetHeight || 88 : 88;
        const viewWidth = (container && container.clientWidth) || window.innerWidth;
        const totalHeight = (container && container.clientHeight) || (window.visualViewport ? Math.floor(window.visualViewport.height) : window.innerHeight);
        const viewHeight = Math.max(200, totalHeight - hudHeight);

        this.canvas.width = viewWidth;
        this.canvas.height = viewHeight;

        // Keep internal raycast resolution crisp & fast (~480px wide, matching viewport aspect)
        this.RENDER_WIDTH = Math.min(480, Math.max(240, Math.floor(viewWidth / 2.5)));
        this.RENDER_HEIGHT = Math.max(150, Math.round(this.RENDER_WIDTH * (viewHeight / viewWidth)));

        this.renderCanvas.width = this.RENDER_WIDTH;
        this.renderCanvas.height = this.RENDER_HEIGHT;
        this.frameImageData = this.renderCtx.createImageData(this.RENDER_WIDTH, this.RENDER_HEIGHT);
        this.framePixels = this.frameImageData.data;
        this.zBuffer = new Float32Array(this.RENDER_WIDTH);
        this.pixelZ = new Float32Array(this.RENDER_WIDTH * this.RENDER_HEIGHT);
    }

    // ==================== PROCEDURAL TEXTURES ====================

    initializeTextures() {
        const builders = {
            labWall: () => this.createLabWallTexture(),
            brick: () => this.createBrickTexture(),
            door: () => this.createMetalDoorTexture(true),
            labFloor: () => this.createLabFloorTexture(),
            catwalkFloor: () => this.createCatwalkFloorTexture(),
            rampFloor: () => this.createRampFloorTexture(),
            cryoFloor: () => this.createCryoFloorTexture(),
            stepRiser: () => this.createStepRiserTexture(),
            ceiling: () => this.createCeilingTexture(),
            computer: () => this.createComputerTexture(false),
            computerSolved: () => this.createComputerTexture(true),
            microscope: () => this.createMicroscopeTexture(false),
            microscopeSolved: () => this.createMicroscopeTexture(true),
            periodicTable: () => this.createPeriodicTableTexture(false),
            periodicTableSolved: () => this.createPeriodicTableTexture(true),
            healthPack: () => this.createHealthPackTexture(),
            keyCard: () => this.createKeyCardTexture(),
            acidSlime: () => this.createRogueMoleculeTexture('#39ff14', '#00b894', 'H⁺'),
            radicalOrb: () => this.createRogueMoleculeTexture('#ff4dff', '#a855f7', 'OH•'),
            teleporter: () => this.createTeleporterTexture(),
            superoxide: () => this.createRogueMoleculeTexture(ARENA_TEX.tough[0], ARENA_TEX.tough[1], ARENA_TEX.tough[2]),
            gasCloud: () => this.createGasCloudTexture(ARENA_TEX.gas[0], ARENA_TEX.gas[1], ARENA_TEX.gas[2]),
            antioxidant: () => this.createAntioxidantTexture(ARENA_TEX.pickup[0], ARENA_TEX.pickup[1], ARENA_TEX.pickup[2])
        };

        for (const [name, fn] of Object.entries(builders)) {
            const c = fn();
            this.textures[name] = c;
            const ctx = c.getContext('2d');
            this.textureData[name] = ctx.getImageData(0, 0, this.TEXTURE_SIZE, this.TEXTURE_SIZE).data;
        }
    }

    createLabWallTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Brushed steel lab wall
        const grad = ctx.createLinearGradient(0, 0, 0, s);
        grad.addColorStop(0, '#5a6b7c');
        grad.addColorStop(0.15, '#7c8fa1');
        grad.addColorStop(0.5, '#96aab8');
        grad.addColorStop(0.85, '#6e8192');
        grad.addColorStop(1, '#445361');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);

        // Hazard accent stripe near bottom
        ctx.fillStyle = '#2d3748';
        ctx.fillRect(0, s - 12, s, 6);
        ctx.fillStyle = '#00cc88';
        ctx.fillRect(0, s - 10, s, 2);

        // Panel seams
        ctx.strokeStyle = '#36434f';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, s - 2, s - 2);
        ctx.beginPath();
        ctx.moveTo(s / 2, 0);
        ctx.lineTo(s / 2, s);
        ctx.moveTo(0, s / 2);
        ctx.lineTo(s, s / 2);
        ctx.stroke();

        // Rivets
        const rivets = [[6, 6], [26, 6], [38, 6], [58, 6], [6, 38], [26, 38], [38, 38], [58, 38]];
        for (const [rx, ry] of rivets) {
            ctx.fillStyle = '#263038';
            ctx.fillRect(rx, ry, 3, 3);
            ctx.fillStyle = '#cbd5e0';
            ctx.fillRect(rx, ry, 1, 1);
        }

        return canvas;
    }

    createBrickTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Mortar background
        ctx.fillStyle = '#48484c';
        ctx.fillRect(0, 0, s, s);

        const brickH = 8;
        const brickW = 16;
        const shades = ['#8d442a', '#9c4c30', '#7e3b24', '#a35436'];

        for (let row = 0; row < s / brickH; row++) {
            const offset = (row % 2) * (brickW / 2);
            for (let col = -1; col <= s / brickW; col++) {
                const bx = col * brickW + offset;
                const by = row * brickH;
                ctx.fillStyle = shades[(row * 3 + col + 8) % shades.length];
                ctx.fillRect(bx + 1, by + 1, brickW - 2, brickH - 2);
                ctx.fillStyle = 'rgba(255,255,255,0.08)';
                ctx.fillRect(bx + 1, by + 1, brickW - 2, 2);
            }
        }

        return canvas;
    }

    createMetalDoorTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Heavy red-steel blast door
        const grad = ctx.createLinearGradient(0, 0, s, 0);
        grad.addColorStop(0, '#5a1010');
        grad.addColorStop(0.5, '#9e1c24');
        grad.addColorStop(1, '#5a1010');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);

        // Recessed frame
        ctx.strokeStyle = '#2b0808';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, s - 8, s - 8);

        // Center lock seam
        ctx.fillStyle = '#222';
        ctx.fillRect(s / 2 - 2, 4, 4, s - 8);

        // Caution hazard stripes top & bottom
        for (let x = 6; x < s - 6; x += 8) {
            ctx.fillStyle = (x / 8) % 2 === 0 ? '#ffd000' : '#1a1a1a';
            ctx.fillRect(x, 8, 4, 6);
            ctx.fillRect(x, s - 14, 4, 6);
        }

        // Red lock indicator light
        ctx.fillStyle = '#111';
        ctx.fillRect(s / 2 - 8, s / 2 - 8, 16, 16);
        ctx.fillStyle = '#ff3333';
        ctx.fillRect(s / 2 - 5, s / 2 - 5, 10, 10);
        ctx.fillStyle = '#ffaaaa';
        ctx.fillRect(s / 2 - 3, s / 2 - 3, 4, 4);

        return canvas;
    }

    createLabFloorTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Clean dark-slate lab tiles (high contrast, easy on eyes)
        ctx.fillStyle = '#2e3842';
        ctx.fillRect(0, 0, s, s);

        // Subtle checker tiles
        ctx.fillStyle = '#36424e';
        ctx.fillRect(0, 0, s / 2, s / 2);
        ctx.fillRect(s / 2, s / 2, s / 2, s / 2);

        // Grout lines
        ctx.strokeStyle = '#1d242b';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, s / 2, s / 2);
        ctx.strokeRect(s / 2, 0, s / 2, s / 2);
        ctx.strokeRect(0, s / 2, s / 2, s / 2);
        ctx.strokeRect(s / 2, s / 2, s / 2, s / 2);

        // Subtle tile sheen
        ctx.fillStyle = 'rgba(0, 255, 170, 0.05)';
        ctx.fillRect(4, 4, 8, 8);
        ctx.fillRect(36, 36, 8, 8);

        return canvas;
    }

    createCatwalkFloorTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Elevated industrial steel deck with hazard trim
        ctx.fillStyle = '#3b424c';
        ctx.fillRect(0, 0, s, s);

        ctx.fillStyle = '#262b33';
        for (let y = 4; y < s; y += 8) {
            for (let x = 4; x < s; x += 8) {
                ctx.fillRect(x, y, 4, 4);
            }
        }

        // Amber safety edge accents
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, s - 4, s - 4);
        return canvas;
    }

    createRampFloorTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Ribbed metal ramp treads
        ctx.fillStyle = '#475569';
        ctx.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 8) {
            ctx.fillStyle = '#64748b';
            ctx.fillRect(0, y, s, 3);
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(0, y + 3, s, 2);
        }
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, 4, s);
        ctx.fillRect(s - 4, 0, 4, s);
        return canvas;
    }

    createCryoFloorTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Sunken cool blue-teal cryo containment floor
        ctx.fillStyle = '#153243';
        ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = '#1c4257';
        ctx.fillRect(0, 0, s / 2, s / 2);
        ctx.fillRect(s / 2, s / 2, s / 2, s / 2);
        ctx.strokeStyle = '#0c202c';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, s / 2, s / 2);
        ctx.strokeRect(s / 2, s / 2, s / 2, s / 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.fillRect(6, 6, 10, 10);
        return canvas;
    }

    // Classic DOOM lowtexture step/riser wall for solid elevation changes
    createStepRiserTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Dark bolted steel riser face
        const grad = ctx.createLinearGradient(0, 0, 0, s);
        grad.addColorStop(0, '#64748b');
        grad.addColorStop(0.25, '#475569');
        grad.addColorStop(1, '#1e293b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);

        // Top hazard safety lip (yellow/black stripes)
        for (let x = 0; x < s; x += 12) {
            ctx.fillStyle = (x / 12) % 2 === 0 ? '#eab308' : '#111827';
            ctx.fillRect(x, 0, 6, 8);
        }

        // Steel ribs & rivets
        ctx.fillStyle = '#334155';
        ctx.fillRect(0, 10, s, 4);
        ctx.fillRect(0, s - 8, s, 6);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, s - 2, s - 2);
        return canvas;
    }

    createCeilingTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');

        // Industrial ceiling panels
        ctx.fillStyle = '#232830';
        ctx.fillRect(0, 0, s, s);

        ctx.strokeStyle = '#15191f';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, s - 2, s - 2);

        // Recessed fluorescent lab light fixture in center
        ctx.fillStyle = '#404a56';
        ctx.fillRect(18, 18, 28, 28);
        ctx.fillStyle = '#c8f5ea';
        ctx.fillRect(22, 22, 20, 20);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(25, 25, 14, 14);

        return canvas;
    }

    createComputerTexture(solved) {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);

        // Desk / Pedestal
        ctx.fillStyle = '#3a4652';
        ctx.fillRect(10, 42, 44, 22);
        ctx.fillStyle = '#273038';
        ctx.fillRect(12, 44, 40, 18);

        // Monitor casing
        ctx.fillStyle = '#4e5d6c';
        ctx.fillRect(8, 8, 48, 36);
        ctx.fillStyle = '#101820';
        ctx.fillRect(12, 12, 40, 26);

        // Screen glow
        ctx.fillStyle = solved ? '#145a32' : '#00b894';
        ctx.fillRect(14, 14, 36, 22);

        // Screen graphic lines
        ctx.fillStyle = solved ? '#2ecc71' : '#e0fff9';
        if (solved) {
            // Checkmark
            ctx.fillRect(24, 24, 4, 4);
            ctx.fillRect(28, 28, 4, 4);
            ctx.fillRect(32, 24, 4, 4);
            ctx.fillRect(36, 20, 4, 4);
        } else {
            ctx.fillRect(17, 17, 24, 3);
            ctx.fillRect(17, 23, 30, 2);
            ctx.fillRect(17, 28, 18, 2);
            ctx.fillRect(17, 32, 26, 2);
        }

        // Keyboard
        ctx.fillStyle = '#cbd5e0';
        ctx.fillRect(16, 46, 32, 6);
        ctx.fillStyle = '#2d3748';
        ctx.fillRect(18, 48, 28, 2);

        return canvas;
    }

    createMicroscopeTexture(solved) {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);

        // Lab bench pedestal
        ctx.fillStyle = '#3d4a57';
        ctx.fillRect(10, 48, 44, 16);
        ctx.fillStyle = '#2b3540';
        ctx.fillRect(14, 52, 36, 10);

        // Microscope base
        ctx.fillStyle = '#cbd5e0';
        ctx.fillRect(18, 42, 28, 6);

        // Arm
        ctx.fillStyle = '#a0aec0';
        ctx.fillRect(36, 16, 7, 28);
        ctx.fillRect(26, 14, 15, 6);

        // Eyepiece & tube
        ctx.fillStyle = '#1a202c';
        ctx.fillRect(24, 8, 8, 18);
        ctx.fillStyle = solved ? '#2ecc71' : '#d946ef';
        ctx.fillRect(26, 26, 4, 8);

        // Glowing sample stage
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(18, 35, 20, 3);
        ctx.fillStyle = solved ? '#2ecc71' : '#f0abfc';
        ctx.fillRect(24, 33, 8, 2);

        return canvas;
    }

    createPeriodicTableTexture(solved) {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);

        // Stand legs
        ctx.fillStyle = '#4a5568';
        ctx.fillRect(14, 46, 5, 18);
        ctx.fillRect(45, 46, 5, 18);

        // Display board frame
        ctx.fillStyle = solved ? '#1e6b3a' : '#d4a017';
        ctx.fillRect(4, 8, 56, 40);
        ctx.fillStyle = '#111820';
        ctx.fillRect(7, 11, 50, 34);

        // Colored element grid
        const colors = ['#ff6b6b', '#4ecdc4', '#ffe66d', '#a29bfe', '#55efc4', '#fab1a0'];
        for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 9; c++) {
                if (r === 0 && c > 0 && c < 8) continue;
                if (r === 1 && c > 1 && c < 6) continue;
                ctx.fillStyle = solved ? '#2ecc71' : colors[(r + c) % colors.length];
                ctx.fillRect(10 + c * 5, 15 + r * 5, 4, 4);
            }
        }

        return canvas;
    }

    createHealthPackTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);

        // White medical case
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(14, 24, 36, 30);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 3;
        ctx.strokeRect(14, 24, 36, 30);

        // Handle
        ctx.strokeStyle = '#94a3b8';
        ctx.strokeRect(24, 18, 16, 6);

        // Red cross
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(28, 30, 8, 18);
        ctx.fillRect(23, 35, 18, 8);

        return canvas;
    }

    createKeyCardTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);

        // Glowing gold keycard
        ctx.fillStyle = '#facc15';
        ctx.fillRect(14, 22, 36, 26);
        ctx.strokeStyle = '#854d0e';
        ctx.lineWidth = 3;
        ctx.strokeRect(14, 22, 36, 26);

        // Magnetic stripe & chip
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(16, 27, 32, 5);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(20, 36, 10, 8);
        ctx.fillStyle = '#00ff88';
        ctx.fillRect(36, 38, 8, 4);

        return canvas;
    }

    createRogueMoleculeTexture(glowColor, coreColor, label) {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);

        // Outer plasma halo
        ctx.fillStyle = glowColor;
        ctx.beginPath();
        ctx.arc(32, 32, 22, 0, Math.PI * 2);
        ctx.fill();

        // Inner unstable nucleus
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(32, 32, 16, 0, Math.PI * 2);
        ctx.fill();

        // Orbiting electron dots
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(10, 20, 5, 5);
        ctx.fillRect(49, 40, 5, 5);
        ctx.fillRect(44, 12, 4, 4);

        // Angry cartoon eyes + symbol
        ctx.fillStyle = '#111827';
        ctx.fillRect(23, 25, 5, 5);
        ctx.fillRect(36, 25, 5, 5);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, 32, 43);

        return canvas;
    }

    // Drifting gas cloud: overlapping puffs with a dithered edge (sprites only support on/off transparency)
    createGasCloudTexture(color, darkColor, label) {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);
        const puffs = [[22, 40, 14], [36, 34, 16], [46, 44, 12], [30, 50, 12], [18, 28, 9]];
        ctx.fillStyle = darkColor;
        puffs.forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.fill(); });
        ctx.fillStyle = color;
        puffs.forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); });
        // Dither the outer ring so the cloud reads as see-through
        const img = ctx.getImageData(0, 0, s, s);
        for (let y = 0; y < s; y++) {
            for (let x = 0; x < s; x++) {
                const i = (y * s + x) * 4;
                if (img.data[i + 3] > 0 && img.data[i] === parseInt(darkColor.slice(1, 3), 16) && (x + y) % 2 === 0) img.data[i + 3] = 0;
            }
        }
        ctx.putImageData(img, 0, 0);
        ctx.fillStyle = '#1a2e05';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, 34, 44);
        return canvas;
    }

    // Antioxidant pickup: a glowing capsule with a big letter
    createAntioxidantTexture(color, darkColor, label) {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);
        ctx.fillStyle = '#fff7d6';
        ctx.beginPath();
        ctx.arc(32, 32, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = darkColor;
        ctx.beginPath();
        ctx.arc(32, 32, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(32, 32, 18, 0, Math.PI * 2);
        ctx.fill();
        // Segment lines, like a citrus slice
        ctx.strokeStyle = '#fff7d6';
        ctx.lineWidth = 2;
        for (let a = 0; a < 6; a++) {
            ctx.beginPath();
            ctx.moveTo(32, 32);
            ctx.lineTo(32 + Math.cos(a * Math.PI / 3) * 18, 32 + Math.sin(a * Math.PI / 3) * 18);
            ctx.stroke();
        }
        ctx.fillStyle = '#7c2d12';
        ctx.font = 'bold 22px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, 32, 40);
        return canvas;
    }

    createTeleporterTexture() {
        const s = this.TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = s;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, s, s);

        // Swirling DOOM portal rings
        const colors = ['#7c3aed', '#a855f7', '#38bdf8', '#e0f2fe'];
        colors.forEach((col, i) => {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(32, 32, 28 - i * 6, 0, Math.PI * 2);
            ctx.fill();
        });

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('NEXT', 32, 35);

        return canvas;
    }

    // ==================== INITIALIZATION & LEVEL ====================

    init() {
        this.setupEventListeners();
        this.generateLevel(1);
        this.updateHUD();
        this.renderChemistFace();
        this.startFloatingMolecules();
        this.lastFrameTime = performance.now();
        this.gameLoop();
    }

    initAudio() {
        if (!this.audioContext) {
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (AudioCtx) {
                    this.audioContext = new AudioCtx();
                }
            } catch (e) {
                this.soundEnabled = false;
            }
        }
        if (this.audioContext && this.audioContext.state === 'suspended') {
            this.audioContext.resume().catch(() => {});
        }
    }

    playSound(frequency = 440, duration = 150, type = 'sine', volume = 0.08) {
        if (!this.soundEnabled) return;
        this.initAudio();
        if (!this.audioContext || this.audioContext.state !== 'running') return;

        try {
            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();
            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);

            oscillator.frequency.value = frequency;
            oscillator.type = type;

            const now = this.audioContext.currentTime;
            gainNode.gain.setValueAtTime(volume, now);
            gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration / 1000);

            oscillator.start(now);
            oscillator.stop(now + duration / 1000);
        } catch (e) {
            // Ignore audio scheduling errors
        }
    }

    getTileElevation(mx, my) {
        if (!this.floorMap || !this.floorMap[my]) return 0;
        const f = this.floorMap[my][mx] || 0;
        if (f === 1) return 0.78;  // Elevated Upper Mezzanine / Skybridge
        if (f === 2) return 0.52;  // Upper Step
        if (f === 4) return 0.26;  // Lower Step
        if (f === 5) return -0.16; // Cryo Step Down
        if (f === 3) return -0.32; // Sunken Cryo-Containment Bay
        return 0;                  // Main Atrium Floor
    }

    generateLevel(floor = 1) {
        if (this.gameMode === 'classic') {
            this.generateClassicLevel(floor);
        } else {
            this.generateHangarLevel(floor);
        }
    }

    // Sprawling 28x22 DOOM-style Grand Chemistry Hangar (high ceilings, open atrium, pillars, upper/lower floors)
    generateHangarLevel(floor = 1) {
        this.currentFloor = floor;
        this.floorPuzzlesSolved = 0;
        this.teleporter = null;
        this.mapOffsetX = 0;
        this.arena = null;
        this.MAP_WIDTH = 28;
        this.MAP_HEIGHT = 22;
        this.CEILING_Z = 2.35;
        this.MAX_DEPTH = 26;

        // Start in the West Entry Plaza looking East into the massive Central Reactor Atrium
        this.player.x = 2.5 * this.TILE_SIZE;
        this.player.y = 10.5 * this.TILE_SIZE;
        this.player.angle = 0;
        this.player.elevation = 0;

        // Build empty 28x22 shell with outer walls
        this.map = Array.from({ length: this.MAP_HEIGHT }, (_, y) =>
            Array.from({ length: this.MAP_WIDTH }, (_, x) =>
                (x === 0 || x === this.MAP_WIDTH - 1 || y === 0 || y === this.MAP_HEIGHT - 1) ? 1 : 0
            )
        );

        // Floor elevation types: 0 = atrium, 1 = upper deck (+0.78), 2 = ramp (+0.39), 3 = sunken cryo (-0.32)
        this.floorMap = Array.from({ length: this.MAP_HEIGHT }, () => Array(this.MAP_WIDTH).fill(0));

        // Wall textures (1 = steel lab wall, 2 = brick/reactor masonry)
        this.wallTypes = Array.from({ length: this.MAP_HEIGHT }, (_, y) =>
            Array.from({ length: this.MAP_WIDTH }, (_, x) =>
                ((x + y) % 5 === 0) ? 2 : (floor === 2 ? 2 : 1)
            )
        );

        const setWall = (x, y, type = 1) => {
            if (y >= 0 && y < this.MAP_HEIGHT && x >= 0 && x < this.MAP_WIDTH) {
                this.map[y][x] = 1;
                this.wallTypes[y][x] = type;
            }
        };

        // 1. Entry Plaza framing walls (leaving a huge 4-tile wide open archway at rows 9..12!)
        for (let y = 1; y <= 8; y++) setWall(5, y, 1);
        for (let y = 13; y <= 20; y++) setWall(5, y, 1);
        // North & South bounds of West Entry Hall
        for (let x = 1; x <= 5; x++) { setWall(x, 6, 2); setWall(x, 15, 2); }

        // 2. Massive Central Reactor Atrium (cols 6..18, rows 6..15) with 4 towering structural pillars
        setWall(9, 8, 2);
        setWall(15, 8, 2);
        setWall(9, 13, 2);
        setWall(15, 13, 2);

        // Elevated Central Mezzanine Deck (cols 11..13, rows 9..12) + 2-step DOOM staircases West & East
        for (let y = 9; y <= 12; y++) {
            for (let x = 11; x <= 13; x++) this.floorMap[y][x] = 1;
        }
        // West staircase (col 9 = +0.26, col 10 = +0.52 -> col 11 = +0.78)
        this.floorMap[10][9] = 4; this.floorMap[11][9] = 4;
        this.floorMap[10][10] = 2; this.floorMap[11][10] = 2;
        // East staircase (col 15 = +0.26, col 14 = +0.52 -> col 13 = +0.78)
        this.floorMap[10][15] = 4; this.floorMap[11][15] = 4;
        this.floorMap[10][14] = 2; this.floorMap[11][14] = 2;

        // 3. North Sunken Cryo-Containment Bay (cols 6..18, rows 1..5)
        for (let x = 6; x <= 18; x++) {
            if (x < 10 || x > 14) setWall(x, 5, 1); // Wide 5-tile open overlook into Cryo Bay!
        }
        for (let y = 1; y <= 4; y++) {
            for (let x = 6; x <= 18; x++) this.floorMap[y][x] = 3;
        }
        for (let x = 10; x <= 14; x++) this.floorMap[5][x] = 5; // Wide step down (-0.16 -> -0.32)

        // 4. South Upper Skybridge & Overlook (cols 6..18, rows 17..20)
        for (let x = 6; x <= 18; x++) {
            if (x !== 8 && x !== 9 && x !== 15 && x !== 16) setWall(x, 16, 1); // Two wide staircase entrances!
        }
        for (let y = 17; y <= 20; y++) {
            for (let x = 6; x <= 18; x++) this.floorMap[y][x] = 1;
        }
        // 2-step DOOM staircases climbing up to South Skybridge
        this.floorMap[15][8] = 4; this.floorMap[15][9] = 4;
        this.floorMap[16][8] = 2; this.floorMap[16][9] = 2;
        this.floorMap[15][15] = 4; this.floorMap[15][16] = 4;
        this.floorMap[16][15] = 2; this.floorMap[16][16] = 2;

        // 5. East Wing divider wall (col 19) with two grand Blast Doors
        for (let y = 1; y <= 20; y++) setWall(19, y, 1);
        // Divider between East Refinery (rows 1..13) and Southeast Quantum Vault (rows 15..20)
        for (let x = 20; x <= 26; x++) setWall(x, 14, 2);

        // Refinery pillars (large open east hall)
        setWall(23, 4, 2);
        setWall(23, 10, 2);
        // Elevated platform inside East Refinery + 2-step staircase
        for (let y = 6; y <= 8; y++) {
            for (let x = 23; x <= 25; x++) this.floorMap[y][x] = 1;
        }
        this.floorMap[7][21] = 4;
        this.floorMap[7][22] = 2;

        // Open doorways in col 19 for our Blast Doors
        this.map[10][19] = 2; // Main East Refinery Blast Door
        this.map[18][19] = 2; // Southeast Quantum Vault Blast Door
        this.floorMap[18][19] = 1; // Connects seamlessly from South Skybridge!
        for (let y = 15; y <= 20; y++) {
            for (let x = 20; x <= 26; x++) this.floorMap[y][x] = 1;
        }

        let baseId = 0;
        let names = ['Proton Counter Terminal', 'Neutron Mass Spectrometer (Mezzanine)', 'Electron Cloud Microscope', 'Ion Charge Console (Refinery)', 'Isotope Analyzer (Skybridge)', 'Nucleus Vault Chamber'];

        if (this.gameMode === 'full' && floor === 1) {
            baseId = 12; // Atomic Discovery & Chemistry Pioneers (IDs 13–18)
            names = [
                'Dalton Atomic Archive',
                'Thomson Cathode Ray Lab (Mezzanine)',
                'Rutherford Gold Foil Bay',
                'Bohr Energy Level Console (Refinery)',
                'Mendeleev Periodic Archive (Skybridge)',
                'Lavoisier Balance Vault'
            ];
        } else if (floor === 2) {
            baseId = 6; // IB Applied Chemistry (IDs 7–12)
            names = [
                'Orbital Spectrometer',
                'Calorimetry Bay (Mezzanine)',
                'Cryo Organic Synth Desk',
                'Refinery Kinetics Monitor',
                'Skybridge Equilibrium Reactor',
                'Quantum Voltaic Cell'
            ];
        }

        this.doors = [
            { mapX: 19, mapY: 10, locked: true, puzzleId: baseId + 1, stationNum: 1, openProgress: 0, label: 'East Refinery Blast Door' },
            { mapX: 19, mapY: 18, locked: true, puzzleId: baseId + 4, stationNum: 4, openProgress: 0, label: 'Quantum Vault Blast Door' }
        ];

        this.puzzleStations = [
            { mapX: 4, mapY: 10, puzzleId: baseId + 1, stationNum: 1, solved: false, type: 'computer', name: names[0] },
            { mapX: 12, mapY: 10, puzzleId: baseId + 2, stationNum: 2, solved: false, type: 'periodicTable', name: names[1] },
            { mapX: 12, mapY: 2, puzzleId: baseId + 3, stationNum: 3, solved: false, type: 'microscope', name: names[2] },
            { mapX: 24, mapY: 7, puzzleId: baseId + 4, stationNum: 4, solved: false, type: 'computer', name: names[3] },
            { mapX: 8, mapY: 19, puzzleId: baseId + 5, stationNum: 5, solved: false, type: 'periodicTable', name: names[4] },
            { mapX: 24, mapY: 18, puzzleId: baseId + 6, stationNum: 6, solved: false, type: 'microscope', name: names[5] }
        ];

        this.puzzleStations.forEach(station => {
            this.map[station.mapY][station.mapX] = 3;
        });

        this.items = [
            { mapX: 12, mapY: 14, type: 'health', value: 25 },
            { mapX: 21, mapY: 3, type: 'health', value: 25 },
            { mapX: 12, mapY: 19, type: 'key', value: 1 }
        ];

        this.enemies = [
            {
                x: 15.5 * this.TILE_SIZE,
                y: 3.0 * this.TILE_SIZE,
                homeX: 15.5 * this.TILE_SIZE,
                homeY: 3.0 * this.TILE_SIZE,
                speed: 62,
                alive: true,
                texKey: 'acidSlime',
                name: 'HCl Acid Vapor',
                reaction: 'HCl + NaOH → NaCl + H₂O (Neutralized!)'
            },
            {
                x: 21.5 * this.TILE_SIZE,
                y: 8.5 * this.TILE_SIZE,
                homeX: 21.5 * this.TILE_SIZE,
                homeY: 8.5 * this.TILE_SIZE,
                speed: 66,
                alive: true,
                texKey: 'radicalOrb',
                name: 'Hydroxyl Radical (OH•)',
                reaction: 'Free Radical stabilized with Antioxidant!'
            },
            {
                x: 14.5 * this.TILE_SIZE,
                y: 18.5 * this.TILE_SIZE,
                homeX: 14.5 * this.TILE_SIZE,
                homeY: 18.5 * this.TILE_SIZE,
                speed: 65,
                alive: true,
                texKey: 'acidSlime',
                name: 'Sulfuric Mist (H₂SO₄)',
                reaction: 'H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O (Neutralized!)'
            }
        ];

        this.buildSecretArena();
    }

    generateClassicLevel(floor = 1) {
        this.currentFloor = floor;
        this.mapOffsetX = 0;
        this.arena = null;
        this.floorPuzzlesSolved = 0;
        this.teleporter = null;
        this.MAP_WIDTH = 12;
        this.MAP_HEIGHT = 9;
        this.CEILING_Z = 1.3;
        this.MAX_DEPTH = 14;
        this.floorMap = Array.from({ length: this.MAP_HEIGHT }, () => Array(this.MAP_WIDTH).fill(0));

        // Reset player start position
        this.player.x = 1.5 * this.TILE_SIZE;
        this.player.y = 1.5 * this.TILE_SIZE;
        this.player.angle = 0.35;
        this.player.elevation = 0;

        // 2D grid map: 0 = floor, 1 = wall, 2 = door, 3 = puzzle station
        this.map = [
            [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 1],
            [1, 2, 1, 1, 1, 0, 1, 1, 1, 1, 2, 1],
            [1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
        ];

        // Wall textures: Floor 1 = steel lab + brick accents, Floor 2 = inverted brick/reactor wing
        this.wallTypes = floor === 1 ? [
            [1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 1],
            [1, 2, 2, 2, 1, 0, 2, 2, 2, 2, 2, 1],
            [1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
            [2, 2, 2, 1, 1, 1, 1, 1, 2, 2, 2, 2]
        ] : [
            [2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2],
            [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 2],
            [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 2],
            [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 2],
            [2, 1, 1, 1, 2, 0, 1, 1, 1, 1, 1, 2],
            [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 2],
            [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 2],
            [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 2],
            [1, 1, 1, 2, 2, 2, 2, 2, 1, 1, 1, 1]
        ];

        const baseId = floor === 1 ? 18 : 6; // Classic IB Foundations (IDs 19–24) on Floor 1

        // Doors linked to puzzle IDs
        this.doors = [
            { mapX: 4, mapY: 3, locked: true, puzzleId: baseId + 1, stationNum: 1, openProgress: 0, label: 'Sector B Door' },
            { mapX: 8, mapY: 3, locked: true, puzzleId: baseId + 2, stationNum: 2, openProgress: 0, label: 'Sector C Door' },
            { mapX: 4, mapY: 5, locked: true, puzzleId: baseId + 3, stationNum: 3, openProgress: 0, label: 'Sector D Door' },
            { mapX: 8, mapY: 5, locked: true, puzzleId: baseId + 4, stationNum: 4, openProgress: 0, label: 'Sector F Door' },
            { mapX: 1, mapY: 4, locked: true, puzzleId: baseId + 5, stationNum: 5, openProgress: 0, label: 'West Shortcut' },
            { mapX: 10, mapY: 4, locked: true, puzzleId: baseId + 6, stationNum: 6, openProgress: 0, label: 'East Shortcut' }
        ];

        const names = floor === 1
            ? ['Periodic Table Terminal', 'Equation Synthesizer', 'Molecular Microscope', 'Stoichiometry Console', 'pH Analyzer', 'Gas Law Chamber']
            : ['Orbital Spectrometer', 'Calorimetry Bay', 'Organic Synth Desk', 'Kinetics Monitor', 'Equilibrium Reactor', 'Voltaic Cell Bench'];

        this.puzzleStations = [
            { mapX: 2, mapY: 2, puzzleId: baseId + 1, stationNum: 1, solved: false, type: 'computer', name: names[0] },
            { mapX: 6, mapY: 2, puzzleId: baseId + 2, stationNum: 2, solved: false, type: 'periodicTable', name: names[1] },
            { mapX: 10, mapY: 2, puzzleId: baseId + 3, stationNum: 3, solved: false, type: 'microscope', name: names[2] },
            { mapX: 2, mapY: 6, puzzleId: baseId + 4, stationNum: 4, solved: false, type: 'computer', name: names[3] },
            { mapX: 6, mapY: 6, puzzleId: baseId + 5, stationNum: 5, solved: false, type: 'periodicTable', name: names[4] },
            { mapX: 10, mapY: 6, puzzleId: baseId + 6, stationNum: 6, solved: false, type: 'microscope', name: names[5] }
        ];

        this.puzzleStations.forEach(station => {
            this.map[station.mapY][station.mapX] = 3;
        });

        // Collectible items
        this.items = [
            { mapX: 3, mapY: 1, type: 'health', value: 25 },
            { mapX: 9, mapY: 7, type: 'health', value: 25 },
            { mapX: 5, mapY: 4, type: 'key', value: 1 }
        ];

        // School-safe DOOM enemies: Rogue Unstable Molecules patrolling lab rooms!
        this.enemies = [
            {
                x: 6.5 * this.TILE_SIZE,
                y: 3.2 * this.TILE_SIZE,
                homeX: 6.5 * this.TILE_SIZE,
                homeY: 3.2 * this.TILE_SIZE,
                speed: 55,
                alive: true,
                texKey: 'acidSlime',
                name: 'HCl Acid Vapor',
                reaction: 'HCl + NaOH → NaCl + H₂O (Neutralized!)'
            },
            {
                x: 6.8 * this.TILE_SIZE,
                y: 7.2 * this.TILE_SIZE,
                homeX: 6.8 * this.TILE_SIZE,
                homeY: 7.2 * this.TILE_SIZE,
                speed: 60,
                alive: true,
                texKey: 'radicalOrb',
                name: 'Hydroxyl Radical (OH•)',
                reaction: 'Free Radical stabilized with Antioxidant!'
            },
            {
                x: 9.5 * this.TILE_SIZE,
                y: 3.0 * this.TILE_SIZE,
                homeX: 9.5 * this.TILE_SIZE,
                homeY: 3.0 * this.TILE_SIZE,
                speed: 62,
                alive: true,
                texKey: 'acidSlime',
                name: 'Sulfuric Mist (H₂SO₄)',
                reaction: 'H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O (Neutralized!)'
            }
        ];
    }

    // ==================== INPUT & EVENTS ====================

    setupEventListeners() {
        document.addEventListener('keydown', (e) => {
            this.keys[e.code] = true;

            // Escape closes active puzzle first; otherwise toggles controls
            if (e.code === 'Escape') {
                if (this.currentPuzzle) {
                    this.closePuzzle();
                } else if (this.gameStarted && !this.gameWon && !this.gameOver) {
                    this.toggleInstructions();
                }
                return;
            }

            if (e.code === 'KeyH' && this.gameStarted && !this.currentPuzzle) {
                this.toggleInstructions();
                return;
            }

            if (e.code === 'KeyM' && !this.currentPuzzle) {
                this.toggleSound();
                return;
            }

            // Quiz keyboard shortcuts (1-4 and Enter)
            if (this.currentPuzzle && !this.isSubmittingAnswer) {
                const numberKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
                const keyIndex = numberKeys.indexOf(e.code);
                if (keyIndex !== -1 && keyIndex < this.currentPuzzle.options.length) {
                    e.preventDefault();
                    this.selectPuzzleOption(keyIndex);
                    this.submitPuzzleAnswer();
                    return;
                }
                if (e.code === 'Enter') {
                    e.preventDefault();
                    this.submitPuzzleAnswer();
                    return;
                }
                return;
            }

            // Interact with nearby station or door
            if (e.code === 'KeyE' && this.gameStarted && !this.gameWon && !this.gameOver && !this.currentPuzzle) {
                this.interact();
            }

            // Fire Base-Neutralizer (Space)
            if (e.code === 'Space' && this.gameStarted && !this.gameWon && !this.gameOver && !this.currentPuzzle) {
                e.preventDefault();
                this.fireNeutralizer();
            }

            // Classic DOOM cheat code listener (m_cheat.c inspired!)
            if (this.gameStarted && !this.currentPuzzle && e.key && e.key.length === 1) {
                this.cheatBuffer = (this.cheatBuffer + e.key.toLowerCase()).slice(-8);
                if (this.cheatBuffer.endsWith('iddqd')) {
                    this.godMode = !this.godMode;
                    this.player.health = this.player.maxHealth;
                    this.setFaceMood('grin', 2.0);
                    this.playSound(880, 180, 'triangle');
                    this.showTemporaryMessage(
                        this.godMode ? '{{shield}} IDDQD: Lab Safety Shield ACTIVATED!' : '{{shield}} Lab Safety Shield Deactivated',
                        '#ffd700'
                    );
                } else if (this.cheatBuffer.endsWith('idkfa')) {
                    this.player.keys += 3;
                    this.setFaceMood('grin', 2.0);
                    this.playSound(1047, 200, 'triangle');
                    this.showTemporaryMessage('{{key}} IDKFA: +3 Master Keycards Granted!', '#ffd700');
                }
            }
        });

        document.addEventListener('keyup', (e) => {
            this.keys[e.code] = false;
        });

        // Clear held keys on window blur so movement never gets stuck
        window.addEventListener('blur', () => {
            this.keys = {};
        });

        // Pointer lock for mouse look
        this.canvas.addEventListener('click', () => {
            if (this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver && !this.mouseLocked) {
                this.requestPointerLockSafe();
            }
        });

        document.addEventListener('pointerlockchange', () => {
            this.mouseLocked = document.pointerLockElement === this.canvas;
        });

        document.addEventListener('mousemove', (e) => {
            if (this.mouseLocked && this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver) {
                this.player.angle += e.movementX * 0.0025;
                this.player.angle = ((this.player.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            }
        });

        // Button click sound
        document.addEventListener('click', (e) => {
            if (e.target.closest('button')) {
                this.playSound(760, 70, 'square', 0.05);
            }
        });

        const startButton = document.getElementById('startButton');
        if (startButton) {
            startButton.addEventListener('click', () => this.startGame());
        }

        const submitButton = document.getElementById('submitAnswer');
        if (submitButton) {
            submitButton.addEventListener('click', () => this.submitPuzzleAnswer());
        }

        const closeButton = document.getElementById('closePuzzle');
        if (closeButton) {
            closeButton.addEventListener('click', () => this.closePuzzle());
        }

        const soundBtn = document.getElementById('soundToggle');
        if (soundBtn) {
            soundBtn.addEventListener('click', () => this.toggleSound());
        }

        const helpBtn = document.getElementById('helpToggle');
        if (helpBtn) {
            helpBtn.addEventListener('click', () => this.toggleInstructions());
        }

        // Mode selector buttons (Grand Hangar / Full 2-Floor Facility / Classic Lab)
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('selected'));
                btn.classList.add('selected');
                this.gameMode = btn.dataset.mode || 'hangar';
                this.maxFloors = this.gameMode === 'full' ? 2 : 1;
                this.totalPuzzles = this.maxFloors * 6;
                this.generateLevel(1);
                this.updateHUD();
            });
        });

        // Puzzle option click selection (supports clicking child spans too)
        document.addEventListener('click', (e) => {
            const optionEl = e.target.closest('.puzzle-option');
            if (optionEl && this.currentPuzzle && !this.isSubmittingAnswer) {
                const idx = parseInt(optionEl.dataset.index, 10);
                if (!Number.isNaN(idx)) {
                    this.selectPuzzleOption(idx);
                }
            }
        });

        window.addEventListener('resize', () => this.resizeCanvas());
        window.addEventListener('orientationchange', () => {
            setTimeout(() => this.resizeCanvas(), 150);
        });

        this.setupTouchControls();
    }

    setupTouchControls() {
        const touchControls = document.getElementById('touchControls');
        const joystickZone = document.getElementById('joystickZone');
        const joystickKnob = document.getElementById('joystickKnob');
        const interactBtn = document.getElementById('touchInteractBtn');

        const enableTouchUI = () => {
            this.isTouchDevice = true;
            if (touchControls && this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver) {
                touchControls.classList.add('active');
            }
        };

        window.addEventListener('touchstart', enableTouchUI, { passive: true, once: true });

        if (joystickZone && joystickKnob) {
            const maxRadius = 42;

            const updateJoystick = (touch) => {
                const rect = joystickZone.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                let dx = touch.clientX - cx;
                let dy = touch.clientY - cy;
                const dist = Math.hypot(dx, dy);

                if (dist > maxRadius) {
                    dx = (dx / dist) * maxRadius;
                    dy = (dy / dist) * maxRadius;
                }

                joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
                this.touchMoveStrafe = dx / maxRadius;
                this.touchMoveForward = -dy / maxRadius;
            };

            const resetJoystick = () => {
                this.joyTouchId = null;
                this.touchMoveStrafe = 0;
                this.touchMoveForward = 0;
                joystickKnob.style.transform = 'translate(0px, 0px)';
            };

            joystickZone.addEventListener('touchstart', (e) => {
                e.preventDefault();
                enableTouchUI();
                if (this.joyTouchId === null && e.changedTouches.length > 0) {
                    const t = e.changedTouches[0];
                    this.joyTouchId = t.identifier;
                    updateJoystick(t);
                }
            }, { passive: false });

            joystickZone.addEventListener('touchmove', (e) => {
                e.preventDefault();
                for (const t of e.changedTouches) {
                    if (t.identifier === this.joyTouchId) {
                        updateJoystick(t);
                        break;
                    }
                }
            }, { passive: false });

            joystickZone.addEventListener('touchend', (e) => {
                for (const t of e.changedTouches) {
                    if (t.identifier === this.joyTouchId) {
                        resetJoystick();
                        break;
                    }
                }
            });

            joystickZone.addEventListener('touchcancel', resetJoystick);
        }

        // Touch-and-drag on the 3D view to look around
        this.canvas.addEventListener('touchstart', (e) => {
            if (!this.gameStarted || this.currentPuzzle || this.gameWon || this.gameOver) return;
            e.preventDefault();
            enableTouchUI();
            if (this.lookTouchId === null && e.changedTouches.length > 0) {
                const t = e.changedTouches[0];
                this.lookTouchId = t.identifier;
                this.lastLookX = t.clientX;
            }
        }, { passive: false });

        this.canvas.addEventListener('touchmove', (e) => {
            if (!this.gameStarted || this.currentPuzzle || this.gameWon || this.gameOver) return;
            e.preventDefault();
            for (const t of e.changedTouches) {
                if (t.identifier === this.lookTouchId) {
                    const deltaX = t.clientX - this.lastLookX;
                    this.lastLookX = t.clientX;
                    this.player.angle += deltaX * 0.006;
                    this.player.angle = ((this.player.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
                    break;
                }
            }
        }, { passive: false });

        const endLook = (e) => {
            for (const t of e.changedTouches) {
                if (t.identifier === this.lookTouchId) {
                    this.lookTouchId = null;
                    break;
                }
            }
        };
        this.canvas.addEventListener('touchend', endLook);
        this.canvas.addEventListener('touchcancel', endLook);

        // Big USE / Interact button
        if (interactBtn) {
            interactBtn.addEventListener('touchstart', (e) => {
                e.preventDefault();
                if (this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver) {
                    this.interact();
                }
            }, { passive: false });

            interactBtn.addEventListener('click', () => {
                if (this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver) {
                    this.interact();
                }
            });
        }

        // iPad ZAP (Base-Neutralizer) button
        const zapBtn = document.getElementById('touchZapBtn');
        if (zapBtn) {
            zapBtn.addEventListener('touchstart', (e) => {
                e.preventDefault();
                if (this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver) {
                    this.fireNeutralizer();
                }
            }, { passive: false });

            zapBtn.addEventListener('click', () => {
                if (this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver) {
                    this.fireNeutralizer();
                }
            });
        }
    }

    syncTouchControlsVisibility() {
        const touchControls = document.getElementById('touchControls');
        if (!touchControls) return;
        const shouldShow = this.isTouchDevice && this.gameStarted && !this.currentPuzzle && !this.gameWon && !this.gameOver;
        touchControls.classList.toggle('active', shouldShow);
    }

    requestPointerLockSafe() {
        if (this.isTouchDevice) return;
        try {
            const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
            if (p && typeof p.catch === 'function') {
                p.catch(() => {});
            }
        } catch (e) {
            // Pointer lock not supported or blocked; keyboard turning still works
        }
    }

    toggleSound() {
        this.soundEnabled = !this.soundEnabled;
        const btn = document.getElementById('soundToggle');
        if (btn) {
            LabIcons.set(btn, this.soundEnabled ? '{{soundOn}} SFX: ON' : '{{soundOff}} SFX: OFF');
        }
    }

    toggleInstructions() {
        const instructions = document.getElementById('gameInstructions');
        if (!instructions) return;
        this.instructionsVisible = !this.instructionsVisible;
        instructions.style.display = this.instructionsVisible ? 'block' : 'none';
    }

    startGame() {
        this.initAudio();
        const startScreen = document.getElementById('startScreen');
        if (startScreen) startScreen.style.display = 'none';

        this.totalPuzzles = this.maxFloors * 6;
        this.gameStarted = true;
        this.gameStartTime = Date.now();
        this.lastFrameTime = performance.now();
        this.resizeCanvas();
        this.triggerScreenMelt('#0b1917');
        this.syncTouchControlsVisibility();
        this.requestPointerLockSafe();

        // Start fanfare
        this.playSound(523, 140, 'triangle');
        setTimeout(() => this.playSound(659, 140, 'triangle'), 100);
        setTimeout(() => this.playSound(784, 220, 'triangle'), 200);

        this.showTemporaryMessage('{{flask}} Solve the chemistry stations & zap rogue molecules (Space / ZAP)!', '#00ff88');
        setTimeout(() => this.showChemistryPun(), 2800);
    }

    // Classic DOOM column-melt screen wipe (inspired by f_wipe.c)
    triggerScreenMelt(fillColor = null) {
        this.wipeCanvas.width = this.canvas.width;
        this.wipeCanvas.height = this.canvas.height;
        if (fillColor) {
            this.wipeCtx.fillStyle = fillColor;
            this.wipeCtx.fillRect(0, 0, this.wipeCanvas.width, this.wipeCanvas.height);
            this.wipeCtx.fillStyle = '#ff3b3b';
            this.wipeCtx.font = 'bold 42px Courier New, monospace';
            this.wipeCtx.textAlign = 'center';
            this.wipeCtx.fillText(`FLOOR ${this.currentFloor}`, this.wipeCanvas.width / 2, this.wipeCanvas.height / 2);
            this.wipeCtx.textAlign = 'left';
        } else {
            this.wipeCtx.drawImage(this.canvas, 0, 0);
        }

        // Staggered column start delays just like DOOM's wipe_initMelt
        this.wipeOffsets = new Float32Array(this.wipeCols);
        this.wipeOffsets[0] = -(Math.random() * 14);
        for (let i = 1; i < this.wipeCols; i++) {
            const r = Math.floor(Math.random() * 3) - 1;
            this.wipeOffsets[i] = Math.max(-15, Math.min(0, this.wipeOffsets[i - 1] + r * 3));
        }
        this.wipeActive = true;
    }

    setFaceMood(mood, duration = 1.4) {
        this.faceMood = mood;
        this.faceMoodTimer = duration;
    }

    fireNeutralizer() {
        if (this.neutralizerCooldown > 0) return;
        const boosted = this.arena && this.arena.boost > 0;
        this.neutralizerCooldown = boosted ? 0.14 : 0.35;
        this.neutralizerFlash = 1.0;

        // Crisp sci-fi neutralizer spray sound
        this.playSound(920, 90, 'sawtooth', 0.06);
        setTimeout(() => this.playSound(520, 110, 'triangle', 0.05), 50);

        // Check if aiming at any living rogue molecule within range
        const maxRange = (boosted ? 7 : 4.8) * this.TILE_SIZE;
        const aimCone = boosted ? 0.45 : 0.28;
        let hitEnemy = null;
        let bestDist = maxRange;

        for (const enemy of this.enemies) {
            if (!enemy.alive) continue;
            const dx = enemy.x - this.player.x;
            const dy = enemy.y - this.player.y;
            const dist = Math.hypot(dx, dy);
            if (dist > bestDist) continue;

            let angleDiff = Math.atan2(dy, dx) - this.player.angle;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

            if (Math.abs(angleDiff) < aimCone && this.hasLineOfSight(this.player.x, this.player.y, enemy.x, enemy.y)) {
                bestDist = dist;
                hitEnemy = enemy;
            }
        }

        if (hitEnemy && hitEnemy.arena) {
            this.zapArenaEnemy(hitEnemy);
        } else if (hitEnemy) {
            hitEnemy.alive = false;
            this.score += 75;
            this.healFlash = 0.35;
            this.setFaceMood('grin', 1.6);
            this.playSound(660, 120, 'sine');
            setTimeout(() => this.playSound(990, 180, 'triangle'), 80);
            this.showTemporaryMessage(`{{bolt}} ${hitEnemy.reaction} (+75 pts)`, '#38bdf8');
        }
    }

    // ==================== GAME LOOP & UPDATE ====================

    gameLoop() {
        const now = performance.now();
        const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
        this.lastFrameTime = now;

        this.update(dt);
        this.render();
        requestAnimationFrame(() => this.gameLoop());
    }

    update(dt) {
        if (!this.gameStarted || this.gameWon || this.gameOver) return;

        this.gameTime = Math.floor((Date.now() - this.gameStartTime) / 1000);

        // Animate unlocking doors
        for (const door of this.doors) {
            if (!door.locked && door.openProgress < 1) {
                door.openProgress = Math.min(1, door.openProgress + dt * 1.8);
            }
        }

        // Decay screen flashes & cooldowns
        if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
        if (this.healFlash > 0) this.healFlash = Math.max(0, this.healFlash - dt * 2.2);
        if (this.neutralizerFlash > 0) this.neutralizerFlash = Math.max(0, this.neutralizerFlash - dt * 4.5);
        if (this.neutralizerCooldown > 0) this.neutralizerCooldown = Math.max(0, this.neutralizerCooldown - dt);
        if (this.hitCooldown > 0) this.hitCooldown = Math.max(0, this.hitCooldown - dt);

        // Update DOOM Chemist Face animation
        if (this.faceMoodTimer > 0) {
            this.faceMoodTimer -= dt;
            if (this.faceMoodTimer <= 0) this.faceMood = 'normal';
        }
        this.faceLookTimer -= dt;
        if (this.faceLookTimer <= 0) {
            this.faceLookDir = Math.floor(Math.random() * 3) - 1;
            this.faceLookTimer = 1.2 + Math.random() * 1.8;
        }

        // Advance DOOM screen-melt wipe
        if (this.wipeActive) {
            let allDone = true;
            for (let i = 0; i < this.wipeCols; i++) {
                if (this.wipeOffsets[i] < 0) {
                    this.wipeOffsets[i] += dt * 45;
                    allDone = false;
                } else if (this.wipeOffsets[i] < this.canvas.height) {
                    const speed = Math.min(950, 260 + this.wipeOffsets[i] * 2.4);
                    this.wipeOffsets[i] += dt * speed;
                    if (this.wipeOffsets[i] < this.canvas.height) allDone = false;
                }
            }
            if (allDone) this.wipeActive = false;
        }

        // Only move & interact when no puzzle modal is open
        if (!this.currentPuzzle) {
            this.handleMovement(dt);
            this.updateEnemies(dt);
            this.updateArena(dt);
            this.checkItemCollisions();
            this.checkTeleporter();
            this.updateHoveredTarget();
        }

        this.updateHUD();
        this.renderChemistFace();

        // Check floor completion / win condition
        if (this.floorPuzzlesSolved >= 6) {
            if (this.currentFloor < this.maxFloors) {
                if (!this.teleporter) {
                    this.teleporter = this.gameMode === 'classic'
                        ? { mapX: 5, mapY: 4 }
                        : { mapX: 12 + this.mapOffsetX, mapY: 11 };
                    this.playSound(440, 180, 'triangle');
                    setTimeout(() => this.playSound(880, 280, 'triangle'), 140);
                    this.showTemporaryMessage('{{portal}} Floor 1 Complete! Step into the Purple Teleporter on the Central Deck for Floor 2!', '#c084fc');
                }
            } else if (!this.gameWon) {
                this.gameWon = true;
                this.showWinScreen();
            }
        }
    }

    updateEnemies(dt) {
        const t = performance.now() * 0.002;
        for (let i = 0; i < this.enemies.length; i++) {
            const enemy = this.enemies[i];
            if (!enemy.alive) continue;

            const dx = this.player.x - enemy.x;
            const dy = this.player.y - enemy.y;
            const dist = Math.hypot(dx, dy);

            let vx = 0;
            let vy = 0;
            if (enemy.arena) {
                // Arena molecules always hunt the player, weaving a little so they don't stack up
                const weave = Math.sin(t * 1.7 + i * 1.3) * 0.35;
                if (dist > 18) {
                    vx = ((dx / dist) - (dy / dist) * weave) * enemy.speed;
                    vy = ((dy / dist) + (dx / dist) * weave) * enemy.speed;
                }
            } else
            // Gently drift toward player if visible & within 3.2 tiles, otherwise patrol near home
            if (dist < 3.2 * this.TILE_SIZE && dist > 18 && this.hasLineOfSight(enemy.x, enemy.y, this.player.x, this.player.y)) {
                vx = (dx / dist) * enemy.speed;
                vy = (dy / dist) * enemy.speed;
            } else {
                const targetX = enemy.homeX + Math.cos(t + i * 2.1) * 28;
                const targetY = enemy.homeY + Math.sin(t * 0.9 + i * 1.7) * 28;
                vx = (targetX - enemy.x) * 1.4;
                vy = (targetY - enemy.y) * 1.4;
            }

            const nextX = enemy.x + vx * dt;
            const nextY = enemy.y + vy * dt;
            const leavesArena = enemy.arena && nextX > this.arena.edgeX - 20;
            if (!leavesArena && !this.checkGridCollision(nextX, enemy.y, 12)) enemy.x = nextX;
            if (!this.checkGridCollision(enemy.x, nextY, 12)) enemy.y = nextY;

            // Contact hazard with cooldown
            if (dist < 28 && this.hitCooldown <= 0) {
                this.hitCooldown = enemy.arena ? 1.0 : 1.6;
                if (!this.godMode) {
                    const dmg = enemy.dmg || 10;
                    this.player.health = Math.max(0, this.player.health - dmg);
                    this.damageFlash = 0.75;
                    this.setFaceMood('ouch', 1.2);
                    this.playSound(160, 180, 'sawtooth', 0.08);
                    this.showTemporaryMessage(`{{biohazard}} ${enemy.name} splash! (-${dmg} HP) — Use Space / ZAP to neutralize!`, '#ff6b6b');
                    this.handleHealthDepleted();
                }
            }
        }
    }

    handleHealthDepleted() {
        if (this.player.health > 0 || this.gameOver) return;
        if (this.isInArena()) {
            this.arenaDefeat();
            return;
        }
        this.gameOver = true;
        this.showGameOverScreen();
    }

    checkTeleporter() {
        if (!this.teleporter) return;
        const tx = this.teleporter.mapX * this.TILE_SIZE + this.TILE_SIZE / 2;
        const ty = this.teleporter.mapY * this.TILE_SIZE + this.TILE_SIZE / 2;
        if (Math.hypot(this.player.x - tx, this.player.y - ty) < 34) {
            // Classic DOOM teleporter transition into Floor 2!
            this.playSound(330, 140, 'sine');
            setTimeout(() => this.playSound(660, 160, 'triangle'), 90);
            setTimeout(() => this.playSound(1320, 260, 'sine'), 180);
            this.generateLevel(this.currentFloor + 1);
            this.triggerScreenMelt('#1c1033');
            this.setFaceMood('grin', 2.0);
            this.showTemporaryMessage('{{portal}} Teleported to Floor 2: Advanced Chemistry Lab!', '#c084fc');
        }
    }

    handleMovement(dt) {
        // Keyboard turning (ArrowLeft/ArrowRight or Q)
        if (this.keys['ArrowLeft'] || this.keys['KeyQ']) {
            this.player.angle -= this.player.turnSpeed * dt;
        }
        if (this.keys['ArrowRight']) {
            this.player.angle += this.player.turnSpeed * dt;
        }
        this.player.angle = ((this.player.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

        let forward = this.touchMoveForward;
        let strafe = this.touchMoveStrafe;

        if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
        if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
        if (this.keys['KeyD']) strafe += 1;
        if (this.keys['KeyA']) strafe -= 1;

        const mag = Math.hypot(forward, strafe);
        if (mag > 0.08) {
            if (mag > 1) {
                forward /= mag;
                strafe /= mag;
            }

            const speed = (this.keys['ShiftLeft'] || this.keys['ShiftRight'])
                ? this.player.sprintSpeed
                : this.player.walkSpeed;

            const cos = Math.cos(this.player.angle);
            const sin = Math.sin(this.player.angle);

            const dx = (cos * forward - sin * strafe) * speed * dt;
            const dy = (sin * forward + cos * strafe) * speed * dt;

            const radius = 14;
            const oldX = this.player.x;
            const oldY = this.player.y;
            const curElev = this.getTileElevation(
                Math.floor(oldX / this.TILE_SIZE),
                Math.floor(oldY / this.TILE_SIZE)
            );
            if (!this.checkGridCollision(oldX + dx, oldY, radius, curElev, oldX, oldY)) {
                this.player.x = oldX + dx;
            }
            if (!this.checkGridCollision(this.player.x, oldY + dy, radius, curElev, this.player.x, oldY)) {
                this.player.y = oldY + dy;
            }

            // Head-bob while moving
            this.player.bobPhase += dt * (speed > this.player.walkSpeed ? 13 : 9);
            this.player.bobAmount = Math.min(1, this.player.bobAmount + dt * 6);
        } else {
            this.player.bobAmount = Math.max(0, this.player.bobAmount - dt * 6);
        }

        // Smoothly climb ramps / adjust player eye elevation across multi-level floors
        const curMapX = Math.floor(this.player.x / this.TILE_SIZE);
        const curMapY = Math.floor(this.player.y / this.TILE_SIZE);
        const targetElev = this.getTileElevation(curMapX, curMapY);
        this.player.elevation += (targetElev - this.player.elevation) * Math.min(1, dt * 8);
    }

    checkGridCollision(x, y, radius, currentElev = null, oldX = null, oldY = null) {
        const points = [
            [x - radius, y - radius],
            [x + radius, y - radius],
            [x - radius, y + radius],
            [x + radius, y + radius]
        ];

        // Track tiles already overlapped by the player's current bounding box so dropping off a ledge never traps trailing corners
        let oldMinX = 0, oldMaxX = -1, oldMinY = 0, oldMaxY = -1;
        if (oldX !== null && oldY !== null) {
            oldMinX = Math.floor((oldX - radius) / this.TILE_SIZE);
            oldMaxX = Math.floor((oldX + radius) / this.TILE_SIZE);
            oldMinY = Math.floor((oldY - radius) / this.TILE_SIZE);
            oldMaxY = Math.floor((oldY + radius) / this.TILE_SIZE);
        }

        // Prevent center from stepping directly up a tall cliff (> MAXSTEPHEIGHT)
        if (currentElev !== null) {
            const centerMapX = Math.floor(x / this.TILE_SIZE);
            const centerMapY = Math.floor(y / this.TILE_SIZE);
            if (this.getTileElevation(centerMapX, centerMapY) - currentElev > 0.36) {
                return true;
            }
        }

        for (const [px, py] of points) {
            const mapX = Math.floor(px / this.TILE_SIZE);
            const mapY = Math.floor(py / this.TILE_SIZE);

            if (mapX < 0 || mapX >= this.MAP_WIDTH || mapY < 0 || mapY >= this.MAP_HEIGHT) {
                return true;
            }

            const cell = this.map[mapY][mapX];
            if (cell === 1) return true;

            if (cell === 2) {
                const door = this.doors.find(d => d.mapX === mapX && d.mapY === mapY);
                if (door && (door.locked || door.openProgress < 0.7)) {
                    return true;
                }
            }

            // DOOM MAXSTEPHEIGHT check: block newly entering a tall ledge, but allow trailing corners to slide freely off a ledge you just dropped from
            if (currentElev !== null) {
                const tileElev = this.getTileElevation(mapX, mapY);
                if (tileElev - currentElev > 0.36) {
                    const alreadyOverlapping =
                        oldX !== null &&
                        mapX >= oldMinX && mapX <= oldMaxX &&
                        mapY >= oldMinY && mapY <= oldMaxY;
                    if (!alreadyOverlapping) {
                        return true;
                    }
                }
            }
        }

        // Keep player from walking directly inside puzzle station pedestals
        for (const station of this.puzzleStations) {
            const sx = station.mapX * this.TILE_SIZE + this.TILE_SIZE / 2;
            const sy = station.mapY * this.TILE_SIZE + this.TILE_SIZE / 2;
            if (Math.hypot(x - sx, y - sy) < 22) {
                return true;
            }
        }

        return false;
    }

    checkItemCollisions() {
        for (let i = this.items.length - 1; i >= 0; i--) {
            const item = this.items[i];
            const itemX = item.mapX * this.TILE_SIZE + this.TILE_SIZE / 2;
            const itemY = item.mapY * this.TILE_SIZE + this.TILE_SIZE / 2;

            if (Math.hypot(this.player.x - itemX, this.player.y - itemY) < 34) {
                if (item.type === 'health') {
                    if (this.player.health < this.player.maxHealth) {
                        this.player.health = Math.min(this.player.maxHealth, this.player.health + item.value);
                        this.showTemporaryMessage(`{{heart}} +${item.value} Health Restored!`, '#00ff88');
                    } else {
                        this.score += 50;
                        this.showTemporaryMessage('{{heart}} Full Health! +50 Bonus Points!', '#00ff88');
                    }
                    this.healFlash = 0.6;
                    this.playSound(520, 180, 'sine');
                    setTimeout(() => this.playSound(740, 180, 'sine'), 90);
                } else if (item.type === 'antioxidant') {
                    this.collectAntioxidant();
                } else if (item.type === 'key') {
                    this.player.keys += item.value;
                    this.score += 100;
                    this.healFlash = 0.4;
                    this.playSound(880, 150, 'triangle');
                    setTimeout(() => this.playSound(1174, 220, 'triangle'), 100);
                    this.showTemporaryMessage('{{key}} Master Lab Keycard Acquired! Press E at any locked door to override it (+100 pts)', '#ffd700');
                }
                this.items.splice(i, 1);
            }
        }
    }

    updateHoveredTarget() {
        const interactRange = 95;
        let best = null;
        let bestDist = interactRange;

        // Check unsolved puzzle stations
        for (const station of this.puzzleStations) {
            if (station.solved) continue;
            const sx = station.mapX * this.TILE_SIZE + this.TILE_SIZE / 2;
            const sy = station.mapY * this.TILE_SIZE + this.TILE_SIZE / 2;
            const d = Math.hypot(this.player.x - sx, this.player.y - sy);
            if (d < bestDist && this.hasLineOfSight(this.player.x, this.player.y, sx, sy)) {
                bestDist = d;
                best = { kind: 'station', obj: station, dist: d };
            }
        }

        // Check locked doors if no station is closer
        if (!best) {
            for (const door of this.doors) {
                if (!door.locked) continue;
                const dx = door.mapX * this.TILE_SIZE + this.TILE_SIZE / 2;
                const dy = door.mapY * this.TILE_SIZE + this.TILE_SIZE / 2;
                const d = Math.hypot(this.player.x - dx, this.player.y - dy);
                if (d < 85) {
                    best = { kind: door.secret ? 'secret' : 'door', obj: door, dist: d };
                    break;
                }
            }
        }

        this.hoveredTarget = best;

        // Update iPad / touch USE button state
        const interactBtn = document.getElementById('touchInteractBtn');
        const interactIcon = document.getElementById('touchInteractIcon');
        const interactLabel = document.getElementById('touchInteractLabel');
        if (interactBtn && interactIcon && interactLabel) {
            if (best && best.kind === 'station') {
                interactBtn.classList.add('ready');
                LabIcons.set(interactIcon, '{{flask}}');
                interactLabel.textContent = 'SOLVE';
            } else if (best && best.kind === 'secret') {
                interactBtn.classList.add('ready');
                LabIcons.set(interactIcon, '{{sparkle}}');
                interactLabel.textContent = 'PUSH';
            } else if (best && best.kind === 'door') {
                interactBtn.classList.add('ready');
                LabIcons.set(interactIcon, this.player.keys > 0 ? '{{unlock}}' : '{{lock}}');
                interactLabel.textContent = this.player.keys > 0 ? 'UNLOCK' : 'LOCKED';
            } else {
                interactBtn.classList.remove('ready');
                LabIcons.set(interactIcon, '{{flask}}');
                interactLabel.textContent = 'USE';
            }
        }
    }

    interact() {
        this.updateHoveredTarget();
        if (!this.hoveredTarget) {
            this.playSound(200, 90, 'sawtooth', 0.04);
            return;
        }

        if (this.hoveredTarget.kind === 'station') {
            this.playSound(660, 120, 'triangle');
            this.showPuzzle(this.hoveredTarget.obj.puzzleId);
            return;
        }

        if (this.hoveredTarget.kind === 'secret') {
            this.openSecretArena(this.hoveredTarget.obj);
            return;
        }

        if (this.hoveredTarget.kind === 'door') {
            const door = this.hoveredTarget.obj;
            if (this.player.keys > 0) {
                this.player.keys--;
                door.locked = false;
                this.playSound(784, 150, 'triangle');
                setTimeout(() => this.playSound(1047, 250, 'triangle'), 120);
                this.showTemporaryMessage(`{{unlock}} Keycard Override! ${door.label} unlocked!`, '#00ff88');
            } else {
                this.playSound(180, 150, 'sawtooth', 0.06);
                const stationNum = door.stationNum || door.puzzleId;
                this.showTemporaryMessage(`{{lock}} ${door.label} is locked! Solve Chemistry Station #${stationNum} (or use a Keycard).`, '#ff6b6b');
            }
        }
    }

    // ==================== SECRET WAVE ARENA ====================
    // A hidden room as big as the Grand Hangar, behind the brick wall at the player's back on spawn.
    // The arena is built as extra columns on the WEST side of the map, so everything else shifts east.

    buildSecretArena() {
        const W = 28;
        const H = this.MAP_HEIGHT;
        const T = this.TILE_SIZE;
        const arenaCols = (fn) => Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => fn(x, y)));
        const aMap = arenaCols((x, y) => (x === 0 || y === 0 || y === H - 1) ? 1 : 0);
        const aTypes = arenaCols((x, y) => ((x + y) % 3 === 0 ? 1 : 2));
        const aFloor = arenaCols(() => 0);

        // Brick pillars for cover, plus a 2x2 reactor core in the middle
        const block = (x0, y0) => { for (let y = y0; y < y0 + 2; y++) for (let x = x0; x < x0 + 2; x++) { aMap[y][x] = 1; aTypes[y][x] = 2; } };
        [[6, 5], [6, 15], [19, 5], [19, 15], [13, 10]].forEach(([x, y]) => block(x, y));
        aTypes[10][13] = aTypes[11][14] = 1;

        for (let y = 0; y < H; y++) {
            this.map[y] = aMap[y].concat(this.map[y]);
            this.wallTypes[y] = aTypes[y].concat(this.wallTypes[y]);
            this.floorMap[y] = aFloor[y].concat(this.floorMap[y]);
        }
        this.MAP_WIDTH += W;
        this.mapOffsetX = W;

        // Shift everything that was already placed
        this.player.x += W * T;
        this.doors.forEach(d => { d.mapX += W; });
        this.puzzleStations.forEach(st => { st.mapX += W; });
        this.items.forEach(it => { it.mapX += W; });
        this.enemies.forEach(e => { e.x += W * T; e.homeX += W * T; });

        // The loose brick directly behind the start point (the old west wall, row 10 is already brick)
        const doorX = W;
        const doorY = Math.floor(this.player.y / T);
        this.map[doorY][doorX] = 2;
        this.doors.push({ mapX: doorX, mapY: doorY, locked: true, secret: true, openProgress: 0, label: this.arenaText.doorLabel });

        this.arena = {
            found: false,
            state: 'idle',
            wave: 0,
            best: 0,
            kills: 0,
            timer: 0,
            boost: 0,
            oxTimer: 0,
            gasTick: 0,
            gas: [],
            entryHealth: this.player.health,
            edgeX: W * T,
            spawnX: this.player.x,
            spawnY: this.player.y
        };
    }

    isInArena() {
        return !!(this.arena && this.arena.found && this.player.x < this.arena.edgeX);
    }

    openSecretArena(door) {
        door.locked = false;
        this.arena.found = true;
        this.score += 250;
        this.setFaceMood('grin', 2.0);
        // Low grinding rumble, then a reveal chime
        this.playSound(70, 500, 'sawtooth', 0.07);
        setTimeout(() => this.playSound(55, 500, 'sawtooth', 0.07), 180);
        setTimeout(() => this.playSound(660, 160, 'triangle'), 520);
        setTimeout(() => this.playSound(990, 260, 'triangle'), 640);
        this.showTemporaryMessage(this.arenaText.found, '#ffd700');
    }

    randomArenaSpot(minDistTiles) {
        const T = this.TILE_SIZE;
        for (let tries = 0; tries < 80; tries++) {
            const mx = 2 + Math.floor(Math.random() * (this.mapOffsetX - 4));
            const my = 2 + Math.floor(Math.random() * (this.MAP_HEIGHT - 4));
            if (this.map[my][mx] !== 0) continue;
            const x = (mx + 0.5) * T;
            const y = (my + 0.5) * T;
            if (Math.hypot(x - this.player.x, y - this.player.y) < minDistTiles * T) continue;
            if (this.items.some(it => it.mapX === mx && it.mapY === my)) continue;
            return { mx, my, x, y };
        }
        return null;
    }

    spawnArenaWave() {
        const A = this.arena;
        const tune = this.arenaTuning;
        const n = A.wave;
        const count = Math.min(tune.maxEnemies, tune.baseEnemies + n * tune.enemiesPerWave);
        const unlocked = this.arenaEnemyTypes.filter(t => n >= t.minWave);

        for (let i = 0; i < count; i++) {
            // Newer enemy types get more common as the waves climb
            const weights = unlocked.map(t => 1 + (n - t.minWave) * 0.35);
            let r = Math.random() * weights.reduce((a, b) => a + b, 0);
            let type = unlocked[0];
            for (let k = 0; k < unlocked.length; k++) { r -= weights[k]; if (r <= 0) { type = unlocked[k]; break; } }
            const spot = this.randomArenaSpot(6) || this.randomArenaSpot(3);
            if (!spot) continue;
            const speed = Math.min(type.speed * 1.9, type.speed + n * tune.speedPerWave);
            this.enemies.push({
                x: spot.x, y: spot.y, homeX: spot.x, homeY: spot.y,
                speed, alive: true, arena: true,
                texKey: type.texKey, name: type.name, hp: type.hp, dmg: type.dmg, pts: type.pts, radical: !!type.radical,
                reaction: ''
            });
        }

        A.gas = [];
        const gasCount = Math.min(tune.maxGas, Math.max(0, n - 1));
        for (let i = 0; i < gasCount; i++) {
            const spot = this.randomArenaSpot(5);
            if (!spot) continue;
            const ang = Math.random() * Math.PI * 2;
            const sp = tune.gasSpeed + n * 3;
            A.gas.push({ x: spot.x, y: spot.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, phase: Math.random() * 6 });
        }

        this.spawnAntioxidant();
        A.oxTimer = tune.antioxidantEvery;
        A.state = 'fighting';
        this.playSound(220, 200, 'sawtooth', 0.06);
        setTimeout(() => this.playSound(330, 260, 'sawtooth', 0.06), 160);
        this.showTemporaryMessage(this.arenaText.waveIncoming(n), '#ff6b6b');
    }

    spawnAntioxidant() {
        if (this.items.filter(it => it.type === 'antioxidant').length >= 2) return;
        const spot = this.randomArenaSpot(3);
        if (spot) this.items.push({ mapX: spot.mx, mapY: spot.my, type: 'antioxidant', value: this.arenaTuning.antioxidantHeal });
    }

    collectAntioxidant() {
        const A = this.arena;
        const tune = this.arenaTuning;
        this.player.health = Math.min(this.player.maxHealth, this.player.health + tune.antioxidantHeal);
        A.boost = tune.boostSeconds;
        // Antioxidants donate an electron and calm nearby free radicals instantly
        let calmed = 0;
        for (const e of this.enemies) {
            if (e.arena && e.alive && e.radical && Math.hypot(e.x - this.player.x, e.y - this.player.y) < 3.5 * this.TILE_SIZE) {
                e.alive = false;
                calmed++;
                this.score += e.pts;
                A.kills++;
            }
        }
        this.healFlash = 0.7;
        this.setFaceMood('grin', 1.6);
        this.playSound(784, 120, 'sine');
        setTimeout(() => this.playSound(1047, 120, 'sine'), 90);
        setTimeout(() => this.playSound(1319, 200, 'sine'), 180);
        this.showTemporaryMessage(this.arenaText.antioxidant(calmed), '#fb923c');
    }

    zapArenaEnemy(enemy) {
        const A = this.arena;
        enemy.hp -= 1;
        if (enemy.hp > 0) {
            this.playSound(500, 70, 'square', 0.05);
            return;
        }
        enemy.alive = false;
        const pts = enemy.pts + A.wave * 10;
        this.score += pts;
        A.kills++;
        this.healFlash = 0.2;
        this.setFaceMood('grin', 1.0);
        this.playSound(660, 100, 'sine');
        setTimeout(() => this.playSound(990, 140, 'triangle'), 70);
        this.showTemporaryMessage(this.arenaText.kill(pts), '#38bdf8');
    }

    updateArena(dt) {
        const A = this.arena;
        if (!A || !A.found) return;
        const tune = this.arenaTuning;
        const inside = this.isInArena();

        if (A.boost > 0) A.boost = Math.max(0, A.boost - dt);
        if (A.gasTick > 0) A.gasTick = Math.max(0, A.gasTick - dt);

        // Gas clouds drift and bounce off walls; standing in one hurts a little at a time
        for (const g of A.gas) {
            const nx = g.x + g.vx * dt;
            const ny = g.y + g.vy * dt;
            if (this.checkGridCollision(nx, g.y, 20) || nx > A.edgeX - 40) g.vx = -g.vx; else g.x = nx;
            if (this.checkGridCollision(g.x, ny, 20)) g.vy = -g.vy; else g.y = ny;
            if (inside && A.gasTick <= 0 && Math.hypot(g.x - this.player.x, g.y - this.player.y) < 46) {
                A.gasTick = 0.6;
                if (!this.godMode) {
                    this.player.health = Math.max(0, this.player.health - tune.gasDamage);
                    this.damageFlash = 0.45;
                    this.setFaceMood('ouch', 0.8);
                    this.playSound(140, 120, 'sawtooth', 0.05);
                    if (!this.gasWarned) {
                        this.gasWarned = true;
                        this.showTemporaryMessage(this.arenaText.gasHit, '#bef264');
                    }
                    this.handleHealthDepleted();
                    if (!this.arena || this.arena.state === 'idle') return;
                }
            }
        }

        if (!inside) return; // Waves only run while the player is inside

        if (A.state === 'idle') {
            A.entryHealth = this.player.health;
            A.wave = 1;
            A.state = 'intermission';
            A.timer = 2.5;
            this.showTemporaryMessage(this.arenaText.welcome, '#ffd700');
        } else if (A.state === 'intermission') {
            A.timer -= dt;
            if (A.timer <= 0) this.spawnArenaWave();
        } else if (A.state === 'fighting') {
            A.oxTimer -= dt;
            if (A.oxTimer <= 0) {
                A.oxTimer = tune.antioxidantEvery;
                this.spawnAntioxidant();
            }
            if (!this.enemies.some(e => e.arena && e.alive)) {
                const bonus = A.wave * 100;
                this.score += bonus;
                A.best = Math.max(A.best, A.wave);
                this.player.health = Math.min(this.player.maxHealth, this.player.health + tune.healPerWave);
                this.enemies = this.enemies.filter(e => !e.arena);
                A.gas = [];
                this.healFlash = 0.5;
                this.playSound(523, 140, 'triangle');
                setTimeout(() => this.playSound(659, 140, 'triangle'), 120);
                setTimeout(() => this.playSound(784, 240, 'triangle'), 240);
                this.showTemporaryMessage(this.arenaText.waveCleared(A.wave, bonus), '#00ff88');
                A.wave++;
                A.state = 'intermission';
                A.timer = 4;
            }
        }
    }

    arenaDefeat() {
        const A = this.arena;
        const reached = A.wave;
        this.enemies = this.enemies.filter(e => !e.arena);
        this.items = this.items.filter(it => it.type !== 'antioxidant');
        A.gas = [];
        A.state = 'idle';
        A.boost = 0;
        this.player.health = Math.max(A.entryHealth, this.arenaTuning.defeatHealthFloor);
        this.player.x = A.spawnX;
        this.player.y = A.spawnY;
        this.player.angle = 0;
        this.player.elevation = 0;
        this.triggerScreenMelt('#3b0a0a');
        this.setFaceMood('ouch', 2.0);
        this.playSound(220, 300, 'sawtooth', 0.07);
        setTimeout(() => this.playSound(110, 500, 'sawtooth', 0.07), 200);
        this.showTemporaryMessage(this.arenaText.defeat(reached, A.best), '#ff6b6b');
    }

    renderArenaBanner(cx) {
        const A = this.arena;
        if (!A || !this.isInArena() || this.currentPuzzle) return;
        const left = this.enemies.filter(e => e.arena && e.alive).length;
        let line = `${this.arenaText.name}  •  WAVE ${Math.max(1, A.wave)}`;
        if (A.state === 'fighting') line += `  •  ${left} LEFT`;
        else if (A.state === 'intermission') line += `  •  NEXT WAVE IN ${Math.max(1, Math.ceil(A.timer))}`;
        line += `  •  BEST ${A.best}`;
        const ctx = this.ctx;
        ctx.font = 'bold 14px Courier New, monospace';
        const w = ctx.measureText(line).width + 28;
        const y = 112; // below the pop-up messages at the top of the screen
        ctx.fillStyle = 'rgba(40, 6, 6, 0.82)';
        ctx.fillRect(cx - w / 2, y, w, 28);
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - w / 2, y, w, 28);
        ctx.fillStyle = '#ffe4e6';
        ctx.textAlign = 'center';
        ctx.fillText(line, cx, y + 19);
        if (A.boost > 0) {
            const bw = 220;
            ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
            ctx.fillRect(cx - bw / 2, y + 32, bw, 18);
            ctx.fillStyle = '#fb923c';
            ctx.fillRect(cx - bw / 2, y + 32, bw * (A.boost / this.arenaTuning.boostSeconds), 18);
            ctx.fillStyle = '#1c0a00';
            ctx.font = 'bold 12px Courier New, monospace';
            ctx.fillText(this.arenaText.boostLabel, cx, y + 45);
        }
        ctx.textAlign = 'left';
    }

    // ==================== PUZZLES & QUIZZES ====================

    showPuzzle(puzzleId) {
        const puzzle = this.allPuzzles.find(p => p.id === puzzleId);
        if (!puzzle) return;

        this.currentPuzzle = puzzle;
        this.isSubmittingAnswer = false;
        this.keys = {}; // Stop movement
        this.touchMoveForward = 0;
        this.touchMoveStrafe = 0;
        this.joyTouchId = null;
        this.lookTouchId = null;
        const knob = document.getElementById('joystickKnob');
        if (knob) knob.style.transform = 'translate(0px, 0px)';
        this.syncTouchControlsVisibility();

        LabIcons.set(document.getElementById('puzzleTitle'), puzzle.title);

        let content = `<div class="puzzle-question">${puzzle.question}</div>`;
        content += '<div class="number-key-hint">Press keys 1–4 or click an option to answer</div>';
        content += '<div class="puzzle-options">';
        puzzle.options.forEach((option, index) => {
            content += `<div class="puzzle-option" data-index="${index}">
                <span class="option-number">${index + 1}</span>
                <span>${option}</span>
            </div>`;
        });
        content += '</div>';
        content += '<div id="puzzleFeedback" class="puzzle-feedback" style="display:none;"></div>';

        if (puzzle.funFact) {
            content += `<div class="puzzle-fun-fact"><strong>${LabIcons.svg('bulb')} Lab Note:</strong> ${puzzle.funFact}</div>`;
        }

        document.getElementById('puzzleContent').innerHTML = content;

        const submitBtn = document.getElementById('submitAnswer');
        if (submitBtn) submitBtn.disabled = false;

        const puzzleModal = document.getElementById('puzzleModal');
        puzzleModal.style.display = 'block';
        puzzleModal.setAttribute('tabindex', '-1');

        if (document.pointerLockElement) {
            document.exitPointerLock();
        }
        puzzleModal.focus();
    }

    selectPuzzleOption(index) {
        document.querySelectorAll('.puzzle-option').forEach(opt => opt.classList.remove('selected'));
        const target = document.querySelector(`.puzzle-option[data-index="${index}"]`);
        if (target) {
            target.classList.add('selected');
            this.playSound(580, 70, 'square', 0.05);
        }
    }

    submitPuzzleAnswer() {
        if (!this.currentPuzzle || this.isSubmittingAnswer) return;

        const selectedOption = document.querySelector('.puzzle-option.selected');
        if (!selectedOption) {
            this.showTemporaryMessage('Select an option (1–4) first!', '#ffd700');
            return;
        }

        this.isSubmittingAnswer = true;
        const submitBtn = document.getElementById('submitAnswer');
        if (submitBtn) submitBtn.disabled = true;

        const selectedIndex = parseInt(selectedOption.dataset.index, 10);
        const puzzle = this.currentPuzzle;
        const isCorrect = selectedIndex === puzzle.correct;

        document.querySelectorAll('.puzzle-option').forEach((opt, idx) => {
            if (idx === puzzle.correct) {
                opt.classList.add('correct');
            } else if (idx === selectedIndex && !isCorrect) {
                opt.classList.add('incorrect');
            }
        });

        const feedbackEl = document.getElementById('puzzleFeedback');
        if (isCorrect) {
            if (feedbackEl) {
                feedbackEl.style.display = 'block';
                feedbackEl.className = 'puzzle-feedback feedback-correct';
                feedbackEl.innerHTML = `${LabIcons.svg('check')} <strong>Correct!</strong> +${puzzle.reward} pts — ${puzzle.explanation}`;
            }
            this.solvePuzzle(puzzle);
            setTimeout(() => this.closePuzzle(), 1800);
        } else {
            if (!this.godMode) {
                this.player.health = Math.max(0, this.player.health - 15);
            }
            this.damageFlash = 0.85;
            this.setFaceMood('ouch', 2.0);
            this.playSound(190, 220, 'sawtooth', 0.08);
            setTimeout(() => this.playSound(140, 260, 'sawtooth', 0.08), 140);

            if (feedbackEl) {
                feedbackEl.style.display = 'block';
                feedbackEl.className = 'puzzle-feedback feedback-incorrect';
                const dmgNote = this.godMode ? 'Shielded (0 HP)' : '-15 HP';
                feedbackEl.innerHTML = `${LabIcons.svg('cross')} <strong>Lab Hazard! (${dmgNote})</strong> ${puzzle.explanation}`;
            }

            setTimeout(() => {
                this.closePuzzle();
                if (this.player.health <= 0 && !this.gameOver) {
                    this.gameOver = true;
                    this.showGameOverScreen();
                }
            }, 2200);
        }
    }

    solvePuzzle(puzzle) {
        const station = this.puzzleStations.find(s => s.puzzleId === puzzle.id);
        if (station && station.solved) return; // Guard against double credit

        if (station) station.solved = true;
        this.puzzlesSolved++;
        this.floorPuzzlesSolved++;
        this.score += puzzle.reward;
        this.setFaceMood('grin', 2.2);

        // Success chord
        this.playSound(523, 130, 'triangle');
        setTimeout(() => this.playSound(659, 130, 'triangle'), 90);
        setTimeout(() => this.playSound(784, 150, 'triangle'), 180);
        setTimeout(() => this.playSound(1047, 260, 'triangle'), 270);

        this.createConfetti();
        this.createCelebrationFlash();

        // Unlock linked door
        const door = this.doors.find(d => d.puzzleId === puzzle.id);
        if (door && door.locked) {
            door.locked = false;
            this.showTemporaryMessage(`{{unlock}} ${door.label} Unlocked! (${this.puzzlesSolved}/${this.totalPuzzles} solved)`, '#00ff88');
        }

        setTimeout(() => this.showChemistryPun(), 2400);
    }

    closePuzzle() {
        const puzzleModal = document.getElementById('puzzleModal');
        if (puzzleModal) puzzleModal.style.display = 'none';
        this.currentPuzzle = null;
        this.isSubmittingAnswer = false;
        this.syncTouchControlsVisibility();

        if (this.gameStarted && !this.gameWon && !this.gameOver) {
            setTimeout(() => this.requestPointerLockSafe(), 80);
        }
    }

    // ==================== 3D RAYCASTING RENDERER ====================

    render() {
        if (!this.gameStarted) {
            this.ctx.fillStyle = '#090d10';
            this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
            return;
        }

        this.render3DView();
        this.renderOverlays();
        this.renderMinimap();
    }

    // True DOOM 2.5D Multi-Elevation Renderer (inspired by r_segs.c & r_plane.c)
    // Uses per-column ceilingclip/floorclip + solid lowtexture step risers + per-pixel Z-buffer
    render3DView() {
        const w = this.RENDER_WIDTH;
        const h = this.RENDER_HEIGHT;
        const pixels = this.framePixels;
        const pixelZ = this.pixelZ;
        const texSize = this.TEXTURE_SIZE;
        const texMask = texSize - 1;

        pixelZ.fill(this.MAX_DEPTH + 1);

        const posX = this.player.x / this.TILE_SIZE;
        const posY = this.player.y / this.TILE_SIZE;
        const dirX = Math.cos(this.player.angle);
        const dirY = Math.sin(this.player.angle);
        const planeX = -dirY * this.PLANE_LEN;
        const planeY = dirX * this.PLANE_LEN;

        const projScale = w / (2 * this.PLANE_LEN);
        const bobOffset = Math.sin(this.player.bobPhase) * 3.5 * this.player.bobAmount;
        const horizonY = Math.floor(h / 2 + bobOffset);
        const eyeZ = Math.max(0.2, Math.min(this.CEILING_Z - 0.35, 0.55 + this.player.elevation));
        const ceilHeightAboveEye = this.CEILING_Z - eyeZ;
        const labLightPulse = 0.96 + Math.sin(performance.now() * 0.0035) * 0.04;

        const floorTexList = [
            this.textureData.labFloor,     // 0: Main Atrium
            this.textureData.catwalkFloor, // 1: Upper Deck / Skybridge
            this.textureData.rampFloor,    // 2: Upper Step
            this.textureData.cryoFloor,    // 3: Sunken Cryo Bay
            this.textureData.rampFloor,    // 4: Lower Step
            this.textureData.rampFloor     // 5: Cryo Step Down
        ];
        const ceilTex = this.textureData.ceiling;
        const riserTex = this.textureData.stepRiser;

        const startMapX = Math.floor(posX);
        const startMapY = Math.floor(posY);
        const startFloorType = (this.floorMap[startMapY] && this.floorMap[startMapY][startMapX]) || 0;
        const startFloorZ = this.getTileElevation(startMapX, startMapY);

        for (let x = 0; x < w; x++) {
            const cameraX = (2 * x) / w - 1;
            const rayDirX = dirX + planeX * cameraX;
            const rayDirY = dirY + planeY * cameraX;

            let mapX = startMapX;
            let mapY = startMapY;

            const deltaDistX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
            const deltaDistY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);

            let stepX, stepY, sideDistX, sideDistY;
            if (rayDirX < 0) {
                stepX = -1;
                sideDistX = (posX - mapX) * deltaDistX;
            } else {
                stepX = 1;
                sideDistX = (mapX + 1.0 - posX) * deltaDistX;
            }
            if (rayDirY < 0) {
                stepY = -1;
                sideDistY = (posY - mapY) * deltaDistY;
            } else {
                stepY = 1;
                sideDistY = (mapY + 1.0 - posY) * deltaDistY;
            }

            // DOOM r_segs.c / r_plane.c style vertical clipping window
            let yTop = 0;
            let yBot = h - 1;
            let prevDist = 0;
            let prevFloorZ = startFloorZ;
            let prevFloorType = startFloorType;
            this.zBuffer[x] = this.MAX_DEPTH;

            let steps = 0;
            while (yTop <= yBot && steps < 52) {
                steps++;
                let side = 0;
                if (sideDistX < sideDistY) {
                    sideDistX += deltaDistX;
                    mapX += stepX;
                    side = 0;
                } else {
                    sideDistY += deltaDistY;
                    mapY += stepY;
                    side = 1;
                }

                const dist = Math.max(0.05, side === 0 ? (sideDistX - deltaDistX) : (sideDistY - deltaDistY));
                if (dist > this.MAX_DEPTH) break;

                // 1. Draw SOLID FLOOR SPAN of the sector we just traversed (at actual height prevFloorZ!)
                const eyeAboveFloor = eyeZ - prevFloorZ;
                if (eyeAboveFloor > 0.01) {
                    const yFar = Math.floor(horizonY + (eyeAboveFloor * projScale) / dist);
                    const spanStart = Math.max(yTop, Math.max(horizonY + 1, yFar));
                    const spanEnd = yBot;
                    const fTex = floorTexList[prevFloorType] || floorTexList[0];

                    for (let y = spanStart; y <= spanEnd; y++) {
                        const rowDist = (eyeAboveFloor * projScale) / (y - horizonY);
                        const fx = posX + rowDist * rayDirX;
                        const fy = posY + rowDist * rayDirY;
                        const tx = Math.floor(fx * texSize) & texMask;
                        const ty = Math.floor(fy * texSize) & texMask;
                        const tIdx = (ty * texSize + tx) * 4;
                        const shade = Math.max(0.16, Math.min(1.0, (1.0 - rowDist / this.MAX_DEPTH) * labLightPulse));
                        const pIdx = (y * w + x) * 4;

                        pixels[pIdx] = fTex[tIdx] * shade;
                        pixels[pIdx + 1] = fTex[tIdx + 1] * shade;
                        pixels[pIdx + 2] = fTex[tIdx + 2] * shade;
                        pixels[pIdx + 3] = 255;
                        pixelZ[y * w + x] = rowDist;
                    }
                    if (yFar - 1 < yBot) yBot = Math.max(yTop - 1, yFar - 1);
                }

                // 2. Draw SOLID CEILING SPAN of the sector we just traversed (at CEILING_Z)
                const yCeilFar = Math.floor(horizonY - (ceilHeightAboveEye * projScale) / dist);
                const ceilStart = yTop;
                const ceilEnd = Math.min(yBot, Math.min(horizonY - 1, yCeilFar));
                for (let y = ceilStart; y <= ceilEnd; y++) {
                    const rowDist = (ceilHeightAboveEye * projScale) / (horizonY - y);
                    const cx = posX + rowDist * rayDirX;
                    const cy = posY + rowDist * rayDirY;
                    const tx = Math.floor(cx * texSize) & texMask;
                    const ty = Math.floor(cy * texSize) & texMask;
                    const tIdx = (ty * texSize + tx) * 4;
                    const shade = Math.max(0.16, Math.min(1.0, (1.0 - rowDist / this.MAX_DEPTH) * labLightPulse));
                    const pIdx = (y * w + x) * 4;

                    pixels[pIdx] = ceilTex[tIdx] * shade;
                    pixels[pIdx + 1] = ceilTex[tIdx + 1] * shade;
                    pixels[pIdx + 2] = ceilTex[tIdx + 2] * shade;
                    pixels[pIdx + 3] = 255;
                    pixelZ[y * w + x] = rowDist;
                }
                if (yCeilFar + 1 > yTop) yTop = Math.min(yBot + 1, yCeilFar + 1);

                if (yTop > yBot) break;

                // 3. Check boundary hit: Out of bounds, Wall, Door, or Elevation Step Riser!
                const outOfBounds = mapX < 0 || mapX >= this.MAP_WIDTH || mapY < 0 || mapY >= this.MAP_HEIGHT;
                const cell = outOfBounds ? 1 : this.map[mapY][mapX];

                let hitSolid = false;
                let wallType = 1;
                let doorSlide = 0;

                if (cell === 1) {
                    hitSolid = true;
                    wallType = (!outOfBounds && this.wallTypes[mapY] && this.wallTypes[mapY][mapX]) || 1;
                } else if (cell === 2) {
                    const door = this.doors.find(d => d.mapX === mapX && d.mapY === mapY);
                    if (door && (door.locked || door.openProgress < 0.98)) {
                        hitSolid = true;
                        wallType = door.secret ? 2 : 3;
                        doorSlide = door.openProgress;
                    }
                }

                // Compute horizontal texture coordinate for walls or step risers
                let wallX = side === 0 ? (posY + dist * rayDirY) : (posX + dist * rayDirX);
                wallX -= Math.floor(wallX);
                let texX = Math.floor(wallX * texSize);
                if ((side === 0 && rayDirX > 0) || (side === 1 && rayDirY < 0)) {
                    texX = texSize - texX - 1;
                }
                texX &= texMask;

                const fog = Math.max(0.18, Math.min(1.0, 1.0 - dist / this.MAX_DEPTH));
                const sideShade = side === 1 ? 0.78 : 1.0;
                const shade = fog * sideShade;

                if (hitSolid) {
                    this.zBuffer[x] = dist;
                    const rawStart = Math.floor(horizonY - (ceilHeightAboveEye * projScale) / dist);
                    const rawBottom = Math.floor(horizonY + ((eyeZ - prevFloorZ) * projScale) / dist);
                    const wallSpan = Math.max(1, rawBottom - rawStart);
                    const slidePixels = Math.floor(wallSpan * doorSlide);
                    const rawEnd = rawBottom - slidePixels;

                    const drawStart = Math.max(yTop, rawStart);
                    const drawEnd = Math.min(yBot, rawEnd);

                    const tex = wallType === 3
                        ? this.textureData.door
                        : (wallType === 2 ? this.textureData.brick : this.textureData.labWall);

                    const vRepeat = wallType === 3 ? 1.0 : (this.CEILING_Z - prevFloorZ);
                    const step = (texSize * vRepeat) / wallSpan;
                    let texPos = (drawStart - rawStart + slidePixels) * step;

                    for (let y = drawStart; y <= drawEnd; y++) {
                        const texY = Math.floor(texPos) & texMask;
                        texPos += step;
                        const tIdx = (texY * texSize + texX) * 4;
                        const pIdx = (y * w + x) * 4;

                        pixels[pIdx] = tex[tIdx] * shade;
                        pixels[pIdx + 1] = tex[tIdx + 1] * shade;
                        pixels[pIdx + 2] = tex[tIdx + 2] * shade;
                        pixels[pIdx + 3] = 255;
                        pixelZ[y * w + x] = dist;
                    }
                    // If a door is sliding open, continue casting behind the open gap below it!
                    if (cell === 2 && doorSlide > 0.02) {
                        yTop = Math.max(yTop, drawEnd + 1);
                    } else {
                        yTop = yBot + 1;
                        break;
                    }
                }

                // 4. DOOM lowtexture Step Riser when stepping UP to a higher floor elevation!
                const nextFloorType = (!outOfBounds && this.floorMap[mapY] && this.floorMap[mapY][mapX]) || 0;
                const nextFloorZ = outOfBounds ? prevFloorZ : this.getTileElevation(mapX, mapY);

                if (nextFloorZ > prevFloorZ + 0.001) {
                    const riserTop = Math.floor(horizonY + ((eyeZ - nextFloorZ) * projScale) / dist);
                    const riserBot = Math.floor(horizonY + ((eyeZ - prevFloorZ) * projScale) / dist);
                    const riserSpan = Math.max(1, riserBot - riserTop);

                    const drawStart = Math.max(yTop, riserTop);
                    const drawEnd = Math.min(yBot, riserBot);

                    const step = texSize / riserSpan;
                    let texPos = (drawStart - riserTop) * step;

                    for (let y = drawStart; y <= drawEnd; y++) {
                        const texY = Math.floor(texPos) & texMask;
                        texPos += step;
                        const tIdx = (texY * texSize + texX) * 4;
                        const pIdx = (y * w + x) * 4;

                        pixels[pIdx] = riserTex[tIdx] * shade;
                        pixels[pIdx + 1] = riserTex[tIdx + 1] * shade;
                        pixels[pIdx + 2] = riserTex[tIdx + 2] * shade;
                        pixels[pIdx + 3] = 255;
                        pixelZ[y * w + x] = dist;
                    }

                    // Solidly clip floor below the top of this raised deck!
                    if (riserTop - 1 < yBot) yBot = Math.max(yTop - 1, riserTop - 1);
                }

                prevDist = dist;
                prevFloorZ = nextFloorZ;
                prevFloorType = nextFloorType;
            }

            // Fill any remaining horizon gap pixels cleanly (dark atmospheric fog)
            for (let y = yTop; y <= yBot; y++) {
                const pIdx = (y * w + x) * 4;
                pixels[pIdx] = 16;
                pixels[pIdx + 1] = 20;
                pixels[pIdx + 2] = 26;
                pixels[pIdx + 3] = 255;
            }
        }

        // 5. SPRITE RENDERING (Z-buffered per pixel against walls, floors, and raised step risers!)
        this.renderSpritesToBuffer(posX, posY, dirX, dirY, planeX, planeY, projScale, horizonY, eyeZ);

        // Blit pixel buffer to main canvas
        this.renderCtx.putImageData(this.frameImageData, 0, 0);
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.drawImage(this.renderCanvas, 0, 0, this.canvas.width, this.canvas.height);
    }

    renderSpritesToBuffer(posX, posY, dirX, dirY, planeX, planeY, projScale, horizonY, eyeZ) {
        const w = this.RENDER_WIDTH;
        const h = this.RENDER_HEIGHT;
        const pixels = this.framePixels;
        const texSize = this.TEXTURE_SIZE;

        const sprites = [];

        for (const station of this.puzzleStations) {
            const sx = station.mapX + 0.5;
            const sy = station.mapY + 0.5;
            const distSq = (sx - posX) ** 2 + (sy - posY) ** 2;
            const texKey = station.solved ? `${station.type}Solved` : station.type;
            sprites.push({
                x: sx,
                y: sy,
                z: this.getTileElevation(station.mapX, station.mapY),
                distSq,
                tex: this.textureData[texKey] || this.textureData.computer,
                scale: 0.82
            });
        }

        const itemFloat = Math.sin(performance.now() * 0.005) * 0.05;
        for (const item of this.items) {
            const sx = item.mapX + 0.5;
            const sy = item.mapY + 0.5;
            const distSq = (sx - posX) ** 2 + (sy - posY) ** 2;
            sprites.push({
                x: sx,
                y: sy,
                z: this.getTileElevation(item.mapX, item.mapY) + 0.08 + itemFloat,
                distSq,
                tex: item.type === 'health' ? this.textureData.healthPack
                    : item.type === 'antioxidant' ? this.textureData.antioxidant : this.textureData.keyCard,
                scale: 0.44
            });
        }

        // Rogue Unstable Molecules (school-safe DOOM enemies)
        const enemyBob = Math.sin(performance.now() * 0.007) * 0.08;
        for (const enemy of this.enemies) {
            if (!enemy.alive) continue;
            const sx = enemy.x / this.TILE_SIZE;
            const sy = enemy.y / this.TILE_SIZE;
            const distSq = (sx - posX) ** 2 + (sy - posY) ** 2;
            sprites.push({
                x: sx,
                y: sy,
                z: this.getTileElevation(Math.floor(sx), Math.floor(sy)) + 0.14 + enemyBob,
                distSq,
                tex: this.textureData[enemy.texKey] || this.textureData.acidSlime,
                scale: 0.66
            });
        }

        // Drifting arena gas clouds
        if (this.arena) {
            for (const g of this.arena.gas) {
                const sx = g.x / this.TILE_SIZE;
                const sy = g.y / this.TILE_SIZE;
                sprites.push({
                    x: sx,
                    y: sy,
                    z: 0.02 + Math.sin(performance.now() * 0.003 + g.phase) * 0.05,
                    distSq: (sx - posX) ** 2 + (sy - posY) ** 2,
                    tex: this.textureData.gasCloud,
                    scale: 0.95
                });
            }
        }

        // Escape Teleporter Pad (when Floor 1 is cleared in 2-Floor mode)
        if (this.teleporter) {
            const sx = this.teleporter.mapX + 0.5;
            const sy = this.teleporter.mapY + 0.5;
            const distSq = (sx - posX) ** 2 + (sy - posY) ** 2;
            sprites.push({
                x: sx,
                y: sy,
                z: this.getTileElevation(this.teleporter.mapX, this.teleporter.mapY) + 0.04,
                distSq,
                tex: this.textureData.teleporter,
                scale: 0.9 + Math.sin(performance.now() * 0.008) * 0.06
            });
        }

        // Sort far to near
        sprites.sort((a, b) => b.distSq - a.distSq);

        const invDet = 1.0 / (planeX * dirY - dirX * planeY);

        for (const sp of sprites) {
            const spriteX = sp.x - posX;
            const spriteY = sp.y - posY;

            const transformX = invDet * (dirY * spriteX - dirX * spriteY);
            const transformY = invDet * (-planeY * spriteX + planeX * spriteY);

            if (transformY <= 0.15 || transformY > this.MAX_DEPTH) continue;

            const spriteScreenX = Math.floor((w / 2) * (1 + transformX / transformY));
            const rawBottomY = horizonY + ((eyeZ - sp.z) * projScale) / transformY;
            const rawTopY = horizonY + ((eyeZ - (sp.z + sp.scale)) * projScale) / transformY;
            const spriteHeight = Math.max(2, Math.floor(rawBottomY - rawTopY));
            const spriteWidth = spriteHeight;

            const drawStartY = Math.max(0, Math.floor(rawTopY));
            const drawEndY = Math.min(h - 1, Math.floor(rawBottomY));
            const drawStartX = Math.max(0, Math.floor(-spriteWidth / 2 + spriteScreenX));
            const drawEndX = Math.min(w - 1, Math.floor(spriteWidth / 2 + spriteScreenX));

            const shade = Math.max(0.25, Math.min(1.0, 1.0 - transformY / this.MAX_DEPTH));
            const tex = sp.tex;

            for (let stripe = drawStartX; stripe <= drawEndX; stripe++) {
                const texX = Math.floor(((stripe - (-spriteWidth / 2 + spriteScreenX)) * texSize) / spriteWidth);
                if (texX < 0 || texX >= texSize) continue;

                for (let y = drawStartY; y <= drawEndY; y++) {
                    // Per-pixel Z-buffer test: clips cleanly behind walls, doors, AND solid raised platforms!
                    if (transformY >= this.pixelZ[y * w + stripe]) continue;

                    const texY = Math.floor(((y - rawTopY) * texSize) / spriteHeight);
                    if (texY < 0 || texY >= texSize) continue;

                    const tIdx = (texY * texSize + texX) * 4;
                    if (tex[tIdx + 3] < 128) continue; // Transparent pixel

                    const pIdx = (y * w + stripe) * 4;
                    pixels[pIdx] = tex[tIdx] * shade;
                    pixels[pIdx + 1] = tex[tIdx + 1] * shade;
                    pixels[pIdx + 2] = tex[tIdx + 2] * shade;
                    pixels[pIdx + 3] = 255;
                }
            }
        }
    }

    renderOverlays() {
        const cx = this.canvas.width / 2;
        const cy = this.canvas.height / 2;

        // First-person DOOM-style Base-Neutralizer Viewmodel (inspired by p_pspr.c)
        this.renderNeutralizerViewmodel();

        // Damage / Heal screen tint
        if (this.damageFlash > 0) {
            this.ctx.fillStyle = `rgba(255, 30, 30, ${this.damageFlash * 0.35})`;
            this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        }
        if (this.healFlash > 0) {
            this.ctx.fillStyle = `rgba(0, 255, 136, ${this.healFlash * 0.25})`;
            this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        }

        // Crisp sci-fi crosshair
        this.ctx.strokeStyle = this.hoveredTarget ? '#ffd700' : 'rgba(0, 255, 136, 0.85)';
        this.ctx.lineWidth = 2;
        const gap = 4;
        const arm = 10;
        this.ctx.beginPath();
        this.ctx.moveTo(cx - arm, cy);
        this.ctx.lineTo(cx - gap, cy);
        this.ctx.moveTo(cx + gap, cy);
        this.ctx.lineTo(cx + arm, cy);
        this.ctx.moveTo(cx, cy - arm);
        this.ctx.lineTo(cx, cy - gap);
        this.ctx.moveTo(cx, cy + gap);
        this.ctx.lineTo(cx, cy + arm);
        this.ctx.stroke();

        // Contextual interaction prompt near center
        if (this.hoveredTarget && !this.currentPuzzle) {
            let promptText = '';
            let subText = '';
            let showLock = false;
            const actionPrefix = this.isTouchDevice ? 'Tap SOLVE' : '[E] Use';
            if (this.hoveredTarget.kind === 'station') {
                const stationNum = this.hoveredTarget.obj.stationNum || this.hoveredTarget.obj.puzzleId;
                promptText = `${actionPrefix} ${this.hoveredTarget.obj.name}`;
                subText = `Chemistry Station #${stationNum}`;
            } else if (this.hoveredTarget.kind === 'secret') {
                promptText = `${this.isTouchDevice ? 'Tap PUSH:' : '[E]'} ${this.arenaText.pushPrompt}`;
                subText = this.arenaText.pushSub;
            } else if (this.hoveredTarget.kind === 'door') {
                const door = this.hoveredTarget.obj;
                const stationNum = door.stationNum || door.puzzleId;
                promptText = this.player.keys > 0
                    ? `${this.isTouchDevice ? 'Tap UNLOCK' : '[E] Unlock'} ${door.label} (Keycard)`
                    : `${door.label} — Solve Station #${stationNum}`;
                showLock = this.player.keys <= 0;
                subText = this.player.keys > 0 ? 'Master Keycard Ready' : 'Locked Security Door';
            }

            const boxW = Math.max(280, promptText.length * 9.5 + 36 + (showLock ? 22 : 0));
            const boxH = 52;
            const bx = cx - boxW / 2;
            const by = cy + 32;

            this.ctx.fillStyle = 'rgba(10, 18, 22, 0.84)';
            this.ctx.fillRect(bx, by, boxW, boxH);
            this.ctx.strokeStyle = this.hoveredTarget.kind === 'station' ? '#00ff88' : '#ffd700';
            this.ctx.lineWidth = 2;
            this.ctx.strokeRect(bx, by, boxW, boxH);

            this.ctx.textAlign = 'center';
            this.ctx.fillStyle = '#ffffff';
            this.ctx.font = 'bold 15px Courier New, monospace';
            const textX = showLock ? cx + 11 : cx;
            this.ctx.fillText(promptText, textX, by + 23);
            if (showLock) {
                const textW = this.ctx.measureText(promptText).width;
                this.drawPadlockIcon(textX - textW / 2 - 14, by + 17, '#ffd700');
            }
            this.ctx.fillStyle = '#8ef5c8';
            this.ctx.font = '12px Courier New, monospace';
            this.ctx.fillText(subText, cx, by + 41);
            this.ctx.textAlign = 'left';
        }

        this.renderArenaBanner(cx);

        // Subtle pointer-lock / touch hint at top
        if (!this.mouseLocked && !this.currentPuzzle && !this.gameWon && !this.gameOver) {
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
            const msg = this.isTouchDevice
                ? 'Left Stick: Move  •  Drag Screen: Look Around  •  Tap SOLVE at Stations'
                : 'Click view for Mouse Look  •  WASD Move  •  Arrows Turn  •  E Interact  •  H Controls';
            this.ctx.font = '12px Courier New, monospace';
            const mw = this.ctx.measureText(msg).width + 24;
            this.ctx.fillRect(cx - mw / 2, 12, mw, 26);
            this.ctx.strokeStyle = 'rgba(0, 255, 136, 0.45)';
            this.ctx.lineWidth = 1;
            this.ctx.strokeRect(cx - mw / 2, 12, mw, 26);
            this.ctx.fillStyle = '#a7f3d0';
            this.ctx.textAlign = 'center';
            this.ctx.fillText(msg, cx, 29);
            this.ctx.textAlign = 'left';
        }

        // Classic DOOM screen-melt overlay (inspired by f_wipe.c)
        if (this.wipeActive) {
            const colW = Math.ceil(this.canvas.width / this.wipeCols);
            for (let i = 0; i < this.wipeCols; i++) {
                const offset = Math.max(0, this.wipeOffsets[i]);
                if (offset < this.canvas.height) {
                    const sx = Math.floor((i / this.wipeCols) * this.wipeCanvas.width);
                    const sw = Math.ceil(this.wipeCanvas.width / this.wipeCols);
                    this.ctx.drawImage(
                        this.wipeCanvas,
                        sx, 0, sw, this.wipeCanvas.height,
                        i * colW, offset, colW, this.canvas.height
                    );
                }
            }
        }
    }

    renderNeutralizerViewmodel() {
        const w = this.canvas.width;
        const h = this.canvas.height;
        const scale = Math.min(1.15, Math.max(0.65, w / 950));
        const swayX = Math.cos(this.player.bobPhase * 0.5) * 14 * this.player.bobAmount * scale;
        const swayY = Math.abs(Math.sin(this.player.bobPhase * 0.5)) * 12 * this.player.bobAmount * scale;
        const recoilY = this.neutralizerFlash * 18 * scale;

        const baseX = w / 2 + swayX;
        const baseY = h + 10 + swayY + recoilY;

        this.ctx.save();
        this.ctx.translate(baseX, baseY);
        this.ctx.scale(scale, scale);

        // Energy beam / neutralization flash
        if (this.neutralizerFlash > 0.1) {
            const grad = this.ctx.createRadialGradient(0, -135, 4, 0, -135, 70 * this.neutralizerFlash);
            grad.addColorStop(0, `rgba(224, 242, 254, ${this.neutralizerFlash})`);
            grad.addColorStop(0.4, `rgba(56, 189, 248, ${this.neutralizerFlash * 0.8})`);
            grad.addColorStop(1, 'rgba(0, 255, 136, 0)');
            this.ctx.fillStyle = grad;
            this.ctx.beginPath();
            this.ctx.arc(0, -135, 70 * this.neutralizerFlash, 0, Math.PI * 2);
            this.ctx.fill();
        }

        // Nozzle tip
        this.ctx.fillStyle = '#94a3b8';
        this.ctx.fillRect(-14, -128, 28, 18);
        this.ctx.fillStyle = '#38bdf8';
        this.ctx.fillRect(-8, -132, 16, 8);

        // Main lab sprayer housing
        this.ctx.fillStyle = '#334155';
        this.ctx.fillRect(-34, -110, 68, 110);
        this.ctx.strokeStyle = '#64748b';
        this.ctx.lineWidth = 3;
        this.ctx.strokeRect(-34, -110, 68, 110);

        // Glowing bubbling NaOH reagent chamber
        this.ctx.fillStyle = '#0f172a';
        this.ctx.fillRect(-20, -96, 40, 52);
        this.ctx.fillStyle = this.neutralizerFlash > 0 ? '#7dd3fc' : '#00e5a0';
        this.ctx.fillRect(-16, -86, 32, 38);

        // Reagent label
        this.ctx.fillStyle = '#07151a';
        this.ctx.font = 'bold 11px Courier New, monospace';
        this.ctx.textAlign = 'center';
        this.ctx.fillText('NaOH', 0, -64);

        // Side fins
        this.ctx.fillStyle = '#1e293b';
        this.ctx.fillRect(-46, -70, 12, 60);
        this.ctx.fillRect(34, -70, 12, 60);

        this.ctx.restore();
    }

    // Classic DOOM Status Bar Face (inspired by st_stuff.c)
    renderChemistFace() {
        const faceCanvas = document.getElementById('chemistFace');
        if (!faceCanvas) return;
        const ctx = faceCanvas.getContext('2d');
        const w = faceCanvas.width;
        const h = faceCanvas.height;

        ctx.fillStyle = '#111820';
        ctx.fillRect(0, 0, w, h);

        // White lab coat shoulders
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(8, 44, 40, 12);
        ctx.fillStyle = '#00aa63';
        ctx.fillRect(24, 46, 8, 10); // Green tie

        // Hair (spiky scientist hair!)
        ctx.fillStyle = this.player.health < 40 ? '#475569' : '#6b4423';
        ctx.fillRect(14, 7, 28, 10);
        ctx.fillRect(11, 11, 6, 8);
        ctx.fillRect(39, 11, 6, 8);
        if (this.faceMood === 'ouch') {
            // Singed hair sticking up!
            ctx.fillRect(18, 3, 4, 6);
            ctx.fillRect(26, 2, 4, 6);
            ctx.fillRect(34, 3, 4, 6);
        }

        // Face
        ctx.fillStyle = '#f5cfa0';
        ctx.fillRect(15, 14, 26, 29);

        // Safety goggles frame
        ctx.fillStyle = this.godMode ? '#ffd700' : '#38bdf8';
        ctx.fillRect(14, 19, 13, 10);
        ctx.fillRect(29, 19, 13, 10);
        ctx.fillRect(27, 22, 2, 3);

        // Goggle lenses
        ctx.fillStyle = this.godMode ? '#fef08a' : '#e0f2fe';
        ctx.fillRect(16, 21, 9, 6);
        ctx.fillRect(31, 21, 9, 6);

        // Pupils looking left/center/right
        const px = this.faceLookDir * 2;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(19 + px, 23, 3, 3);
        ctx.fillRect(34 + px, 23, 3, 3);

        // Mouth expression
        ctx.fillStyle = '#1e293b';
        if (this.faceMood === 'grin') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(21, 34, 14, 5);
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 1;
            ctx.strokeRect(21, 34, 14, 5);
        } else if (this.faceMood === 'ouch') {
            ctx.fillRect(24, 33, 8, 7);
        } else if (this.player.health < 45) {
            ctx.fillRect(22, 36, 12, 2);
            ctx.fillRect(21, 38, 2, 2);
            ctx.fillRect(33, 38, 2, 2);
        } else {
            ctx.fillRect(23, 35, 10, 2);
        }
    }

    renderMinimap() {
        // With the secret arena the map is two halves side by side; only draw the half the player is in
        const off = this.mapOffsetX;
        const viewX0 = off && this.isInArena() ? 0 : off;
        const viewW = off ? (viewX0 === 0 ? off : this.MAP_WIDTH - off) : this.MAP_WIDTH;
        const maxDim = Math.max(viewW, this.MAP_HEIGHT);
        const tileSize = Math.max(5, Math.floor(170 / maxDim));
        const mapW = viewW * tileSize;
        const mapH = this.MAP_HEIGHT * tileSize;
        const minimapX = this.canvas.width - mapW - 14 - viewX0 * tileSize;
        const minimapY = 14;

        this.ctx.fillStyle = 'rgba(8, 14, 18, 0.85)';
        const boxX = minimapX + viewX0 * tileSize;
        this.ctx.fillRect(boxX - 4, minimapY - 4, mapW + 8, mapH + 22);
        this.ctx.strokeStyle = '#00ff88';
        this.ctx.lineWidth = 1.5;
        this.ctx.strokeRect(boxX - 4, minimapY - 4, mapW + 8, mapH + 22);
        const inView = mx => mx >= viewX0 && mx < viewX0 + viewW;
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.rect(boxX, minimapY, mapW, mapH);
        this.ctx.clip();

        for (let y = 0; y < this.MAP_HEIGHT; y++) {
            for (let x = viewX0; x < viewX0 + viewW; x++) {
                const tx = minimapX + x * tileSize;
                const ty = minimapY + y * tileSize;
                const cell = this.map[y][x];

                if (cell === 1) {
                    this.ctx.fillStyle = '#475569';
                    this.ctx.fillRect(tx, ty, tileSize, tileSize);
                } else if (cell === 2) {
                    const door = this.doors.find(d => d.mapX === x && d.mapY === y);
                    this.ctx.fillStyle = (door && door.secret && door.locked) ? '#475569'
                        : (door && door.locked) ? '#ef4444' : '#22c55e';
                    this.ctx.fillRect(tx, ty, tileSize, tileSize);
                } else {
                    const fType = (this.floorMap[y] && this.floorMap[y][x]) || 0;
                    this.ctx.fillStyle = fType === 1 ? '#4a3d24'
                        : (fType === 2 || fType === 4 || fType === 5) ? '#475569'
                        : fType === 3 ? '#102c3d' : '#18222c';
                    this.ctx.fillRect(tx, ty, tileSize, tileSize);
                }
            }
        }

        // Puzzle stations
        for (const st of this.puzzleStations) {
            const tx = minimapX + st.mapX * tileSize;
            const ty = minimapY + st.mapY * tileSize;
            this.ctx.fillStyle = st.solved ? '#22c55e' : '#38bdf8';
            const pad = tileSize > 8 ? 2 : 0;
            this.ctx.fillRect(tx + pad, ty + pad, Math.max(4, tileSize - pad * 2), Math.max(4, tileSize - pad * 2));
        }

        // Items
        for (const item of this.items) {
            if (!inView(item.mapX)) continue;
            const ix = minimapX + (item.mapX + 0.5) * tileSize;
            const iy = minimapY + (item.mapY + 0.5) * tileSize;
            this.ctx.fillStyle = item.type === 'health' ? '#f87171' : item.type === 'antioxidant' ? '#fb923c' : '#facc15';
            this.ctx.beginPath();
            this.ctx.arc(ix, iy, 3, 0, Math.PI * 2);
            this.ctx.fill();
        }

        // Gas clouds on minimap
        if (this.arena) {
            for (const g of this.arena.gas) {
                this.ctx.fillStyle = 'rgba(190, 242, 100, 0.55)';
                this.ctx.beginPath();
                this.ctx.arc(minimapX + (g.x / this.TILE_SIZE) * tileSize, minimapY + (g.y / this.TILE_SIZE) * tileSize, tileSize * 0.75, 0, Math.PI * 2);
                this.ctx.fill();
            }
        }

        // Rogue molecules on minimap
        for (const enemy of this.enemies) {
            if (!enemy.alive) continue;
            const ex = minimapX + (enemy.x / this.TILE_SIZE) * tileSize;
            const ey = minimapY + (enemy.y / this.TILE_SIZE) * tileSize;
            this.ctx.fillStyle = '#d946ef';
            this.ctx.beginPath();
            this.ctx.arc(ex, ey, 3, 0, Math.PI * 2);
            this.ctx.fill();
        }

        // Teleporter on minimap
        if (this.teleporter) {
            const tx = minimapX + (this.teleporter.mapX + 0.5) * tileSize;
            const ty = minimapY + (this.teleporter.mapY + 0.5) * tileSize;
            this.ctx.fillStyle = '#a855f7';
            this.ctx.beginPath();
            this.ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
            this.ctx.fill();
        }

        this.ctx.restore();

        // Player dot + facing ray
        const px = minimapX + (this.player.x / this.TILE_SIZE) * tileSize;
        const py = minimapY + (this.player.y / this.TILE_SIZE) * tileSize;

        this.ctx.strokeStyle = '#00ff88';
        this.ctx.lineWidth = 1.5;
        this.ctx.beginPath();
        this.ctx.moveTo(px, py);
        this.ctx.lineTo(px + Math.cos(this.player.angle) * 11, py + Math.sin(this.player.angle) * 11);
        this.ctx.stroke();

        this.ctx.fillStyle = '#00ff88';
        this.ctx.beginPath();
        this.ctx.arc(px, py, 3, 0, Math.PI * 2);
        this.ctx.fill();

        // Legend
        this.ctx.font = '10px Courier New, monospace';
        this.ctx.fillStyle = '#94a3b8';
        this.ctx.fillText(viewX0 === 0 && off ? ARENA_TEXT.minimapLegend : '■ Lab  ■ Door  ■ Quiz', boxX, minimapY + mapH + 14);
    }

    hasLineOfSight(x1, y1, x2, y2) {
        const dist = Math.hypot(x2 - x1, y2 - y1);
        if (dist < this.TILE_SIZE * 0.5) return true;
        const steps = Math.max(8, Math.ceil(dist / 6));
        const sx = (x2 - x1) / steps;
        const sy = (y2 - y1) / steps;

        for (let i = 1; i < steps; i++) {
            const mx = Math.floor((x1 + sx * i) / this.TILE_SIZE);
            const my = Math.floor((y1 + sy * i) / this.TILE_SIZE);
            if (mx < 0 || mx >= this.MAP_WIDTH || my < 0 || my >= this.MAP_HEIGHT) return false;
            const cell = this.map[my][mx];
            if (cell === 1) return false;
            if (cell === 2) {
                const door = this.doors.find(d => d.mapX === mx && d.mapY === my);
                if (door && door.locked) return false;
            }
        }
        return true;
    }

    // ==================== HUD & UI EFFECTS ====================

    updateHUD() {
        const scoreEl = document.getElementById('score');
        if (scoreEl) scoreEl.textContent = this.score;

        const solvedEl = document.getElementById('puzzlesSolved');
        if (solvedEl) solvedEl.textContent = this.puzzlesSolved;

        const totalEl = document.getElementById('puzzlesTotal');
        if (totalEl) totalEl.textContent = this.totalPuzzles;

        const floorEl = document.getElementById('floorDisplay');
        if (floorEl) floorEl.textContent = `${this.currentFloor}/${this.maxFloors}`;

        const keysEl = document.getElementById('keysFound');
        if (keysEl) keysEl.textContent = this.player.keys;

        const timeEl = document.getElementById('gameTime');
        if (timeEl) {
            const minutes = Math.floor(this.gameTime / 60);
            const seconds = this.gameTime % 60;
            timeEl.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }

        const healthText = document.getElementById('healthValue');
        if (healthText) healthText.textContent = `${this.player.health}%`;

        const healthFill = document.getElementById('healthFill');
        if (healthFill) {
            healthFill.style.width = `${(this.player.health / this.player.maxHealth) * 100}%`;
        }
    }

    startFloatingMolecules() {
        const molecules = ['H₂O', 'CO₂', 'NH₃', 'CH₄', 'O₂', 'N₂', 'NaCl', '{{atom}}', '{{beaker}}'];
        setInterval(() => {
            if (this.gameStarted && !this.gameWon && !this.gameOver && Math.random() < 0.25) {
                const container = document.getElementById('floating-molecules');
                if (!container || container.childElementCount > 6) return;
                const el = document.createElement('div');
                el.className = 'floating-molecule';
                LabIcons.set(el, molecules[Math.floor(Math.random() * molecules.length)]);
                el.style.left = `${Math.random() * (window.innerWidth - 60)}px`;
                container.appendChild(el);
                setTimeout(() => el.remove(), 14000);
            }
        }, 3500);
    }

    showChemistryPun() {
        const now = Date.now();
        if (now - this.lastPunTime < 12000) return;
        this.lastPunTime = now;

        const container = document.getElementById('chemistry-puns');
        if (!container) return;

        const pun = this.chemistryPuns[this.currentPunIndex];
        this.currentPunIndex = (this.currentPunIndex + 1) % this.chemistryPuns.length;

        const punEl = document.createElement('div');
        punEl.className = 'chemistry-pun show';
        LabIcons.set(punEl, pun);
        container.appendChild(punEl);

        setTimeout(() => {
            punEl.className = 'chemistry-pun hide';
            setTimeout(() => punEl.remove(), 500);
        }, 4200);
    }

    createConfetti() {
        const colors = ['#00ff88', '#ffd700', '#ff6b6b', '#4ecdc4', '#a78bfa'];
        for (let i = 0; i < 36; i++) {
            setTimeout(() => {
                const piece = document.createElement('div');
                piece.className = 'confetti-piece';
                piece.style.background = colors[i % colors.length];
                piece.style.left = `${Math.random() * window.innerWidth}px`;
                document.body.appendChild(piece);
                setTimeout(() => piece.remove(), 3000);
            }, i * 35);
        }
    }

    createCelebrationFlash() {
        const flash = document.createElement('div');
        flash.className = 'success-celebration';
        document.body.appendChild(flash);
        setTimeout(() => flash.remove(), 900);
    }

    // Small padlock drawn with canvas paths (used in the in-world door prompt).
    drawPadlockIcon(x, y, color) {
        const ctx = this.ctx;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y - 2, 4.5, Math.PI, 0);
        ctx.lineTo(x + 4.5, y + 1);
        ctx.moveTo(x - 4.5, y + 1);
        ctx.lineTo(x - 4.5, y - 2);
        ctx.stroke();
        ctx.fillRect(x - 7, y + 1, 14, 10);
        ctx.fillStyle = 'rgba(10, 18, 22, 0.9)';
        ctx.fillRect(x - 1, y + 4, 2, 4);
        ctx.restore();
    }

    showTemporaryMessage(message, color = '#00ff88') {
        const existing = document.querySelectorAll('.temp-toast');
        existing.forEach(el => el.remove());

        const msgEl = document.createElement('div');
        msgEl.className = 'temp-toast';
        msgEl.style.color = color;
        msgEl.style.borderColor = color;
        LabIcons.set(msgEl, message);
        document.body.appendChild(msgEl);

        setTimeout(() => msgEl.remove(), 2600);
    }

    showWinScreen() {
        if (document.pointerLockElement) {
            document.exitPointerLock();
        }
        this.closePuzzle();
        this.syncTouchControlsVisibility();

        const victoryNotes = [523, 659, 784, 1047, 1319];
        victoryNotes.forEach((note, i) => {
            setTimeout(() => this.playSound(note, 320, 'triangle'), i * 160);
        });
        setTimeout(() => this.createConfetti(), 300);
        setTimeout(() => this.createConfetti(), 900);

        const minutes = Math.floor(this.gameTime / 60);
        const seconds = this.gameTime % 60;
        const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

        let grade = 'A+';
        let gradeIcon = LabIcons.svg('trophy', 'lab-icon-gold');
        if (this.gameTime > 180) { grade = 'A'; gradeIcon = LabIcons.svg('medal', 'lab-icon-gold'); }
        if (this.gameTime > 360) { grade = 'B+'; gradeIcon = LabIcons.svg('medal', 'lab-icon-silver'); }
        if (this.gameTime > 600) { grade = 'B'; gradeIcon = LabIcons.svg('medal', 'lab-icon-bronze'); }
        if (this.player.health < 60) { grade = grade.replace('+', ''); }

        const overlay = document.createElement('div');
        overlay.className = 'end-overlay win-overlay';
        overlay.innerHTML = `
            <h1>${LabIcons.svg('sparkle')} EXPERIMENT COMPLETE! ${LabIcons.svg('sparkle')}</h1>
            <h2>${LabIcons.svg('flask')} You escaped the Chemistry Laboratory!</h2>
            <div class="end-stats">
                <p>${LabIcons.svg('trophy')} Final Score: <span style="color:#ffd700">${this.score}</span> pts</p>
                <p>${LabIcons.svg('timer')} Time: <span style="color:#4ecdc4">${timeStr}</span></p>
                <p>${LabIcons.svg('dna')} Puzzles Solved: <span style="color:#00ff88">${this.puzzlesSolved}/${this.totalPuzzles}</span></p>
                <p>${LabIcons.svg('heart')} Health Remaining: <span style="color:#00ff88">${this.player.health}%</span></p>
                ${this.arena && this.arena.found ? `<p>${LabIcons.svg('biohazard')} Secret Reactor Best: <span style="color:#ff6b6b">Wave ${this.arena.best}</span></p>` : ''}
                <p class="end-grade">${gradeIcon} Grade: <span>${grade}</span> ${gradeIcon}</p>
            </div>
            <button id="restartGame" class="primary-btn">${LabIcons.svg('flask')} Play Again</button>
        `;
        document.body.appendChild(overlay);
        document.getElementById('restartGame').addEventListener('click', () => location.reload());
    }

    showGameOverScreen() {
        if (document.pointerLockElement) {
            document.exitPointerLock();
        }
        this.syncTouchControlsVisibility();
        const overlay = document.createElement('div');
        overlay.className = 'end-overlay gameover-overlay';
        overlay.innerHTML = `
            <h1>${LabIcons.svg('biohazard')} CONTAINMENT BREACH ${LabIcons.svg('biohazard')}</h1>
            <h2>Too many hazardous lab reactions!</h2>
            <div class="end-stats">
                <p>${LabIcons.svg('trophy')} Score: <span style="color:#ffd700">${this.score}</span> pts</p>
                <p>${LabIcons.svg('dna')} Puzzles Solved: <span style="color:#4ecdc4">${this.puzzlesSolved}/${this.totalPuzzles}</span></p>
            </div>
            <button id="retryGame" class="primary-btn">${LabIcons.svg('retry')} Retry Experiment</button>
        `;
        document.body.appendChild(overlay);
        document.getElementById('retryGame').addEventListener('click', () => location.reload());
    }
}

window.addEventListener('load', () => {
    window.doomChemistryGame = new DoomChemistryGame();
});
