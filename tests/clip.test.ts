import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Clip } from '../src/clip.ts';

const later = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** A recorder that takes its time over everything, as Firefox does. */
class SlowRecorder {
  static made: SlowRecorder[] = [];
  static isTypeSupported = (k: string): boolean => k.includes('webm');
  state = 'inactive';
  mimeType: string;
  onstart?: () => void;
  onstop?: () => void;
  ondataavailable?: (e: { data: Blob }) => void;
  constructor(_: unknown, o: { mimeType: string }) {
    this.mimeType = o.mimeType;
    SlowRecorder.made.push(this);
  }
  start(): void {
    this.state = 'recording';
    setTimeout(() => this.onstart?.(), 15);
  }
  stop(): void {
    this.state = 'inactive';
    setTimeout(() => {
      this.ondataavailable?.({ data: new Blob(['x']) });
      this.onstop?.();
    }, 40);
  }
}
const track = {
    stop(): void {
      /* nothing to stop */
    },
  },
  stream = { getVideoTracks: () => [track], getAudioTracks: () => [track], getTracks: () => [track] };
Object.assign(globalThis, {
  window: globalThis,
  MediaRecorder: SlowRecorder,
  MediaStream: class {},
  HTMLCanvasElement: class {
    captureStream(): unknown {
      return stream;
    }
  },
});
const canvas = { captureStream: () => stream } as unknown as HTMLCanvasElement;
const film = (sound: boolean, end: (c: Clip) => Promise<void>): Promise<{ b: Blob | null; calls: number }> =>
  new Promise((ok) => {
    const c = new Clip();
    let calls = 0,
      got: Blob | null = null;
    assert.ok(
      c.start(canvas, sound ? (stream as unknown as MediaStream) : null, (b) => {
        calls++;
        got = b;
      }),
    );
    void end(c)
      .then(() => later(120))
      .then(() => {
        assert.equal(c.on, false);
        ok({ b: got, calls });
      });
  });

test('a finished clip is kept, even if it is told to stop again while the file is being made', async () => {
  const r = await film(true, async (c) => {
    while (!c.rolling) await later(10);
    c.stop(true);
    await later(5);
    c.stop(false);
    c.stop(false);
  });
  assert.equal(r.calls, 1);
  assert.ok(r.b && r.b.size > 0);
});
test('a clip that is given up is not saved, before or after the camera is running', async () => {
  const early = await film(true, async (c) => {
      await later(5);
      c.stop(false);
    }),
    late = await film(true, async (c) => {
      while (!c.rolling) await later(10);
      c.stop(false);
    });
  assert.deepEqual([early.b, early.calls, late.b, late.calls], [null, 1, null, 1]);
});
test('the format only promises sound when there is some', async () => {
  SlowRecorder.made = [];
  await film(false, async (c) => {
    await later(5);
    c.stop(false);
  });
  assert.ok(!SlowRecorder.made[0].mimeType.includes('opus'));
  SlowRecorder.made = [];
  await film(true, async (c) => {
    await later(5);
    c.stop(false);
  });
  assert.ok(SlowRecorder.made[0].mimeType.includes('opus'));
});
