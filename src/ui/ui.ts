import type { Medal } from '../medals.ts';
import type { World, GameEvent } from '../sim/world.ts';
import { DRILL_NAMES, type DrillId } from '../sim/drills.ts';
import type { Player } from '../sim/player.ts';
import { clamp } from '../core/math.ts';
import { COURT } from '../sim/constants.ts';
import { CHARS, CHAR_IDS, statBars } from '../sim/characters.ts';
import { ACTIONS, MAP, type Action, type Device, type Family, type Input } from '../input/input.ts';
import type { View } from '../render/view.ts';
import { SLOT_COLORS } from '../render/view.ts';
import type { Round } from '../tour.ts';

const GLYPH: Record<Family, Record<Action | 'start' | 'move' | 'aim' | 'ok' | 'back' | 'alt', string>> = {
  xbox: {
    jump: 'A|a',
    touch: 'B|b',
    hit: 'X|x',
    set: 'Y|y',
    dive: 'RB',
    special: 'LB',
    callL: 'LT',
    callR: 'RT',
    start: '☰',
    move: 'LS',
    aim: 'LS',
    ok: 'A|a',
    back: 'B|b',
    alt: 'Y|y',
  },
  ps: {
    jump: '✕|x',
    touch: '○|b',
    hit: '□|b',
    set: '△|a',
    dive: 'R1',
    special: 'L1',
    callL: 'L2',
    callR: 'R2',
    start: 'OPT',
    move: 'LS',
    aim: 'LS',
    ok: '✕|x',
    back: '○|b',
    alt: '△|a',
  },
  switch: {
    jump: 'B|b',
    touch: 'A|a',
    hit: 'Y|y',
    set: 'X|x',
    dive: 'R',
    special: 'L',
    callL: 'ZL',
    callR: 'ZR',
    start: '+',
    move: 'LS',
    aim: 'LS',
    ok: 'B|b',
    back: 'A|a',
    alt: 'X|x',
  },
  kb1: {
    jump: 'Space|key',
    touch: 'K|key',
    hit: 'J|key',
    set: 'L|key',
    dive: 'Shift|key',
    special: 'E|key',
    callL: 'Q|key',
    callR: 'R|key',
    start: 'Esc|key',
    move: 'WASD|key',
    aim: 'WASD|key',
    ok: 'Enter|key',
    back: 'K|key',
    alt: 'L|key',
  },
  kb2: {
    jump: 'Num 0|key',
    touch: 'Num 2|key',
    hit: 'Num 1|key',
    set: 'Num 3|key',
    dive: 'Num 5|key',
    special: 'Num 4|key',
    callL: 'Num 7|key',
    callR: 'Num 9|key',
    start: 'Esc|key',
    move: 'Arrows|key',
    aim: 'Arrows|key',
    ok: 'Num 0|key',
    back: 'Num 2|key',
    alt: 'Num 3|key',
  },
};
const PADS: Record<'xbox' | 'ps' | 'switch', Record<number, string>> = {
  xbox: { 0: 'A|a', 1: 'B|b', 2: 'X|x', 3: 'Y|y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 10: 'L3', 11: 'R3' },
  ps: { 0: '✕|x', 1: '○|b', 2: '□|b', 3: '△|a', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 10: 'L3', 11: 'R3' },
  switch: { 0: 'B|b', 1: 'A|a', 2: 'Y|y', 3: 'X|x', 4: 'L', 5: 'R', 6: 'ZL', 7: 'ZR', 10: 'L3', 11: 'R3' },
};
const keyName = (c: string): string =>
  c
    .replace(/^Key|^Digit/, '')
    .replace(/^Numpad(?=.)/, 'Num ')
    .replace(/^(Shift|Control)Right/, 'R $1')
    .replace(/Left$|Right$/, '')
    .replace('Control', 'Ctrl');
/** The picture of a button. Actions follow the player's own bindings; the rest are fixed. */
export const glyph = (f: Family, a: keyof (typeof GLYPH)['xbox']): string => {
  // On a controller the button that sends a partner left also turns the stick into the aim.
  if (a === 'aim' && f !== 'kb1' && f !== 'kb2') return `${glyph(f, 'callL')} + ${glyph(f, 'move')}`;
  const act = ACTIONS.includes(a as Action),
    kb = f === 'kb1' || f === 'kb2',
    s = !act
      ? GLYPH[f][a]
      : kb
        ? keyName(MAP.keys[f === 'kb1' ? 0 : 1][a as Action][0]) + '|key'
        : (PADS[f][MAP.pad[a as Action][0]] ?? '?'),
    [t, c = ''] = s.split('|');
  return `<span class="g ${c}">${t}</span>`;
};
export interface MenuItem {
  label: string;
  value?: () => string;
  act?: () => void;
  change?: (d: number) => void;
}
export interface Seat {
  dev: Device;
  team: 0 | 1;
  pick: number;
  locked: boolean;
}

const el = (cls: string, html = ''): HTMLElement => {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  return d;
};
const CALLS = {
  line: 'Line!',
  angle: 'Angle!',
  cut: 'Cut!',
  tip: 'Tip!',
  free: 'No block!',
  left: 'Go left!',
  right: 'Go right!',
  middle: 'Stay middle!',
};
/** Metres a second, as people say it. */
export const kmh = (v: number): string => `${Math.round(v * 3.6)} km/h`;
const WHY: Record<string, [string, string]> = {
  kill: ['KILL!', ''],
  ace: ['ACE!', 'untouched serve'],
  block: ['BLOCKED!', 'stuffed straight back'],
  joust: ['JOUST!', 'won the battle at the net'],
  out: ['OUT!', 'landed past the line'],
  net: ['NET!', 'did not make it over'],
  tool: ['TOOL!', 'off the block and out'],
  tip: ['TIP!', 'just over the hands'],
  dump: ['DUMP!', 'sneaky second touch'],
  fault: ['FAULT!', 'service error'],
  antenna: ['ANTENNA!', 'touched the antenna'],
  floor: ['DROPPED!', 'nobody got there'],
};

export class UI {
  root: HTMLElement;
  input: Input;
  private screen: HTMLElement | null = null;
  private items: MenuItem[] = [];
  private sel = 0;
  private hud: HTMLElement | null = null;
  private hint: HTMLElement | null = null;
  private hintKey = '';
  private tags: HTMLElement[] = [];
  private hypes: HTMLElement[] = [];
  private lastScore = '';
  private annE: HTMLElement | null = null;
  hints = true;
  onMove: () => void = () => {};
  private coachE: HTMLElement | null = null;
  constructor(root: HTMLElement, input: Input) {
    this.root = root;
    this.input = input;
  }
  clear(): void {
    this.screen?.remove();
    this.screen = null;
    this.items = [];
  }
  show(cls: string, html: string): HTMLElement {
    this.clear();
    this.screen = el('scr ' + cls, html);
    this.root.append(this.screen);
    return this.screen;
  }

  // ---- generic menus, usable with a controller, keyboard or mouse
  menu(cls: string, head: string, items: MenuItem[], foot = '', sel = 0): void {
    this.root.querySelector('.vsc')?.remove();
    const s = this.show(
        cls,
        `${head}<div class="menu${items.length > 7 ? ' long' : ''}"></div>${foot ? `<div class="foot">${foot}</div>` : ''}`,
      ),
      m = s.querySelector('.menu')!;
    this.items = items;
    this.sel = sel;
    items.forEach((it, i) => {
      const b = document.createElement('button');
      b.className = 'it';
      b.onmouseenter = () => {
        if (this.sel !== i) {
          this.sel = i;
          this.onMove();
          this.paint();
        }
      };
      b.onclick = (e) => {
        if (it.change) it.change(e.offsetX < b.offsetWidth * 0.6 && e.detail ? 1 : 1);
        else it.act?.();
        this.paint();
      };
      m.append(b);
    });
    this.paint();
  }
  private paint(): void {
    this.screen?.querySelectorAll('.it').forEach((b, i) => {
      const it = this.items[i];
      if (!it) return;
      b.classList.toggle('on', i === this.sel);
      b.innerHTML = `<span>${it.label}</span>${it.value ? `<span class="v">${it.value()}</span>` : ''}`;
    });
  }
  nav(n: string): boolean {
    if (!this.items.length) return false;
    const it = this.items[this.sel],
      L = this.items.length;
    if (n === 'up' || n === 'down') {
      this.sel = (this.sel + (n === 'up' ? L - 1 : 1)) % L;
      this.onMove();
      this.paint();
      return true;
    }
    if ((n === 'left' || n === 'right') && it.change) {
      it.change(n === 'left' ? -1 : 1);
      this.onMove();
      this.paint();
      return true;
    }
    if ((n === 'left' || n === 'right') && this.screen?.classList.contains('two')) {
      // Two columns: across to the entry beside this one.
      this.sel = (this.sel + Math.ceil(L / 2)) % L;
      this.onMove();
      this.paint();
      return true;
    }
    if (n === 'ok') {
      if (it.act) it.act();
      else it.change?.(1);
      this.paint();
      return true;
    }
    return false;
  }
  /** The back button runs the menu's last entry when that entry is a way out. */
  back(): void {
    const it = this.items[this.items.length - 1];
    if (it?.act && /Back|menu/.test(it.label)) it.act();
    else this.items[0]?.label === 'Resume' && this.items[0].act?.();
  }
  fam(): Family {
    return this.input.family(this.input.last);
  }
  g(a: keyof (typeof GLYPH)['xbox']): string {
    return glyph(this.fam(), a);
  }

  title(): void {
    this.show(
      'ttl',
      `<div class="logo big">Beach<b>Beasts</b></div><div class="tag go pulse">Press ${this.g('ok')} to play</div><div class="foot">Controller or keyboard. Up to four players.</div>`,
    );
  }

  // ---- character select: the animals themselves are 3D; these are the cards under them
  select(seats: Seat[], partner: number | null, msg: string, styles: string[]): void {
    const badge = (i: number): string =>
      seats
        .map((s, k) =>
          s.pick === i
            ? `<span class="${s.locked ? 'lk' : ''}" style="background:${SLOT_COLORS[k]}">P${k + 1}${s.locked ? ' ✓' : ''}${seats.length > 1 ? (s.team ? ' ▶' : ' ◀') : ''}</span>`
            : '',
        )
        .join('') + (partner === i ? '<span style="background:#5a76ad">Partner</span>' : '');
    const html = `<div class="top"><div class="h big">Pick your beast</div><p>${msg}</p></div><div class="cards">${CHAR_IDS.map((id, i) => {
      const c = CHARS[id],
        on = seats.some((s) => s.pick === i && !s.locked) || partner === i;
      return `<div class="card ${on ? 'on' : ''}" data-i="${i}"><div class="bdg">${badge(i)}</div><div class="nm big">${c.name}<small>${c.title}</small></div><div class="fit">▲ ${styles[i]} ▼</div><div class="st">${statBars(
        c,
      )
        .map(([n, v]) => `<span>${n}</span><i><b style="width:${Math.round(Math.min(10, v) * 10)}%"></b></i>`)
        .join('')}</div><p><em>${c.special}:</em> ${c.specialText}</p></div>`;
    }).join('')}</div>`;
    if (this.screen?.dataset.k === 'sel') this.screen.innerHTML = html;
    else {
      this.show('', html);
      this.screen!.dataset.k = 'sel';
    }
  }
  cardAt(e: MouseEvent): number {
    const c = (e.target as HTMLElement).closest?.('.card') as HTMLElement | null;
    return c ? +c.dataset.i! : -1;
  }

  lesson(w: World, dev: Device, solo = false): void {
    const f = this.input.family(dev),
      g = (a: Action): string => glyph(f, a),
      st = glyph(f, 'aim'),
      id = w.cfg.drill!,
      sp = (n: number): string =>
        '<span class="pips" style="font-size:1.3em">' +
        '★'.repeat(Math.min(n, w.drill!.need)) +
        '</span><span style="opacity:.25;font-size:1.3em">' +
        '★'.repeat(Math.max(0, w.drill!.need - n)) +
        '</span>';
    const T: Record<DrillId, string> = {
      pass: `Run to the ring where the ball will land. Press ${g('touch')} as it drops to your arms. Pressing late, just before contact, is a perfect pass.`,
      set: `Get under the ball and press ${g('set')}. ${st} picks where along the net it goes; push towards the net for a quick, low set.`,
      spike: `Watch the pink ring close. When it meets the inner ring and turns green, ${g('jump')} jump, then ${g('hit')} at the top. ${st} aims while you are in the air.`,
      shots: `Beat the blocker: jump, then ${g('touch')} tips over the hands and ${g('dive')} rolls a looping shot. Aim forward to poke a tip deep.`,
      dump: `Nobody expects it: send the second touch straight over. Jump with ${g('jump')} when the ring turns green, then ${g('touch')} at the top.`,
      fake: `Jump as if to spike the second touch, then ${g('set')} in the air. In a match the blocker jumps with you, and your partner has a clear net.`,
      serve: `Toss with ${g('hit')} jump serve, ${g('set')} jump float, ${g('jump')} float or ${g('touch')} underhand. Press again as the ball reaches your hand. ${st} aims.`,
      block: `Line up with the hitter and <strong>hold</strong> ${g('jump')} to bend your knees. <strong>Let go</strong> to jump, just after they do. In the air ${glyph(f, 'move')} slides your hands; push towards the net to reach over it. ${g('callL')} ${g('callR')} send your partner left or right, both together to the middle.`,
      joust: `The set is right on the net and a rival jumps with you. Jump, ${g('hit')} into their hands, then hammer any hit button to shove the ball down on their side.`,
      castles: '',
      dive: `Too far to run? Press ${g('dive')} and dive for it. Pip slides the furthest.`,
    };
    const more = w.drillOk > w.drill!.need ? ` <span class="pips">×${w.drillOk}</span>` : '',
      out = solo ? `<br><small>Practise as long as you like. ${glyph(f, 'start')} to pick another skill.</small>` : '';
    this.coach(`${DRILL_NAMES[id]} ${sp(w.drillOk)}${more}`, T[id] + out);
  }
  /** Sandcastles: the clock, the score and the multiplier, where a match has its scoreboard. */
  siege(w: World, best = 0): void {
    const s = w.siege!,
      H = this.hud;
    if (!H) return;
    let e = H.querySelector<HTMLElement>('.sgb');
    if (!e) {
      e = el('sgb big', '<span class="c"></span><b></b><i></i><u></u>');
      H.append(e);
      this.passed = false;
      this.boxT = 0;
    }
    const c = Math.ceil(s.clock),
      [a, b, m, u] = [...e.children] as HTMLElement[];
    u.textContent = best > s.score ? `best ${best}` : '';
    if (best && s.score > best && !this.passed) {
      this.passed = true;
      this.announce('New best!', '', 'gold low');
    }
    a.textContent = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`;
    e.classList.toggle('last', c <= 10 && c > 0);
    if (b.textContent !== '' + s.score) {
      b.textContent = '' + s.score;
      b.className = '';
      void b.offsetWidth;
      b.className = 'bump';
    }
    m.textContent = s.mult > 1 ? '×' + s.mult : '';
    m.className = 'm' + s.mult;
    e.classList.toggle('one', s.mult === 1);
  }
  /** Lets a player choose their own buttons, one action at a time. */
  buttons(dev: Device, back: () => void, saved: () => void, reset: () => void): void {
    const f = this.input.family(dev),
      T: Record<Action, string> = {
        jump: 'Jump and block',
        hit: 'Spike and jump serve',
        touch: 'Pass, tip and dump',
        set: 'Set and fake set',
        dive: 'Dive and roll shot',
        special: 'Special (hold)',
        callL: dev.kind === 'pad' ? 'Aim (hold). Blocking: partner left' : 'Blocking: partner left',
        callR: 'Blocking: partner right',
      };
    this.menu(
      'dim',
      `<div class="h big">${dev.kind === 'pad' ? 'Controller buttons' : dev.set ? 'Keys, player 2' : 'Keys, player 1'}</div>`,
      [
        ...ACTIONS.map((a) => ({
          label: T[a],
          value: () => (this.input.waiting === a ? 'Press one…' : glyph(f, a)),
          act: () => {
            this.input.rebind(dev, a, () => {
              saved();
              this.paint();
            });
          },
        })),
        {
          label: 'Back to defaults',
          act: () => {
            reset();
            this.paint();
          },
        },
        { label: 'Back', act: back },
      ],
      'Choose an action, then press the button you want for it',
    );
  }
  controls(back: () => void, change?: () => void): void {
    const f = this.fam(),
      g = (a: Action): string => glyph(f, a),
      kb = f === 'kb1' || f === 'kb2',
      r = (k: string, t: string): string => `<span>${k}</span><span>${t}</span>`;
    this.menu(
      'dim',
      `<div class="h big">Controls</div><div class="panel"><div class="ctl"><h3>On the sand</h3>${r(glyph(f, 'move'), kb ? 'Move. After you press a hit, these aim it' : 'Move, also while you hit')}${kb ? '' : r(glyph(f, 'aim'), 'Hold to aim. It stays set for a moment after you let go')}${r(g('touch'), 'Pass or dig')}${r(g('set'), 'Set. Aim to the net for a quick one')}${r(g('hit'), 'Send it over the net')}${r(g('jump'), 'Jump. To block, hold it at the net and let go')}${r(g('dive'), 'Dive')}
    <h3>In the air</h3>${r(g('hit'), 'Spike. Your aim picks the corner')}${r(g('touch'), 'Tip, or dump on the second touch')}${r(g('dive'), 'Roll shot over the block')}${r(g('set'), 'Fake the spike and set')}${r('Block + stick', 'Move your hands, or press over the net')}${r(g('callL') + ' ' + g('callR'), 'Blocking: send your partner left or right, both for middle')}${r('Joust', 'Both on the ball at the net: hammer any hit button')}${r(`Hold ${g('special')}`, 'Special move when the hype bar is full')}
    <h3>Serving</h3>${r(g('hit'), 'Jump serve: fast topspin')}${r(g('set'), 'Jump float: wobbles')}${r(g('jump'), 'Standing float')}${r(g('touch'), 'Underhand sky ball')}<span style="grid-column:1/-1">Press once to toss, then again as the ball meets your hand.</span></div></div>`,
      [...(change ? [{ label: 'Change buttons', act: change }] : []), { label: 'Back', act: back }],
    );
    (this.screen!.querySelector('.menu') as HTMLElement).style.cssText = 'flex-direction:row;margin-top:1em;min-width:0';
  }

  private queue: string[] = [];
  /** A medal slides in at the side; several wait their turn. */
  medal(m: Medal, note: string): void {
    this.queue.push(`<i>★</i><div><b class="big">${m.name}</b><small>${note}</small></div>`);
    if (this.queue.length === 1) this.nextMedal();
  }
  private nextMedal(): void {
    const e = el('medal', this.queue[0]);
    this.root.append(e);
    setTimeout(() => {
      e.remove();
      this.queue.shift();
      if (this.queue.length) this.nextMedal();
    }, 3400);
  }
  medals(all: Medal[], have: Set<string>, star: number, life: [string, string][], back: () => void): void {
    const n = have.size;
    this.menu(
      'dim',
      `<div class="h big">Medals</div><div class="tag" style="margin-top:-.5em">${n} of ${all.length}${n < star ? ` &nbsp;·&nbsp; ${star - n} more for the Superstar outfit` : ''}</div>${life.length ? `<div class="life">${life.map(([k, v]) => `<span><b>${v}</b>${k}</span>`).join('')}</div>` : ''}<div class="panel medals">${all.map((m) => `<div class="${have.has(m.id) ? 'got' : ''}"><i>★</i><p><b>${m.name}</b><small>${m.how}</small></p></div>`).join('')}</div>`,
      [{ label: 'Back', act: back }],
    );
  }

  /** The tour map: four stops on a string, the next one lit. */
  tour(name: string, T: Round[], at: number, items: MenuItem[], sub = ''): void {
    const r = T[at],
      dots = T.map(
        (t, i) =>
          `<div class="stop ${i < at ? 'done' : i === at ? 'now' : ''}"><i>${i < at ? '★' : i + 1}</i><b>${t.place}</b><small>${t.round}</small></div>`,
      ).join('<u></u>');
    this.menu(
      'dim lite',
      `<div class="h big" style="font-size:3.6em">${name}</div>${sub ? `<div class="tag" style="margin-top:-.3em">${sub}</div>` : `<div class="stops">${dots}</div>`}<div class="panel vs"><small>${r.round}${sub ? ` &nbsp;·&nbsp; ${r.place}` : ''} &nbsp;·&nbsp; first to ${r.points}${r.wind ? ` &nbsp;·&nbsp; ${r.wind > 5 ? 'strong wind' : 'breeze'}` : ''}${r.ball ? ` &nbsp;·&nbsp; ${r.ball === 'beach' ? 'beach ball' : 'coconut'}` : ''}</small><div class="big">${r.team}</div><p><b>${r.names[0]}</b> the ${CHARS[r.chars[0]].id} &nbsp;and&nbsp; <b>${r.names[1]}</b> the ${CHARS[r.chars[1]].id}</p><p><em>“${r.line}”</em></p></div>`,
      items,
    );
  }

  /** Who is playing whom, shown while they walk on. */
  versus(w: World, top: string, sub: string): void {
    this.root.querySelector('.vsc')?.remove();
    const side = (t: number): string =>
      w.players
        .filter((p) => p.team === t)
        .map((p) => `<div><b class="big">${p.c.name}</b><small>${p.c.title}</small></div>`)
        .join('');
    const e = el(
      'vsc',
      `<div class="l">${side(0)}</div><div class="big mid"><small>${top}</small>VS${sub ? `<small>${sub}</small>` : ''}</div><div class="r">${side(1)}</div>`,
    );
    this.root.append(e);
    setTimeout(() => e.remove(), 2300);
  }
  // ---- match HUD
  startHud(w: World): void {
    this.endHud();
    const nm = (t: number): string =>
      w.players
        .filter((p) => p.team === t)
        .map((p) => p.c.name)
        .join(' & ');
    this.hud = el(
      '',
      `<div class="sb big"><div class="t0"><span class="srv"></span><span>${nm(0)}</span><span class="pips"></span></div><div class="n t">0</div><div class="n u">0</div><div class="t1"><span class="srv"></span><span>${nm(1)}</span><span class="pips"></span></div></div>${w.cfg.wind && !w.cfg.indoor && !w.drill ? '<div class="wind"><i>➤</i><span></span></div>' : ''}`,
    );
    this.root.prepend(this.hud);
    this.lastScore = '';
    if (w.drill) (this.hud.querySelector('.sb') as HTMLElement).style.display = 'none';
    const hs = w.players.filter((p) => p.human >= 0);
    hs.forEach((p) => {
      const h = el(
          'hype',
          `<div class="row"><span class="big">${p.c.name}</span><span style="color:${SLOT_COLORS[p.human]}">P${p.human + 1}</span></div><div class="bar"><i></i></div><small></small>`,
        ),
        left = p.team === 0,
        k = hs.filter((q) => q.team === p.team && q.id < p.id).length;
      h.style[left ? 'left' : 'right'] = '1.1em';
      if (k) h.style.bottom = '6.6em';
      h.dataset.h = '' + p.human;
      if (w.drill) h.style.display = 'none';
      this.hud!.append(h);
      this.hypes.push(h);
      const t = el('tagp', `P${p.human + 1}`);
      t.style.background = SLOT_COLORS[p.human];
      t.dataset.h = '' + p.human;
      this.hud!.append(t);
      this.tags.push(t);
    });
    this.hint = el('hint');
    this.hint.style.display = 'none';
    this.hud.append(this.hint);
    this.hintKey = '';
  }
  endHud(): void {
    this.boxes = [];
    this.boxT = 0;
    this.hud?.remove();
    this.hud = null;
    this.tugE = null;
    this.hint = null;
    this.tags = [];
    this.hypes = [];
    this.coachE = null;
    this.annE?.remove();
    this.root.querySelectorAll('.pop').forEach((p) => p.remove());
  }
  private prevPts = [0, 0];
  /** The tug-of-war bar while two rivals push the ball at each other. */
  private tugE: HTMLElement | null = null;
  private tug(w: World, H: HTMLElement, devs: Device[]): void {
    const j = w.joust;
    if (!j || !this.tugE) {
      if (this.tugE) {
        this.tugE.remove();
        this.tugE = null;
      }
      if (!j) return;
      const me = [j.a, j.b].map((i) => w.players[i]).filter((p) => p.human >= 0);
      this.tugE = el(
        'tug' + (w.players[j.a].team ? ' flip' : ''),
        `<div class="big">${me.length ? 'Push!' : 'Joust!'}</div><div class="bar"><i></i><b></b></div>${me.length ? `<div class="how">Hammer ${me.map((p) => glyph(this.input.family(devs[p.human]), 'hit')).join(' ')}</div>` : ''}`,
      );
      H.append(this.tugE);
    }
    const k = 50 + j.push * 50;
    (this.tugE.querySelector('i') as HTMLElement).style.width = k + '%';
    (this.tugE.querySelector('b') as HTMLElement).style.left = k + '%';
  }
  frame(w: World, view: View, devs: Device[]): void {
    const H = this.hud;
    if (!H) return;
    const key = `${w.score}|${w.sets}|${w.serving}|${w.matchPoint()}|${w.decided()}|${w.phase === 'over'}|${w.players[0].side}|${view.behind}`;
    const we = H.querySelector<HTMLElement>('.wind');
    if (we) {
      const s = Math.hypot(w.wind.x, w.wind.z),
        d = view.onScreen(w.wind.x, w.wind.z);
      (we.firstElementChild as HTMLElement).style.transform =
        `rotate(${Math.atan2(d.z * 0.55, d.x).toFixed(2)}rad) scale(${(0.7 + s * 0.09).toFixed(2)})`;
      const tx = `${s.toFixed(1)} m/s`;
      if (we.lastElementChild!.textContent !== tx) we.lastElementChild!.textContent = tx;
    }
    this.count(w, H);
    // Never hide the play: the scoreboard and the special meters fade while the ball or a beast passes behind them.
    if (this.boxT-- <= 0) {
      this.boxT = 45;
      this.boxes = [H.querySelector<HTMLElement>(w.siege ? '.sgb' : '.sb')!, ...this.hypes]
        .filter((e) => e)
        .map((e) => ({ e, r: e.getBoundingClientRect() }));
    }
    if (w.phase === 'rally') {
      const on = [view.project(w.ball.p), ...w.players.map((p) => view.project({ x: p.p.x, y: p.p.y + 0.15, z: p.p.z }))];
      for (const { e, r } of this.boxes)
        e.classList.toggle(
          'dim',
          on.some((q) => q.x > r.left - 14 && q.x < r.right + 14 && q.y > r.top - 14 && q.y < r.bottom + 14),
        );
    } else for (const { e } of this.boxes) e.classList.remove('dim');
    this.tug(w, H, devs);
    if (key !== this.lastScore) {
      this.lastScore = key;
      const n = H.querySelectorAll<HTMLElement>('.sb .n'),
        pt = w.matchPoint();
      [0, 1].forEach((t) => {
        if (n[t].textContent !== '' + w.score[t]) {
          n[t].textContent = '' + w.score[t];
          if (w.score[t] > this.prevPts[t]) {
            n[t].classList.remove('bump');
            void n[t].offsetWidth;
            n[t].classList.add('bump');
          }
        }
        this.prevPts[t] = w.score[t];
      });
      H.querySelector('.sb')!.classList.toggle('flip', w.players[0].side * (view.behind || -1) < 0);
      H.querySelectorAll('.srv').forEach((s, t) => s.classList.toggle('on', w.serving === t));
      H.querySelectorAll('.pips').forEach((s, t) => {
        s.textContent = '★'.repeat(w.sets[t]);
      });
      H.querySelector('.mp')?.remove();
      if (pt >= 0 && w.phase !== 'over' && !w.cfg.drill) H.append(el('mp big', w.decided() >= 0 ? 'Match!' : 'Match point'));
    }
    for (const h of this.hypes) {
      const p = w.players.find((q) => q.human === +h.dataset.h!);
      if (!p) continue;
      const nm = h.querySelector('.big')!;
      if (nm.textContent !== p.c.name) {
        nm.textContent = p.c.name;
        h.classList.remove('full');
        h.querySelector('small')!.innerHTML = '';
      }
      (h.querySelector('i') as HTMLElement).style.width = p.hype + '%';
      const full = p.hype >= 100;
      if (h.classList.contains('full') !== full) {
        h.classList.toggle('full', full);
        h.querySelector('small')!.innerHTML = full
          ? `Hold ${glyph(this.input.family(devs[p.human]), 'special')} + hit: ${p.c.special}`
          : '';
      }
    }
    for (const t of this.tags) {
      const p = w.players.find((r) => r.human === +t.dataset.h!);
      if (!p) continue;
      const q = view.project({ x: p.p.x, y: p.p.y + p.c.height + 0.32, z: p.p.z });
      t.style.left = q.x + 'px';
      t.style.top = q.y + 'px';
      t.style.visibility = p.joust ? 'hidden' : '';
    }
    this.hintFor(w, devs);
  }
  /** Long rallies get a counter that grows with every touch. */
  private count(w: World, H: HTMLElement): void {
    const n = !w.drill && (w.phase === 'rally' || (w.phase === 'point' && w.pt < 1.4)) && w.rally >= 8 ? w.rally : 0;
    if (n === this.counted) return;
    this.counted = n;
    if (!n) {
      this.countE?.remove();
      this.countE = null;
      return;
    }
    if (!this.countE?.isConnected) {
      this.countE = el('rly big');
      H.append(this.countE);
    }
    const e = this.countE;
    e.innerHTML = `<b>${n}</b> touches`;
    e.style.fontSize = Math.min(2.6, 1.5 + (n - 8) * 0.09) + 'em';
    e.classList.toggle('hot', n >= 15);
    e.classList.remove('bump');
    void e.offsetWidth;
    e.classList.add('bump');
  }
  private speed = 0;
  private passed = false;
  private boxes: { e: HTMLElement; r: DOMRect }[] = [];
  private boxT = 0;
  private counted = 0;
  private countE: HTMLElement | null = null;
  private hintFor(w: World, devs: Device[]): void {
    const h = this.hint;
    if (!h) return;
    const hs = w.players.filter((p) => p.human >= 0);
    let k = '',
      p: Player | undefined = hs[0];
    if (this.hints && hs.length === 1 && p && (!w.drill || w.siege)) {
      if (p.state === 'serve') k = p.serve ? (p.serve.done ? '' : 'swing') : 'serve';
      else if (w.phase === 'rally') {
        const mine = w.toPlay === p.team,
          me = w.chaser[p.team] === p.id,
          n = w.lastTeam === p.team ? w.touches : 0;
        if (p.state === 'load') k = 'load';
        else if (p.state === 'air') k = p.joust ? 'joust' : p.intent === 'block' ? 'blk' : w.canTouch(p) ? 'air' : '';
        else if (mine && me) k = n === 0 ? 'pass' : n === 1 ? 'set' : 'att';
        else if (!mine && Math.abs(p.p.x) < 2.6) k = 'def';
        else if (mine && n >= 1) k = 'wait';
      }
    } else p = undefined;
    const f = p ? this.input.family(devs[p.human]) : 'xbox';
    if (k + f === this.hintKey) return;
    this.hintKey = k + f;
    const g = (a: Action, t: string): string => `<span>${glyph(f, a)} ${t}</span>`;
    const partner = `<span>${glyph(f, 'callL')} ${glyph(f, 'callR')} Partner left, right, both: middle</span>`;
    const aim = f === 'kb1' || f === 'kb2' ? '' : `<span>${glyph(f, 'aim')} Aim</span>`;
    const T: Record<string, string> = {
      serve: g('hit', 'Jump serve') + g('set', 'Jump float') + g('jump', 'Float') + g('touch', 'Underhand'),
      swing: g('hit', 'Hit it at the top!') + aim,
      pass: g('touch', 'Pass') + g('dive', 'Dive'),
      set: g('set', 'Set') + g('jump', 'Jump, then dump or fake'),
      att: g('jump', 'Jump when the rings meet') + aim,
      air: aim + g('hit', 'Spike') + g('touch', 'Tip') + g('dive', 'Roll shot') + g('set', 'Fake set'),
      load: g('jump', 'Let go to jump!') + partner,
      def: g('jump', 'Hold, let go to block') + g('dive', 'Dive') + partner,
      joust: g('hit', 'Hammer it!'),
      blk: '<span>Stick moves your hands</span>' + partner,
      wait: '<span>Get ready to attack</span>',
    };
    h.innerHTML = T[k] ?? '';
    h.style.display = T[k] ? '' : 'none';
  }
  /** Anime speed lines closing in on the ball. */
  rush(view: View, p: { x: number; y: number; z: number }, col: string): void {
    const q = view.project(p),
      d = el('rush');
    d.style.setProperty('--x', q.x + 'px');
    d.style.setProperty('--y', q.y + 'px');
    d.style.setProperty('--c', col);
    this.root.prepend(d);
    setTimeout(() => d.remove(), 420);
  }
  /** `rec`: the clip is being saved now (true), or could be (false). */
  replay(on: boolean, name = 'Replay', rec?: boolean): void {
    this.root.querySelectorAll('.rp,.rpk').forEach((e) => e.remove());
    if (on && rec !== undefined)
      this.root.append(
        el('rpk foot', rec ? 'Getting the camera ready' : `${this.g('special')} save as a video &nbsp; ${this.g('jump')} back`),
      );
    this.root.classList.toggle('inrp', on);
    if (on) {
      this.annE?.remove();
      this.root.append(el('rp big', `<span></span>${name}`));
    }
  }
  photo(on: boolean, dev?: Device): void {
    this.root.querySelectorAll('.ph,.phs,.flash').forEach((e) => e.remove());
    this.root.classList.toggle('inph', on);
    if (!on || !dev) return;
    const f = this.input.family(dev),
      kb = dev.kind === 'kb';
    this.root.append(
      el(
        'ph foot',
        `${kb ? '<b>W A S D</b> turn &nbsp; <b>Arrows</b> move' : '<b>Left stick</b> turn &nbsp; <b>Right stick</b> move'} &nbsp; ${glyph(f, 'dive')} ${glyph(f, 'special')} zoom &nbsp; ${this.g('ok')} save picture &nbsp; ${this.g('back')} done`,
      ),
    );
  }
  filming(): void {
    const e = this.root.querySelector('.rpk'),
      t = 'Filming: let it play to the end';
    if (e && e.textContent !== t) e.textContent = t;
  }
  flash(text: string, low = false): void {
    if (!low) {
      const d = el('flash');
      this.root.append(d);
      setTimeout(() => d.remove(), 400);
    }
    this.root.querySelector('.phs')?.remove();
    const m = el(low ? 'phs big low' : 'phs big', text);
    this.root.append(m);
    setTimeout(() => m.remove(), 1600);
  }
  announce(text: string, sub = '', cls = ''): void {
    this.annE?.remove();
    const a = el('ann big ' + cls, `${text}${sub ? `<small>${sub}</small>` : ''}`);
    this.annE = a;
    this.root.append(a);
    setTimeout(() => a.remove(), cls.includes('low') ? 2650 : 1750);
  }
  pop(view: View, p: { x: number; y: number; z: number }, text: string, cls = ''): void {
    const q = view.project(p),
      d = el('pop big ' + cls, text);
    d.style.left = q.x + 'px';
    d.style.top = q.y - 26 + 'px';
    this.root.append(d);
    setTimeout(() => d.remove(), 850);
  }
  coach(title: string, text: string): void {
    if (!this.hud) return;
    if (!this.coachE) {
      this.coachE = el('coach panel');
      this.hud.append(this.coachE);
    }
    const h = `<b>${title}</b><br>${text}`;
    if (this.coachE.innerHTML !== h) this.coachE.innerHTML = h;
  }

  onEvent(e: GameEvent, w: World, view: View): void {
    if (e.t === 'contact') {
      this.speed = e.kind === 'spike' || e.kind === 'serve' ? e.speed : 0;
      const p = w.players[e.player],
        up = { x: e.p.x, y: e.p.y + 0.3, z: e.p.z };
      if (e.special)
        this.pop(
          view,
          up,
          (p.c.id !== 'penguin' || e.kind === 'dig'
            ? p.c.special
            : e.kind === 'spike'
              ? 'Icy Spike'
              : e.kind === 'serve'
                ? 'Icy Serve'
                : 'Ice Cold') + '!',
          'sp',
        );
      else if (p.human >= 0) {
        const late = e.kind === 'serve';
        this.pop(
          view,
          up,
          (e.grade === 'perfect' ? 'Perfect!' : e.grade === 'good' ? 'Good' : e.grade === 'ok' ? 'OK' : late ? 'Mistimed' : 'Shank') +
            (e.why && this.hints
              ? `<small>${{ early: 'a little early', late: 'a little late', far: 'get closer', deep: 'step back' }[e.why]}</small>`
              : ''),
          e.grade,
        );
      }
      if (e.note)
        this.pop(
          view,
          { x: p.p.x, y: p.p.y + p.c.height + 0.55, z: p.p.z },
          e.note === 'pancake' ? 'Pancake!' : e.note === 'overhand' ? 'Overhand dig!' : 'Perfect play!',
          'sp',
        );
      if (e.kind === 'jumpset') this.pop(view, { x: p.p.x, y: p.p.y + p.c.height + 0.9, z: p.p.z }, 'Fake!', 'sp');
    } else if (e.t === 'crash') this.pop(view, { x: e.p.x, y: e.p.y + 1, z: e.p.z }, '+' + e.pts, e.pts > 5 ? 'perfect' : 'good');
    else if (e.t === 'wave') this.announce('All flat!', 'a new beach, 8 more seconds', 'gold');
    else if (e.t === 'drill') this.announce(['Nice!', 'Great!', 'Lovely!', 'Yes!'][(Math.random() * 4) | 0], '', 'gold');
    else if (e.t === 'read') {
      const p = w.players[e.player];
      this.pop(view, { x: p.p.x, y: p.p.y + p.c.height + 0.55, z: p.p.z }, 'Saw that coming!', 'poor');
    } else if (e.t === 'call') {
      const p = w.players[e.player],
        d = view.onScreen(e.x, e.z);
      this.pop(
        view,
        { x: p.p.x, y: p.p.y + p.c.height + 0.5, z: p.p.z },
        CALLS[e.shot] +
          (e.shot === 'middle'
            ? ''
            : ` <i style="transform:rotate(${Math.round(Math.atan2(d.z, d.x) * 57.3)}deg)"><svg viewBox="0 0 24 24"><path d="M2.5 8.6h9V2.8L22 12l-10.500 9.200v-5.800h-9z"/></svg></i>`),
        'call',
      );
    } else if (e.t === 'block') this.pop(view, e.p, e.edge > 0.25 ? 'Off the edge!' : 'Block!', 'good');
    else if (e.t === 'point' && !w.drill) {
      const [a, b] = WHY[e.why],
        who = w.players[e.player];
      const mine = who && who.team === e.team;
      const fast = this.speed && (e.why === 'kill' || e.why === 'ace') ? kmh(this.speed) : b;
      this.announce(
        a,
        mine ? `${who.c.name}${fast ? ': ' + fast : ''}` : b,
        (['ace', 'block', 'tool', 'dump', 'joust'].includes(e.why) ? 'gold ' : '') + 'c' + e.team,
      );
    }
  }
  /** A little court with a dot for every point, in the colour of the side that won it. */
  private shots(w: World): string {
    const L = COURT.halfL,
      W = COURT.halfW,
      dot = w.marks
        .map(
          (m) =>
            `<circle cx="${clamp(m.x, -L - 1.7, L + 1.7).toFixed(2)}" cy="${clamp(m.z, -W - 1.2, W + 1.2).toFixed(2)}" r=".34" fill="${m.team ? '#ff6b2c' : '#2f7bff'}"/>`,
        )
        .join('');
    return `<svg viewBox="${-L - 2.2} ${-W - 1.7} ${L * 2 + 4.4} ${W * 2 + 3.4}"><rect x="${-L}" y="${-W}" width="${L * 2}" height="${W * 2}" rx=".1"/><path d="M0 ${-W - 0.5}V${W + 0.5}"/>${dot}</svg><small>Where the points landed</small>`;
  }
  results(w: World, items: MenuItem[], title = '', note = '', sel = 0): void {
    const t = w.winner as 0 | 1,
      nm = w.players
        .filter((p) => p.team === t)
        .map((p) => p.c.name)
        .join(' & ');
    const val = (p: Player): number =>
        p.stats.kills + p.stats.aces * 1.3 + p.stats.blocks * 1.4 + p.stats.digs * 0.4 - p.stats.errors * 0.7 + (p.team === t ? 0.5 : 0),
      mvp = w.players.reduce((a, b) => (val(b) > val(a) ? b : a));
    const hard = w.players.reduce((a, b) => (b.stats.top > a.stats.top ? b : a));
    const rows = w.players
      .map(
        (p) =>
          `<tr class="${p.id === 2 ? 'sep' : ''}"><td>${p.c.name}${p.human >= 0 ? ` <b style="color:${SLOT_COLORS[p.human]}">P${p.human + 1}</b>` : ''}${p === mvp ? ' <span class="mvp">★ MVP</span>' : ''}</td><td>${p.stats.kills}</td><td>${p.stats.aces}</td><td>${p.stats.blocks}</td><td>${p.stats.digs}</td><td>${p.stats.errors}</td></tr>`,
      )
      .join('');
    this.menu(
      '',
      `<div class="h big" style="font-size:4.2em;margin-top:.35em">${title || nm + ' win!'}</div>${note ? `<div class="tag" style="margin-top:-.4em">${note}</div>` : ''}<div class="gap"></div><div class="panel" style="padding:.7em 1.2em"><table><tr><th>${w.setScores.map((s) => s.join('-')).join('  ')}</th><th>Kills</th><th>Aces</th><th>Blocks</th><th>Digs</th><th>Errors</th></tr>${rows}</table><small style="display:block;text-align:center;opacity:.75;margin-top:.3em">Longest rally: ${w.longest} touches${hard.stats.top ? ` &nbsp;·&nbsp; Hardest hit: ${hard.c.name}, ${kmh(hard.stats.top)}` : ''}</small></div>`,
      items,
      '',
      sel,
    );
    this.screen!.classList.add('res');
    if (w.marks.length > 2) this.screen!.append(el('shots', this.shots(w)));
  }
}
