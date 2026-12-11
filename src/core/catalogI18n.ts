import type { AppLanguage, ScenarioConfig, TrainingPlaylist } from './types';

export interface ScenarioLocaleCopy {
  name: string;
  subtitle: string;
  description: string;
}

export interface PlaylistLocaleCopy {
  name: string;
  subtitle: string;
  description: string;
  rankHint?: string;
}

const SCENARIO_EN: Record<string, ScenarioLocaleCopy> = {
  // Core 28 scenarios
  'four-target': {
    name: 'Four Targets',
    subtitle: 'Classic 4-sphere speed flicking',
    description:
      'Maintains 4 large static spheres inside a compact 8×4m zone (1.50× standard scale) for rapid mid-range target switching and rhythm clicking. Drill #1 of the 5-item benchmark.',
  },
  'bot-tracking': {
    name: 'Bot Tracking',
    subtitle: 'Smooth ADAD humanoid tracking',
    description:
      'Keep your crosshair locked onto a laterally strafing humanoid bot to measure smooth tracking stability and direction-change reaction.',
  },
  'three-target': {
    name: 'Three Targets',
    subtitle: 'Mid-range 3-sphere precision flicking',
    description:
      '3 precision spheres (0.34× scale, noticeably smaller than Four Targets) across a mid-wide wall, balancing flick speed with clean micro-confirmation.',
  },
  'single-chain': {
    name: 'Single Sphere Chain',
    subtitle: 'Continuous single-point flick rhythm',
    description:
      'Spawns 1 precision sphere at a time across a wide field immediately upon each kill, isolating single-flick path efficiency and overshoot tendency.',
  },
  'reaction-single': {
    name: 'Reaction Single',
    subtitle: 'Random-delay visual reflex flicking',
    description:
      'A standard precision sphere appears after a random 350–1250ms delay with a limited lifetime, measuring visual reaction speed and first-shot confirmation.',
  },
  'two-target': {
    name: 'Two-Target Wide Flick',
    subtitle: 'Wide-angle horizontal flicking',
    description:
      '2 precision spheres alternate across a wide horizontal span to build arm-flick to wrist-micro coordination.',
  },
  'six-target': {
    name: 'Sixshot',
    subtitle: 'Small 6-sphere high-precision clicking',
    description:
      '6 small distant spheres (~1/4.4 the diameter of Four Targets) forcing controlled deceleration and clean fingertip micro-adjustments.',
  },
  'six-target-dynamic': {
    name: 'Sixshot Dynamic',
    subtitle: 'Floating micro-sphere dynamic clicking',
    description:
      '6 small spheres drift and reverse smoothly across the wall to train Pasu-style dynamic click-timing and motion reading.',
  },
  'center-return': {
    name: 'Center Return',
    subtitle: 'Center-anchored spider flicking',
    description:
      'Every peripheral kill spawns the next medium-small sphere (0.41× scale) back at dead center, calibrating flick amplitude and recentering consistency.',
  },
  'three-target-micro': {
    name: 'Three Targets (Micro)',
    subtitle: 'Tight headshot-scale micro cluster',
    description:
      '3 tiny spheres (0.30× scale, ~1/5 of Four Targets) clustered tightly near center for fine sensitivity tuning and wrist stability.',
  },
  'headshot-line': {
    name: 'Headshot Line',
    subtitle: 'Horizontal head-level bot tapping',
    description:
      '4 humanoid bots aligned on the same horizontal plane (headshots only) to ingrain crisp eye-level crosshair placement.',
  },
  'floating-head': {
    name: 'Elevated Micro Flick',
    subtitle: 'Multi-elevation Y-axis head micro',
    description:
      'Simulates Jett/Raze updrafts and elevated rafters with small bouncing spheres at varied heights to strengthen vertical micro-control.',
  },
  'target-switch': {
    name: 'Target Switch',
    subtitle: 'Multi-bot strafe target switching',
    description:
      '3 laterally strafing humanoid bots (120 HP each) active at once — eliminate one and snap-transfer immediately to the next target.',
  },
  'reactive-track': {
    name: 'Reactive Tracking',
    subtitle: 'High-frequency erratic ADAD tracking',
    description:
      'A humanoid bot performs rapid short-interval ADAD direction reversals, testing raw visual reaction without over-predicting.',
  },
  'kinetic-track': {
    name: 'Kinetic Tracking',
    subtitle: 'Variable-speed wide strafes & jumps',
    description:
      'Simulates fast movement abilities, wide swings, and occasional jumps with smooth acceleration between slow and high speeds.',
  },
  'air-orb-track': {
    name: 'Air Orb Tracking',
    subtitle: 'Smooth 3D curved spatial tracking',
    description:
      'A medium floating orb glides along smooth 3D arcs to test synchronized X/Y smoothness and mousepad glide consistency.',
  },
  'wide-swing-strafe': {
    name: 'Wide-Swing Counter-Strafe',
    subtitle: 'WASD movement + counter-strafe taps',
    description:
      'Enables WASD movement and movement firing error — release or counter-strafe to zero horizontal velocity at the exact instant you fire.',
  },
  'adad-duel': {
    name: 'ADAD Strafe Duel',
    subtitle: 'Two-way dynamic ADAD counter-strafe duel',
    description:
      'Move and counter-strafe freely with WASD while your opponent bot also strafes and pauses, recreating mid-range 1v1 rifle duels.',
  },
  'angle-hold': {
    name: 'Angle Hold Reflex',
    subtitle: 'Corner peek timing & micro-correction',
    description:
      'A bot peeks out from behind corner cover (tight jiggle or wide swing) after a random 0.5–1.8s delay to train crosshair offset and first-shot speed.',
  },
  'preaim-peek': {
    name: 'Tactical Map Pre-Aim',
    subtitle: '12 Valorant maps · 30 Attack & Defense routes',
    description:
      'Slice through all 12 official Valorant greybox maps across 30 Attack entry & Defense retake routes (Heaven rafters, sunken pits, 3D ramps, and 1.40m head-glitches) with split H°/V° pre-aim error and Over-Peek warning.',
  },
  'quick-scope': {
    name: 'Quick-Scope Sniper',
    subtitle: 'Scoped Operator flicks on moving bots',
    description:
      'Locks the Operator sniper rifle — right-click quick-scope to eliminate strafing bots using your scoped zoom sensitivity multiplier.',
  },
  'iso-duel-attack': {
    name: 'Iso Ultimate · Entry Peek',
    subtitle: 'Hex duel arena proactive entry',
    description:
      'Recreates the purple hexagonal 1v1 arena: swing out and counter-strafe the instant the energy shields drop to secure the opening pick.',
  },
  'iso-duel-defense': {
    name: 'Iso Ultimate · Defensive Hold',
    subtitle: 'Hex duel arena reactive anti-peek',
    description:
      'Hold between the dual shields in the 1v1 arena as the opponent randomly wide-swings left or right cover, testing pure reflex flicks.',
  },
  'number-focus': {
    name: 'Schulte Number Focus',
    subtitle: '4×4 sequential number shooting grid',
    description:
      '16 numbered tiles (00–15) shuffled on a 3D wall — shoot them in ascending order as fast as possible to warm up peripheral scanning and focus.',
  },
  'micro-horizontal-switch': {
    name: 'Horizontal Head-Line Micro',
    subtitle: 'Ultra-narrow 1°–4° head-level strip',
    description:
      '3 ultra-small spheres confined strictly along a narrow horizontal headshot band to refine wrist and fingertip over/undershoot corrections.',
  },
  'pistol-tap-rhythm': {
    name: 'Pistol Tap Rhythm',
    subtitle: 'Sheriff headshot cadence control',
    description:
      'Locks the Sheriff (headshots only). Pair with a 100–120 BPM metronome to drill a disciplined "flick-settle-confirm-tap" pistol rhythm.',
  },
  'burst-recoil-control': {
    name: 'Burst Recoil Control',
    subtitle: '2–4 round burst pull-down & reset',
    description:
      'Activates tactical rifle recoil curves against 150 HP strafing bots — practice 3–4 bullet burst pull-downs and counter-strafe recoil resets.',
  },
  'jiggle-peek-duel': {
    name: 'Jiggle-Peek Duel',
    subtitle: 'Tight cover-edge counter-strafe taps',
    description:
      'Combines corner cover with WASD movement against rapid peeking bots to master tight shoulder-peeks and instant counter-strafe headshots.',
  },
  'val-entry-dash': {
    name: 'Entry Dash & Slide',
    subtitle: 'Tailwind dash, satchel hop & slide bursts',
    description:
      'Recreates explosive duelist site entries: a 0.18s directional windup cue bursts into a 13.2 m/s lateral dash, satchel arc, or slide brake before settling into a 1.1s micro-strafe duel window.',
  },
  'val-spray-transfer': {
    name: 'Burst & Spray Transfer',
    subtitle: '8°–22° dual 150 HP armored Vandal transfers',
    description:
      'Locks the Vandal with tactical recoil enabled and spawns two 150 HP armored bots within an 8°–22° transfer span — eliminating the second target within 750ms awards a +35 Spray-Transfer Chain bonus.',
  },
  'val-double-swing': {
    name: 'Double-Swing Trade Duel',
    subtitle: 'Staggered 2-man wide & tight corner trade peek',
    description:
      'Two bots swing corner cover with a 0–140ms stagger (one 5.4 m/s wide-swinger paired with a tight edge peeker). Counter-strafe and eliminate the crimson-highlighted primary threat first for a Trade-Priority bonus.',
  },
  'val-audio-hold': {
    name: 'Audio-Cue Peek Width Hold',
    subtitle: '3D stereo sprint swing vs silent tight-slice read',
    description:
      'Plays a 3D stereo cue 0.45s before each left or right corner peek: rapid sprint footsteps signal a fast 5.4 m/s wide swing (1.55m), while a subtle drop tap signals a tight 0.42m edge slice, measuring live pre-aim error.',
  },
  'val-smoke-edge': {
    name: 'Smoke-Edge & One-Way Hold',
    subtitle: '3D smoke-rim peeks & 0.95m one-way head-line taps',
    description:
      'Renders two 3D tactical smoke domes: catch opponents stepping out of the grounded corner smoke rim on the left, and read exposed boots beneath the 0.95m elevated one-way smoke on the right to one-tap true head height.',
  },

  // 12 Aim Lab Classic Tasks
  'al-gridshot': {
    name: 'Gridshot · 4×4 Speed Grid',
    subtitle: 'Classic Aim Lab 4×4 large-orb speed warmup',
    description:
      'Iconic Aim Lab Gridshot: 3 large spheres (~3.82° angular diameter) active on a 4×4 grid with no same-cell respawns to ignite raw hand speed.',
  },
  'al-microshot': {
    name: 'Microshot · Wrist Micro',
    subtitle: 'Aim Lab S-tier tactical wrist micro-flicks',
    description:
      'Center-anchored micro spheres (~0.72°) spawning within a tight 1.2°–3.8° cone to sharpen pixel-level headshot micro-corrections.',
  },
  'al-microflex': {
    name: 'Microflex · Shrinking Micro',
    subtitle: 'Timed shrinking single-sphere micro bursts',
    description:
      'A small sphere spawns nearby and shrinks away within 0.90s, forcing decisive micro-flicks without hesitant over-aiming.',
  },
  'al-spidershot': {
    name: 'Spidershot · Center Return',
    subtitle: 'Wide-wall medium-sphere return flicks',
    description:
      'Alternates between a central anchor orb and wide-angle peripheral spheres (~1.27°) to build clean straight-line arm flicks and recentering.',
  },
  'al-motionshot': {
    name: 'Motionshot · Dynamic Return',
    subtitle: 'Static center anchor → moving outer orb',
    description:
      'Pop the static center orb to spawn a laterally gliding medium sphere (~1.62°), then return to center after each hit.',
  },
  'al-reflexshot': {
    name: 'Reflexshot · Flash Shrink',
    subtitle: '0.72s rapid-shrinking single-orb reflex',
    description:
      'A medium sphere flashes across a wide field and shrinks to vanish in 0.72 seconds, pushing visual trigger speed and snap flicks.',
  },
  'al-decisionshot': {
    name: 'Decisionshot · Color Choice',
    subtitle: 'Cognitive color match + binary snap flick',
    description:
      'Shoot the large red or cyan center cue orb, then snap to the matching-color side orb (~2.58°) — hitting the decoy color deducts points and breaks streak!',
  },
  'al-multishot': {
    name: 'Multishot · Swell & Pop',
    subtitle: 'Wave clearing before targets swell and burst',
    description:
      'Targets spawn in waves and swell from small (~0.69°) to large (~1.83°) — clear the board rhythmically before any sphere pops!',
  },
  'al-switchtrack': {
    name: 'Switchtrack · Orb Switch',
    subtitle: 'Multi-orb HP tracking & snap transfers',
    description:
      '3 medium moving spheres (110 HP each) with live health bars — track smoothly to deplete HP, then snap-switch immediately to the next orb.',
  },
  'al-popcorn': {
    name: 'Popcorn · Gravity Arcs',
    subtitle: 'Parabolic bouncing vertical click-timing',
    description:
      '4 medium-small spheres bounce along true gravity arcs, training apex click-timing and aerial movement trajectory reading.',
  },
  'al-detection': {
    name: 'Detection · Visual Benchmark',
    subtitle: 'Pure human visual reaction time (ms)',
    description:
      'Watch the center and left-click anywhere the instant the large stimulus orb lights up after a 0.8–2.6s random delay (early clicks count as faults).',
  },
  'al-linetrace': {
    name: 'Linetrace · Straight Pathing',
    subtitle: '3D laser-guided straight-line flick pathing',
    description:
      'Draws a 3D laser guide line from your previous kill to each new sphere, training shortest-path straight crosshair travel with minimal arc wobble.',
  },

  // 18 MsLab Extra Scenarios
  'reaction-single-micro': {
    name: 'Reaction Single (Micro)',
    subtitle: 'Smallest ultra-micro random-delay reflex',
    description:
      'Our smallest sphere (0.21× scale, ~0.57° angular diameter) flashes after a 350–1200ms random delay to test extreme angle-holding micro reflexes.',
  },
  'micro-track': {
    name: 'Micro Tracking',
    subtitle: 'Ultra-small narrow-range smooth tracking',
    description:
      'A tiny floating sphere (0.23× scale, ~0.60°) glides and reverses inside a tight window to eliminate wrist jitter and static-friction stutter.',
  },
  'sniper-micro': {
    name: 'Sniper Micro',
    subtitle: 'Scoped Operator fine micro-adjustment',
    description:
      'Locks the Operator against small distant spheres in a compact zone to calibrate fine scoped micro-flicks and zoom multiplier stability.',
  },
  'sniper-flick': {
    name: 'Sniper Wide Flick',
    subtitle: 'Scoped Operator wide-angle flick shots',
    description:
      'Locks the Operator against wide-spawning distant bots to build muscle memory for large scoped flick distances.',
  },
  'sniper-hold': {
    name: 'Sniper Angle Hold',
    subtitle: 'Scoped corner hold & peek reaction',
    description:
      'Hold a tactical corner scoped in with the Operator as opponents jiggle or wide-swing after random delays.',
  },
  'five-window-sniper': {
    name: 'Five-Window Sniper',
    subtitle: '5-window cover wall flash target switching',
    description:
      'Custom 3D 5-window cover wall where bots briefly expose themselves in one of 5 windows, testing scoped peripheral scanning and window-to-window flicks.',
  },
  'anchor-flick': {
    name: 'Anchor Flick',
    subtitle: 'Large-orb center-anchored wide flicks',
    description:
      'Pop the center anchor sphere to spawn a large peripheral target (1.50× scale, ~3.01°), reinforcing clean single-stroke arm flicks and recentering.',
  },
  'anchor-flick-micro': {
    name: 'Anchor Flick (Micro)',
    subtitle: 'Small-orb narrow-angle anchor micro',
    description:
      'Halved spawn area with small 0.34× spheres (~0.78°) around the center anchor to eliminate 1°–3° wrist-end tremor.',
  },
  'moving-headshot': {
    name: 'Moving Headshot Line',
    subtitle: 'Strafing bots headshot-only one-taps',
    description:
      '3 laterally strafing humanoid bots on level ground (headshots only), simulating horizontal head-tracking one-taps.',
  },
  'headshot-360': {
    name: '360° Headshot Ring',
    subtitle: 'Full-surround spatial audio turn & tap',
    description:
      'Bots spawn 360° around you at head level with stereo audio cues and directional edge chevrons, training 90°/180° cm/360° turns into head-line taps.',
  },
  'moving-headshot-360': {
    name: '360° Moving Headshot',
    subtitle: 'Full-surround turn + strafing headshots',
    description:
      'Bots spawn in a 360° ring and strafe tangentially (headshots only), testing big arm turns directly into dynamic micro-tracking.',
  },
  'head-glitch-tap': {
    name: 'Head-Glitch One-Tap',
    subtitle: 'Half-wall cover head-only exposure taps',
    description:
      'Custom 3D half-height cover wall concealing bot torsos so only strafing heads remain exposed, recreating rafters and box head-glitch duels.',
  },
  'omni-track': {
    name: 'Omni 3D Tracking',
    subtitle: '3D variable-speed medium-orb tracking',
    description:
      'A medium orb (0.75× scale, half the diameter of Four Targets) flies variable-speed 3D curves across X, Y, and depth axes.',
  },
  'drop-track': {
    name: 'Drop Tracking',
    subtitle: 'Gravity-accelerated falling orb tracking',
    description:
      'A medium orb (0.75× scale) launches horizontally from high altitude and accelerates downward under gravity, simulating tracking falling aerial agents.',
  },
  'slope-flick': {
    name: 'Slope Elevation Flick',
    subtitle: '3D inclined ramp diagonal headshot flicks',
    description:
      'Custom 3D sloped ramp arena placing bots across diagonal elevation changes (headshots only) to break flat-horizon muscle habits.',
  },
  'micro-dynamic': {
    name: 'Micro Dynamic Clicking',
    subtitle: 'Compact drifting micro-sphere click-timing',
    description:
      '3 small spheres (0.34× scale) drift and reverse inside a compact zone to sharpen click-timing against subtle micro-strafes.',
  },
  'center-flick': {
    name: 'Center Dynamic Flick',
    subtitle: 'Mid-lane gliding single-sphere flicks',
    description:
      'A single precision sphere glides horizontally across mid-screen and respawns on the opposite side on kill, training dynamic wide-flick confirmation.',
  },
  'swing-shoot': {
    name: 'Swing & Shoot',
    subtitle: 'High-tempo wide swing counter-strafe reflex',
    description:
      'Combines WASD movement error with brief timed strafing bot appearances — swing wide, counter-strafe to zero speed, and land the opening shot.',
  },
};

const PLAYLIST_EN: Record<string, PlaylistLocaleCopy> = {
  'pl-comprehensive': {
    name: '5-Drill Benchmark',
    subtitle: '5 Drills · Full Assessment',
    description:
      'Complete Four Targets, Bot Tracking, Three Targets, Single Sphere Chain, and Reaction Single in sequence for an automated sensitivity diagnosis.',
    rankHint: 'All Ranks',
  },
  'pl-warmup': {
    name: '3-Minute Quick Warmup',
    subtitle: '4 Drills · 3 Min',
    description:
      'Fast pre-match routine to warm up wrist and arm mechanics: static flicks → smooth tracking → headshot line → counter-strafe taps.',
    rankHint: 'All Ranks',
  },
  'pl-beginner-start': {
    name: 'First Steps Mouse Control',
    subtitle: '4 Beginner Drills · 3 Min',
    description:
      'Built for FPS newcomers or fresh sensitivity changes: start with large Gridshot and Four Targets spheres, then build straight pathing and smooth tracking.',
    rankHint: 'Beginner / Iron–Bronze',
  },
  'pl-beginner-steady': {
    name: 'Steady Stop & Accuracy First',
    subtitle: '4 Beginner Drills · 3 Min',
    description:
      'Stop panic-flicking! Prioritize 90%+ accuracy before speed — pair with an 85–100 BPM metronome to practice "glide, stop, confirm, click".',
    rankHint: 'Beginner / Iron–Silver',
  },
  'pl-beginner-head': {
    name: 'Head-Level Crosshair Habit',
    subtitle: '3 Beginner Drills · 2.5 Min',
    description:
      'Break floor-aiming habits by keeping horizontal eye-level placement across static headshot lines, wide flicks, and corner holds.',
    rankHint: 'Beginner / Bronze–Silver',
  },
  'pl-inter-rankup': {
    name: 'Silver–Platinum Rank-Up Daily',
    subtitle: '5 Intermediate Drills · 4 Min',
    description:
      'Covers the five core mid-rank fundamentals: anchor flicks, micro clusters, moving headshot line, counter-strafing, and angle holds.',
    rankHint: 'Silver–Platinum',
  },
  'pl-inter-strafe-hold': {
    name: 'Counter-Strafe & Angle Clearing',
    subtitle: '4 Intermediate Drills · 4 Min',
    description:
      'Eliminate run-and-gun habits systematically: wide-swing strafes → corridor pre-aim slicing → jiggle peeks → two-way ADAD duels.',
    rankHint: 'Gold–Diamond',
  },
  'pl-inter-track-smooth': {
    name: 'Tracking Smoothness & Reversals',
    subtitle: '5 Intermediate Drills · 4 Min',
    description:
      'Progress from narrow micro-tracking into smooth humanoid strafes, 3D omni curves, gravity drops, and erratic reactive ADAD.',
    rankHint: 'Gold–Platinum',
  },
  'pl-valorant-daily': {
    name: 'Tactical Shooter Daily Routine',
    subtitle: '4 Tactical Drills · 3 Min',
    description:
      'Compact pre-ranked routine blending horizontal head-line micro, Sheriff tap cadence, burst recoil pull-down, and jiggle-peek duels.',
    rankHint: 'Gold–Ascendant',
  },
  'pl-adv-diamond-immortal': {
    name: 'Diamond–Immortal Headshot Polish',
    subtitle: '5 High-Intensity Drills · 4.5 Min',
    description:
      'High-pressure small-sphere and headshot-only circuit: Sixshot → Head-Glitch → Slope Elevation → Moving Headshot (Strafe) → Swing & Shoot.',
    rankHint: 'Diamond–Immortal',
  },
  'pl-adv-radiant-micro': {
    name: 'Radiant Extreme Micro (Sub-0.8°)',
    subtitle: '5 Micro Drills · 4 Min',
    description:
      'Curated 0.57°–0.78° ultra-small sphere circuit engineered for 1°–3° opening-duel pixel adjustments and zero-tremor stopping power.',
    rankHint: 'Ascendant–Radiant',
  },
  'pl-adv-pro-10min': {
    name: 'Pro Match 10-Minute Activation',
    subtitle: '10 Full-Spectrum Drills · 9 Min',
    description:
      'Complete tournament warmup: Schulte Focus → Gridshot → Sixshot → Microshot → Micro/Reactive Track → Head-Glitch → 360° → Iso Entry → Swing & Shoot.',
    rankHint: 'Immortal–Radiant / Scrim',
  },
  'pl-mslab-360': {
    name: '360° Turns & Off-Angle Headshots',
    subtitle: '4 Advanced Drills · 3 Min',
    description:
      'Combines half-wall head-glitches, sloped elevation ramps, and 360° spatial-audio turn-and-taps for extreme real-match angles.',
    rankHint: 'Platinum–Radiant',
  },
  'pl-aimlab-val': {
    name: 'Aim Lab Tactical Classics',
    subtitle: '5 Classic Tasks · 4 Min',
    description:
      'Ordered after the classic community tactical routine: Gridshot warmup → Sixshot → Microshot → Spidershot → Decisionshot.',
    rankHint: 'AimLab S-Tier',
  },
  'pl-aimlab-6pillar': {
    name: 'Aim Lab 6-Pillar Benchmark',
    subtitle: '6 Pillars · 4.5 Min',
    description:
      'Benchmarks all 6 core pillars in one run: Flicking (Spidershot), Speed (Gridshot), Precision (Microshot), Tracking (Omni), Switching (Switchtrack), Cognition (Decisionshot).',
    rankHint: '6-Pillar Eval',
  },
  'pl-aimlab-dynamic': {
    name: 'Aim Lab Dynamic & Cognition',
    subtitle: '6 Dynamic Tasks · 4.5 Min',
    description:
      'Covers Linetrace pathing, Motionshot dynamic returns, Popcorn gravity arcs, Switchtrack orb transfers, Multishot wave control, and Detection ms reflex.',
    rankHint: 'Dynamic / Reflex',
  },
  'pl-mslab-sniper': {
    name: 'Sniper 5-Way Mastery',
    subtitle: '5 Scoped Drills · 4 Min',
    description:
      'Complete scoped Operator curriculum: Quick-Scope, Sniper Micro, Wide Flick, Corner Hold, and Five-Window target switching.',
    rankHint: 'Operator / AWP',
  },
  'pl-pistol-eco': {
    name: 'Pistol Round & Eco Taps',
    subtitle: '4 Tap Drills · 3 Min',
    description:
      'Sharpens pistol-round and Sheriff eco pacing, shrinking micro-confirmations, moving head-line taps, and dynamic clicking.',
    rankHint: 'Pistol / Guardian',
  },
  'pl-switching': {
    name: 'Multi-Kill Target Switching',
    subtitle: '4 Switching Drills · 3.5 Min',
    description:
      'Builds rapid multi-frag target transfers, rifle burst recoil control, and moving-orb follow-ups for clutch site holds.',
    rankHint: 'Spray / Transfer',
  },
  'pl-reaction': {
    name: 'Pure Reflex & Anti-Peek',
    subtitle: '5 Reflex Drills · 3.5 Min',
    description:
      'Progresses from raw Detection ms baseline into 0.72s Reflexshot, micro reaction spheres, corner holds, and Iso defensive anti-peeks (pair with Flash Dodge!).',
    rankHint: 'Hold / Anti-Flash',
  },
  'pl-iso': {
    name: '1v1 Hex Duel Arena',
    subtitle: '2 Duel Drills · 2 Min',
    description:
      'Practice both proactive shield-drop entry peeks and reactive defensive holds inside the purple hexagonal 1v1 arena.',
    rankHint: '1v1 Arena',
  },
  'pl-numbers': {
    name: 'Cognitive & Peripheral Wake-Up',
    subtitle: '3 Cognitive Drills · 2.5 Min',
    description:
      '4×4 Schulte sequential number grid + Decisionshot color matching + Detection reflex test to wake up focus and peripheral vision.',
    rankHint: 'Focus Wake-Up',
  },
  'pl-preaim-world-tour': {
    name: 'Signature Map Random Pre-Aim Tour',
    subtitle: '6 Signature Routes · Random Threats',
    description:
      'Slices through 6 iconic Valorant map routes with randomized defender spawns, counter-fire threat pressure, and 1-rep quota clears.',
    rankHint: 'Gold–Immortal',
  },
  'pl-mid-control-mastery': {
    name: 'Mid Control & 3-Site Entry Mastery',
    subtitle: '6 Mid & B-Site Routes · Full Clear',
    description:
      'Masters Mid control and multi-site entries across Ascent Mid, Split Mid, Breeze Mid, Sunset Mid, Haven B, and Lotus B.',
    rankHint: 'Platinum–Radiant',
  },
  'pl-valorant-combat-transfer': {
    name: 'Valorant Combat-Transfer 5-Pack',
    subtitle: '5 Combat Drills · 4 Min',
    description:
      'High-transfer match mechanics: Entry Dash & Slide, Burst & Spray Transfer, Double-Swing Trade Duel, Audio-Cue Peek Width Hold, and Smoke-Edge & One-Way Hold.',
    rankHint: 'Diamond–Radiant',
  },
  'pl-eco-to-gunround': {
    name: 'Pistol -> Half-Buy -> Full-Buy Economy Ladder',
    subtitle: '5 Weapon Tiers · 4 Min',
    description:
      'Progresses automatically across Sheriff, Stinger, Guardian, Vandal, and Operator to calibrate recoil, zoom, and first-bullet discipline for every economy round.',
    rankHint: 'All Ranks',
  },
};

/** Copy that a custom drill gets when its author or its imported file leaves the field out. */
const DEFAULT_CUSTOM_COPY_EN: ReadonlyMap<string, string> = new Map([
  ['自定义参数训练', 'Custom Scenario'],
  ['由玩家自定义创建的训练项目。', 'Custom player-created training scenario.'],
  [
    '通过内置项目编辑器创建的专属训练场景，可随时调整尺寸、速度、距离与移动模式。',
    'Custom player-created training scenario.',
  ],
]);

export function localizeScenario(
  scenario: ScenarioConfig,
  lang: AppLanguage | undefined,
): ScenarioConfig {
  if (lang !== 'en-US') return scenario;
  if (!scenario.builtIn) {
    const subtitle = DEFAULT_CUSTOM_COPY_EN.get(scenario.subtitle);
    const description = DEFAULT_CUSTOM_COPY_EN.get(scenario.description);
    if (subtitle === undefined && description === undefined) return scenario;
    return {
      ...scenario,
      subtitle: subtitle ?? scenario.subtitle,
      description: description ?? scenario.description,
    };
  }

  const direct = SCENARIO_EN[scenario.id];
  if (direct) {
    return {
      ...scenario,
      name: direct.name,
      subtitle: direct.subtitle,
      description: direct.description,
    };
  }

  if (scenario.id.endsWith('-strafe')) {
    const baseId = scenario.id.slice(0, -'-strafe'.length);
    const baseCopy = SCENARIO_EN[baseId];
    if (baseCopy) {
      return {
        ...scenario,
        name: `${baseCopy.name} (Strafe)`,
        subtitle: `${baseCopy.subtitle} · Counter-Strafe`,
        description: `Adds free WASD movement and movement firing spread to "${baseCopy.name}" — counter-strafe to zero horizontal speed at the instant you fire.`,
      };
    }
  }

  return scenario;
}

export function localizeScenarioName(
  scenarioId: string,
  fallbackName: string,
  lang: AppLanguage | undefined,
): string {
  if (lang !== 'en-US') return fallbackName;
  const direct = SCENARIO_EN[scenarioId];
  if (direct) return direct.name;
  if (scenarioId.endsWith('-strafe')) {
    const baseCopy = SCENARIO_EN[scenarioId.slice(0, -'-strafe'.length)];
    if (baseCopy) return `${baseCopy.name} (Strafe)`;
  }
  return fallbackName;
}

export function localizePlaylist(
  playlist: TrainingPlaylist,
  lang: AppLanguage | undefined,
): TrainingPlaylist {
  if (lang !== 'en-US' || !playlist.builtIn) return playlist;
  const copy = PLAYLIST_EN[playlist.id];
  if (!copy) return playlist;
  return {
    ...playlist,
    name: copy.name,
    subtitle: copy.subtitle,
    description: copy.description,
    ...(copy.rankHint ? { rankHint: copy.rankHint } : {}),
  };
}
