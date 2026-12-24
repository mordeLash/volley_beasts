import { World } from './sim/world.ts';
import { DT } from './sim/constants.ts';
import { Input } from './input/input.ts';
import { View } from './render/view.ts';

const q = new URLSearchParams(location.search), capture = q.has('capture');
const canvas = document.querySelector<HTMLCanvasElement>('#game')!, hud = document.querySelector<HTMLElement>('#ui')!;
const input = new Input(), view = new View(canvas);
let world = new World({ chars: [['capybara', 'platypus'], ['penguin', 'panda']], humans: q.has('demo') ? [-1, -1, -1, -1] : [0, -1, -1, -1], difficulty: 'normal', seed: +(q.get('seed') ?? 7), assist: true });
const fit = (): void => view.resize(innerWidth, innerHeight); addEventListener('resize', fit); fit();
let acc = 0, last = 0;
function advance(dt: number): void {
  acc += dt; let n = 0;
  while (acc >= DT && n++ < 12) { world.step([input.read(input.last)]); input.endFrame(); acc -= DT; }
  world.events.length = 0;
  view.frame(world, acc / DT, dt); hud.textContent = `${world.score[0]} : ${world.score[1]}`;
}
if (!capture) requestAnimationFrame(function loop(t) { input.poll(t / 1000); input.takeNav(); advance(Math.min(0.05, (t - last) / 1000)); last = t; requestAnimationFrame(loop); });
// Hook used by the screenshot and timelapse tools: steps the game by an exact amount.
Object.assign(window, { __cap: { advance, get world() { return world; } } });
