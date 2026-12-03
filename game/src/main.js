// Game version, shown in the menu footer and used by the smoke test.
export const GAME_VERSION = '1.0.0';

// Bootstrap for Apex Drift Racing: wires input, audio, HUD, renderer and the
// race together, runs the frame loop, and stages deterministic screenshot
// states (?shot=menu | race | finish) for the entry's screenshots.

import { TRACK_DEFS } from './tracks.js';
import { CARS } from './cars.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import { Renderer } from './render.js';

Game.setRoster(CARS);

const canvas = document.getElementById('game');
const input = new Input();
const audio = new SoundEngine();
const hud = new Hud();
const renderer = new Renderer(canvas);

let game = new Game(TRACK_DEFS[0], CARS[0], hud, audio, input, renderer);
window.__game = { game, hud, input, audio, renderer, ready: false };

function rebuild(trackIdx, carIdx) {
  game = new Game(TRACK_DEFS[trackIdx], CARS[carIdx], hud, audio, input, renderer);
  window.__game.game = game;
}

hud.buildMenu(TRACK_DEFS, CARS, (trackIdx, carIdx) => {
  rebuild(trackIdx, carIdx);
  audio.ensure();
  game.startRace();
});

document.getElementById('btn-again').addEventListener('click', () => {
  audio.ensure();
  game.startRace();
});
document.getElementById('btn-menu').addEventListener('click', () => {
  const sel = hud.selection;
  rebuild(sel.track, sel.car);
  game.toMenu();
});
document.getElementById('btn-resume').addEventListener('click', () => game.togglePause());
document.getElementById('btn-quit').addEventListener('click', () => {
  const sel = hud.selection;
  rebuild(sel.track, sel.car);
  game.toMenu();
});
document.getElementById('mute-btn').addEventListener('click', () => toggleMute());
input.onFirstGesture = () => audio.ensure();

function toggleMute() {
  audio.ensure();
  audio.setMuted(!audio.muted);
  document.getElementById('mute-btn').textContent = audio.muted ? 'Sound: Off' : 'Sound: On';
}

// Screenshot staging (?shot=menu|race|finish): deterministic states so the
// entry's screenshots are real renders of this code.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const shotTrack = Math.min(2, Math.max(0, parseInt(params.get('track') || '1', 10)));
if (shot === 'race') {
  hud.selection = { track: shotTrack, car: 0 };
  rebuild(shotTrack, 0);
  game.setupRaceShot();
} else if (shot === 'finish') {
  hud.selection = { track: shotTrack, car: 0 };
  rebuild(shotTrack, 0);
  game.setupFinishShot();
} else {
  game.toMenu();
}

// Frame loop: fixed clamp so a backgrounded tab cannot jump the race.
let last = performance.now();
let frames = 0;
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
    if (game.state === 'race' || game.state === 'countdown' || game.state === 'paused') {
      game.togglePause();
    }
  }
  if (input.wasPressed('KeyM')) toggleMute();
  if (input.wasPressed('Enter') && game.state === 'menu') {
    const sel = hud.selection;
    rebuild(sel.track, sel.car);
    audio.ensure();
    game.startRace();
  }
  game.update(dt);
  renderer.draw(game);
  if (game.state === 'race' || game.state === 'countdown') hud.updateRace(game);
  input.endFrame();
  frames++;
  if (frames === 3) window.__game.ready = true;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
