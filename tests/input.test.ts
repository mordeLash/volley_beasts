import { test } from 'node:test';
import assert from 'node:assert/strict';
type Pad = { index: number; id: string; connected: boolean; axes: number[]; buttons: { pressed: boolean; value: number }[] };
const pad: Pad = {
  index: 0,
  id: 'Xbox',
  connected: true,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
};
Object.assign(globalThis, { addEventListener: () => {} });
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
const { toCourt, toScreen } = await import('../src/core/math.ts');
const { Input, MAP, loadBinds, resetBinds } = await import('../src/input/input.ts');
const press = (i: number, on = true): void => {
  pad.buttons[i] = { pressed: on, value: +on };
};
const dev = { kind: 'pad', index: 0 } as const;

test('default buttons reach the game', () => {
  const inp = new Input();
  press(2);
  assert.equal(inp.read(dev).hit, true);
  assert.equal(inp.read(dev).jump, false);
  press(2, false);
  pad.axes[0] = 1;
  assert.ok(inp.read(dev).mx > 0.99);
  pad.axes[0] = 0.1;
  assert.equal(inp.read(dev).mx, 0);
  pad.axes[0] = 0;
  press(6);
  let i = inp.read(dev);
  assert.deepEqual([i.callL, i.callR, i.special, i.dive, i.twin], [true, false, false, false, true]);
  press(6, false);
  press(7);
  i = inp.read(dev);
  assert.deepEqual([i.callL, i.callR, i.special, i.dive], [false, true, false, false]);
  press(7, false);
});
test('buttons saved before there were calls keep working, and the triggers now call', () => {
  const old = structuredClone(MAP) as unknown as { pad: Record<string, number[]>; keys: Record<string, string[]>[] };
  for (const m of [old.pad, ...old.keys]) {
    delete m.callL;
    delete m.callR;
  }
  Object.assign(old.pad, { jump: [2], hit: [0], dive: [7], special: [6, 4] });
  old.keys[0].hit = ['KeyQ'];
  loadBinds(old as never);
  assert.deepEqual([MAP.pad.callL, MAP.pad.callR, MAP.pad.jump, MAP.pad.hit], [[6], [7], [2], [0]]);
  assert.deepEqual([MAP.pad.special, MAP.pad.dive], [[4], [5]]);
  assert.deepEqual([MAP.keys[0].callL, MAP.keys[0].hit], [['KeyQ'], ['KeyF']]);
  resetBinds();
});
test('rebinding swaps with the action that had the button, and ignores the press that opened it', () => {
  const inp = new Input();
  let done = 0;
  press(0);
  inp.rebind(dev, 'hit', () => done++);
  inp.poll(0);
  assert.equal(done, 0);
  press(0, false);
  inp.poll(0.1);
  press(0);
  inp.poll(0.2);
  assert.equal(done, 1);
  assert.deepEqual(MAP.pad.hit, [0]);
  assert.deepEqual(MAP.pad.jump, [2]);
  assert.equal(inp.read(dev).hit, true);
  assert.equal(inp.read(dev).jump, false);
  assert.equal(inp.takeNav().length, 0);
  press(0, false);
  resetBinds();
  assert.deepEqual(MAP.pad.hit, [2]);
});
test('broken saved bindings are ignored', () => {
  loadBinds({ pad: { jump: [3] } } as never);
  assert.deepEqual(MAP.pad.jump, [0]);
  loadBinds(null);
  assert.deepEqual(MAP.pad.jump, [0]);
});

test('a controller the browser does not know still works: buttons, D-pad hat and right stick', () => {
  const raw = {
      index: 0,
      id: 'USB Gamepad (Vendor: 0079 Product: 0006)',
      connected: true,
      mapping: '',
      axes: [0, 0, 0, -1, -1, 0, 0, 0, 0, 1.2857],
      buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })),
    },
    was = navigator.getGamepads;
  navigator.getGamepads = () => [raw] as never;
  const inp = new Input(),
    hold = (i: number, on = true): void => {
      raw.buttons[i] = { pressed: on, value: +on };
    };
  let r = inp.read(dev);
  assert.deepEqual([r.mx, r.mz, r.ax, r.az], [0, 0, 0, 0]);
  hold(1);
  inp.poll(1);
  r = inp.read(dev);
  assert.equal(r.jump, true);
  assert.equal(r.hit, false);
  assert.equal(inp.takeNav()[0].nav, 'ok');
  hold(1, false);
  hold(0);
  assert.equal(inp.read(dev).hit, true);
  hold(0, false);
  inp.poll(2);
  for (const [hat, x, z] of [
    [-1, 0, -1],
    [-0.4286, 1, 0],
    [0.1429, 0, 1],
    [0.7143, -1, 0],
    [-0.7143, 1, -1],
  ]) {
    raw.axes[9] = hat;
    r = inp.read(dev);
    assert.deepEqual([Math.sign(r.mx), Math.sign(r.mz)], [x, z], 'hat ' + hat);
  }
  raw.axes[9] = 0;
  assert.equal(inp.read(dev).mx, 0);
  raw.axes[5] = 1;
  assert.ok(inp.read(dev).az > 0.99);
  navigator.getGamepads = was;
});
test('button pictures match the controller in your hands', () => {
  const inp = new Input(),
    was = pad.id,
    of = (id: string): string => {
      pad.id = id;
      return inp.family(dev);
    };
  assert.equal(of('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), 'xbox');
  assert.equal(of('Xbox 360 Controller (XInput STANDARD GAMEPAD)'), 'xbox');
  assert.equal(of('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps');
  assert.equal(of('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps');
  assert.equal(of('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), 'switch');
  pad.id = was;
});

test('behind the court, up on either stick is towards the net and right is right', () => {
  const inp = new Input();
  for (const s of [-1, 1] as const) {
    pad.axes = [0, -1, 1, 0];
    let i = inp.read(dev, s);
    assert.ok(i.mx * -s > 0.99 && Math.abs(i.mz) < 0.01, 'up runs to the net');
    // Facing the net, a player's right is +z on the left half and -z on the right half, as in the partner calls.
    assert.ok(i.az * -s > 0.99 && Math.abs(i.ax) < 0.01, 'right aims right');
    pad.axes = [0, 0, 0, 0];
    i = inp.read(dev, s);
    assert.ok(Math.hypot(i.mx, i.mz) === 0);
    // What the stick says and what the arrows show are the same turn, there and back.
    const c = toCourt(0.6, -0.3, s),
      p = toScreen(c.x, c.z, s);
    assert.ok(Math.abs(p.x - 0.6) < 1e-9 && Math.abs(p.z + 0.3) < 1e-9);
  }
  pad.axes = [1, 0, 0, 0];
  assert.ok(inp.read(dev).mx > 0.99, 'the side view is untouched');
  pad.axes = [0, 0, 0, 0];
});
