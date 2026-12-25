/** Films the picture and the sound while something plays, and turns them into a video file. */
const KINDS = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
type Done = (b: Blob | null, ext: string) => void;
export class Clip {
  private rec: MediaRecorder | null = null;
  private film: MediaStream | null = null;
  private keep = false;
  private from = Infinity;
  private done: Done | null = null;
  private limit = 0;
  static kind(): string {
    return typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream
      ? ''
      : (KINDS.find((k) => MediaRecorder.isTypeSupported(k)) ?? '');
  }
  /** Busy with a clip, from the button press until it ends. */
  get on(): boolean {
    return this.done !== null;
  }
  /** The camera is running. Whatever is being filmed should wait on its first picture until then. */
  get rolling(): boolean {
    return performance.now() > this.from;
  }
  /** Starts filming. `done` gets the finished video, or null if it was abandoned or the browser gave up. */
  start(canvas: HTMLCanvasElement, sound: MediaStream | null, done: Done): boolean {
    // Firefox waits for ever when the format promises sound and there is none.
    const mimeType = sound ? Clip.kind() : Clip.kind().replace(/,(opus|mp4a[.\d]*)$/, '');
    if (!mimeType || this.on) return false;
    this.keep = false;
    this.from = Infinity;
    try {
      const film = (this.film = canvas.captureStream(60)),
        all = new MediaStream([...film.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])]),
        o = { mimeType, videoBitsPerSecond: 8e6, audioBitsPerSecond: 160e3 };
      // Waking the video encoder takes seconds the first time, and the picture stands still meanwhile: do that in a take nobody sees.
      const test = new MediaRecorder(all, o);
      this.rec = test;
      test.onstart = () => test.stop();
      test.onstop = () => {
        if (this.rec !== test) return;
        const r = (this.rec = new MediaRecorder(all, o)),
          bits: Blob[] = [];
        r.onstart = () => {
          this.from = performance.now() + 400;
        };
        r.ondataavailable = (e) => {
          if (e.data.size) bits.push(e.data);
        };
        r.onstop = () => this.finish(this.keep && bits.length ? new Blob(bits, { type: mimeType.split(';')[0] }) : null, mimeType);
        r.start(500);
      };
      this.done = done;
      test.start(100);
      this.limit = window.setTimeout(() => {
        if (this.on && this.from === Infinity) this.stop(false);
      }, 9000);
      return true;
    } catch {
      this.film?.getTracks().forEach((t) => t.stop());
      this.rec = this.done = null;
      return false;
    }
  }
  /** The first call decides; the file itself may take a moment longer to be ready. */
  stop(keep: boolean): void {
    if (!this.rec) return;
    const r = this.rec,
      live = this.from < Infinity;
    this.rec = null;
    this.keep = keep;
    if (r.state !== 'inactive') r.stop();
    if (!live) this.finish(null, '');
  }
  private finish(b: Blob | null, kind: string): void {
    const d = this.done;
    this.done = null;
    clearTimeout(this.limit);
    this.film?.getTracks().forEach((t) => t.stop());
    d?.(b, kind.includes('mp4') ? 'mp4' : 'webm');
  }
}
