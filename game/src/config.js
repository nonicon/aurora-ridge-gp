// Aurora Ridge GP — configuration: the circuit, the cars, the race rules.
// Every number here is a design decision, not a magic constant copied from
// anywhere: the track is an original layout, the cars an original roster.
export const GAME_TITLE = 'Aurora Ridge GP';
export const TRACK_NAME = 'Aurora Ridge Circuit';
export const TRACK_LENGTH_KM = 4.2;

export const RACE_LAPS = 3;
export const CAR_COUNT = 6;

// World units are roughly metres. The circuit is a closed loop of about
// 4,200 units, drawn on a canvas that follows the player car.
export const TRACK_HALF_WIDTH = 46;
export const TRACK_SAMPLES_PER_SEGMENT = 80;

// Control points of the circuit centreline, in world coordinates (x right,
// y down). The start/finish straight runs along the top edge, then the
// circuit dives through the Ember Esses, a hairpin, and a fast sweeper.
export const CONTROL_POINTS = [
  [0, -520],
  [380, -500],
  [640, -380],
  [720, -120],
  [560, 60],
  [700, 260],
  [520, 420],
  [180, 460],
  [-40, 380],
  [-260, 480],
  [-520, 380],
  [-640, 120],
  [-560, -180],
  [-380, -380],
  [-180, -480],
];

// The six cars on the grid. The player drives the crimson Aurora; the five
// rivals each have their own colour, silhouette accent and driving style.
export const CARS = [
  { name: 'You', team: 'Aurora Works', color: '#e63946', dark: '#8f1d27', accent: '#ffffff', number: 7, skill: 1.0, aggression: 0.55, player: true },
  { name: 'Vex', team: 'Tide Racing', color: '#2ec4b6', dark: '#177e76', accent: '#0b2e2b', number: 12, skill: 0.97, aggression: 0.7, player: false },
  { name: 'Mara', team: 'Solstice GP', color: '#f4a259', dark: '#a86a1e', accent: '#3a2405', number: 23, skill: 0.95, aggression: 0.6, player: false },
  { name: 'Juno', team: 'Violet Line', color: '#7b61ff', dark: '#4530a8', accent: '#ffffff', number: 31, skill: 0.93, aggression: 0.75, player: false },
  { name: 'Kip', team: 'Fern Motorsport', color: '#8ac926', dark: '#557a12', accent: '#1d2f05', number: 44, skill: 0.9, aggression: 0.5, player: false },
  { name: 'Onyx', team: 'Night Shift', color: '#2b2d42', dark: '#14152a', accent: '#ffd166', number: 88, skill: 0.98, aggression: 0.85, player: false },
];

// Named corners, shown on the minimap legend and the results screen.
export const CORNER_NAMES = [
  { at: 0.02, name: 'Start Straight' },
  { at: 0.16, name: 'Ember Esses' },
  { at: 0.38, name: 'Cascade Curve' },
  { at: 0.55, name: 'Sunset Hairpin' },
  { at: 0.78, name: 'Ridgeline Sweeper' },
  { at: 0.92, name: 'Aurora Bend' },
];

// Arcade handling numbers, tuned by driving the game, not by formula.
export const PHYSICS = {
  accel: 30,          // units / s^2 at full throttle
  brake: 46,          // units / s^2
  reverseAccel: 16,
  maxSpeed: 58,       // about 209 km/h on the speedometer
  maxReverse: 14,
  offTrackMaxSpeed: 26,
  offTrackDrag: 1.6,
  drag: 0.35,         // quadratic-ish drag coefficient (per speed unit)
  rollingDrag: 1.1,
  steerRate: 2.6,     // rad / s at full lock, low speed
  steerAtSpeed: 1.15, // rad / s at full lock, top speed
  maxLatAccel: 20,     // lateral grip: how hard the car can turn (units / s^2)
  grip: 8.0,          // how fast lateral slip is scrubbed off (on track)
  offTrackGrip: 4.5,
  driftGrip: 2.6,     // grip while the handbrake is held or sliding hard
  driftSteerBoost: 1.35,
  wallBounce: 0.82,   // speed kept after scraping the wall
  carRadius: 11,
};

export const COUNTDOWN_SECONDS = 3;
export const FIXED_STEP = 1 / 60;
