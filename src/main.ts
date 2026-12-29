import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-800.css';
import './ui/style.css';
import { World, type GameEvent, type MatchConfig } from './sim/world.ts';
import type { Behind } from './core/math.ts';
import type { Difficulty } from './sim/ai.ts';
import { Clip } from './clip.ts';
import { addMatch, favourite, newCareer } from './career.ts';
import { CHARS, CHAR_IDS } from './sim/characters.ts';
import { DT, type BallKind } from './sim/constants.ts';
import { DRILL_NAMES, DRILL_ORDER } from './sim/drills.ts';
import { Input, MAP, loadBinds, resetBinds, type Binds, type Device, type Nav } from './input/input.ts';
import { View, type CamMode } from './render/view.ts';
import { UI, type MenuItem, type Seat, kmh } from './ui/ui.ts';
import { Audio } from './audio/audio.ts';
import { Replay } from './replay.ts';
import { VENUES, type VenueId } from './render/stage.ts';
import { STYLES } from './render/animals.ts';
import { TOUR, WILD, challenger, type Round } from './tour.ts';
import { Medals, MEDALS, STAR } from './medals.ts';

const q = new URLSearchParams(location.search),
  capture = q.has('capture');
const DEF = {
  music: 5,
  sfx: 8,
  rumble: true,
  hints: true,
  assist: true,
  follow: false,
  replays: true,
  shadows: true,
  res: 0,
  shake: true,
  diff: 'normal' as Difficulty,
  points: 11,
  sets: 1,
  lead: 0,
  court: 'beach' as VenueId,
  wind: 0,
  ball: 'match' as BallKind,
  styles: [0, 0, 0, 0],
  tour: 0,
  wins: 0,
  cup: 0,
  wild: 0,
  wildWins: 0,
  medals: [] as string[],
  wonWith: [] as string[],
  king: 0,
  forts: 0,
  pairForts: 0,
  beast: 0,
  life: newCareer(),
  speed: 1,
  snowy: false,
  seen: false,
  learned: [] as string[],
  change: true,
  close: true,
  behind: false,
  binds: null as Binds | null,
};
const opt = { ...DEF };
try {
  Object.assign(opt, JSON.parse(localStorage.getItem('beach-beasts') ?? '{}'));
} catch {
  /* storage can be blocked */
}
loadBinds(opt.binds);
// Versions before 2.7 share these settings and do not know the court in the snow, so it is stored beside the court they do know.
if (opt.snowy) opt.court = 'snow';
const save = (): void => {
  try {
    localStorage.setItem(
      'beach-beasts',
      JSON.stringify({ ...opt, snowy: opt.court === 'snow', court: opt.court === 'snow' ? 'beach' : opt.court }),
    );
  } catch {
    /* fine */
  }
  apply();
};
const medals = new Medals(opt.medals, opt.wonWith);
medals.onWin = (m) => {
  opt.medals = [...medals.have];
  save();
  audio.play('special');
  ui.medal(m, medals.have.size === STAR ? 'and a new outfit: Superstar' : m.how);
};
/** The court needs 3D graphics; without them, say so instead of leaving a blank page. */
function makeView(): View {
  try {
    return new View(document.querySelector<HTMLCanvasElement>('#game')!, { shadows: opt.shadows, scale: 1 });
  } catch (e) {
    document.body.style.background = '#2b6cb0';
    document.querySelector('#ui')!.innerHTML =
      '<div class="scr"><div class="logo">Beach<b>Beasts</b></div><div class="tag" style="max-width:34em;text-align:center;line-height:1.5">This browser could not start 3D graphics (WebGL), which the game needs.<br>Turn on hardware (graphics) acceleration in the browser settings and restart it, or open the game in an up-to-date Chrome, Edge or Firefox.</div></div>';
    throw e;
  }
}
const input = new Input(),
  audio = new Audio(),
  ui = new UI(document.querySelector('#ui')!, input),
  view = makeView();
// Resolution 0 means automatic: it steps down when this computer cannot hold 60 frames a second, and tries stepping back up later.
let auto = 1,
  okT = 0,
  frames = 0,
  late = 0;
const setRes = (): void => {
  view.gl.setPixelRatio(Math.min(devicePixelRatio, 1.25) * (opt.res ? opt.res / 100 : auto));
  view.resize(innerWidth, innerHeight);
};
function watch(dt: number): void {
  if (opt.res || document.hidden || dt > 0.2) return;
  frames++;
  if (dt > 0.0195) late++;
  okT += dt;
  if (frames < 120) return;
  // One frame in twenty arriving late is enough to feel, so step down; a long clean stretch steps back up.
  const share = late / frames;
  frames = late = 0;
  if (share > 0.05) {
    okT = auto < 1 ? -40 : -15;
    if (auto < 0.95 && view.shine && view.venue === 'gym') view.shine = false;
    else if (auto > 0.55) {
      auto -= 0.1;
      setRes();
    }
  } else if (share > 0.02) okT = Math.min(okT, 0);
  else if (okT > 25 && auto < 1) {
    auto = Math.min(1, auto + 0.1);
    okT = 0;
    setRes();
  }
}
const apply = (): void => {
  audio.vol = { music: opt.music / 10, sfx: opt.sfx / 10 };
  audio.setVol();
  input.rumble = opt.rumble;
  ui.hints = opt.hints;
};
apply();
ui.onMove = () => audio.play('move');
addEventListener('resize', setRes);
setRes();

let tour = false;
/** King of the Court: which challengers are up (0 when not playing it), and which run this is. */ let king = 0,
  run = 1;
type Mode = 'photo' | 'title' | 'menu' | 'select' | 'match' | 'pause' | 'results';
let mode: Mode = 'title',
  world: World,
  seats: Seat[] = [],
  partner: number | null = null,
  devs: Device[] = [],
  cfg: MatchConfig,
  acc = 0,
  slow = 1,
  stop = 0,
  slowFor = 0,
  overAt = 0;
const seedNow = (): number => (Math.random() * 1e9) | 0;
const demo = (seed = seedNow()): World => {
  const o = [...CHAR_IDS];
  if (!q.has('demo')) o.sort(() => Math.random() - 0.5);
  return new World({
    chars: [
      [o[0], o[1]],
      [o[2], o[3]],
    ],
    difficulty: 'pro',
    points: 11,
    seed,
    wind: +(q.get('wind') ?? 0),
    change: q.has('change'),
    ball: (q.get('ball') ?? 'match') as BallKind,
  });
};
world = demo(+(q.get('seed') ?? seedNow()));

// ---------------------------------------------------------------- screens
/** Go to a court. It plays its own song unless another is asked for. */
const venue = (v: VenueId, song: string = v): void => {
  if (view.venue !== v) view.setVenue(v);
  audio.place(v, song);
};
function title(): void {
  venue(opt.court);
  mode = 'title';
  view.mode = 'title';
  ui.endHud();
  ui.title();
}
function mainMenu(sel = 0): void {
  replay.reset();
  ui.replay(false);
  mode = 'menu';
  view.mode = 'title';
  tour = false;
  king = 0;
  ui.endHud();
  if (world.players.some((p) => p.human >= 0) || world.phase === 'over') world = demo();
  venue(opt.court);
  ui.menu(
    '',
    '<div class="logo big" style="font-size:6.4em">Beach<b>Beasts</b></div>',
    [
      {
        label: 'Quick match',
        act: () => {
          audio.play('ok');
          tour = false;
          select();
        },
      },
      {
        label: 'Beach Tour',
        act: () => {
          audio.play('ok');
          tour = true;
          select();
        },
      },
      {
        label: 'King of the Court',
        value: () => (opt.king ? `Best ${opt.king}` : 'New'),
        act: () => {
          audio.play('ok');
          tour = true;
          king = 1;
          run = 1 + Math.floor(seedNow() % 99991);
          select();
        },
      },
      {
        label: 'Sandcastles',
        value: () => (opt.forts ? `Best ${opt.forts}` : 'New'),
        act: () => {
          audio.play('ok');
          castles();
        },
      },
      {
        label: 'Training',
        value: () => (opt.seen || medals.have.size ? '' : 'Start here'),
        act: () => {
          audio.play('ok');
          if (!opt.seen) {
            opt.seen = true;
            save();
          }
          lessons();
        },
      },
      {
        label: 'Medals',
        value: () => `${medals.have.size} / ${MEDALS.length}`,
        act: () => {
          audio.play('ok');
          ui.medals(MEDALS, medals.have, STAR, career(), () => {
            audio.play('back');
            mainMenu(5);
          });
        },
      },
      {
        label: 'Controls',
        act: () => {
          audio.play('ok');
          controls(() => mainMenu(6));
        },
      },
      {
        label: 'Options',
        act: () => {
          audio.play('ok');
          options(() => mainMenu(7));
        },
      },
    ],
    `${ui.g('ok')} choose &nbsp; ${ui.g('back')} back`,
    sel,
  );
}
function controls(back: () => void): void {
  const out = (): void => {
      audio.play('back');
      back();
    },
    keep = (): void => {
      opt.binds = { pad: MAP.pad, keys: MAP.keys };
      save();
      audio.play('ok');
    };
  ui.controls(out, () => {
    audio.play('ok');
    ui.buttons(
      input.last,
      () => {
        audio.play('back');
        controls(back);
      },
      keep,
      () => {
        resetBinds();
        opt.binds = null;
        save();
        audio.play('back');
      },
    );
  });
}
const CAMS = ['Close', 'Wide', 'Behind'];
const camera = (): number => (opt.behind ? 2 : opt.close ? 0 : 1);
function options(back: () => void): void {
  const num =
      (k: 'music' | 'sfx') =>
      (d: number): void => {
        opt[k] = Math.max(0, Math.min(10, opt[k] + d));
        save();
        audio.play('move');
      },
    tog = (k: 'rumble' | 'hints' | 'assist' | 'shadows' | 'shake' | 'follow' | 'replays') => (): void => {
      opt[k] = !opt[k];
      save();
    },
    on = (b: boolean): string => (b ? 'On' : 'Off');
  ui.menu('dim', '<div class="h big">Options</div>', [
    { label: 'Music', value: () => '' + opt.music, change: num('music') },
    { label: 'Sound effects', value: () => '' + opt.sfx, change: num('sfx') },
    { label: 'Controller rumble', value: () => on(opt.rumble), change: tog('rumble') },
    { label: 'Button hints', value: () => on(opt.hints), change: tog('hints') },
    { label: 'Timing assist', value: () => on(opt.assist), change: tog('assist') },
    {
      label: 'Game speed',
      value: () => ['Relaxed', 'Normal', 'Fast'][opt.speed],
      change: (d) => {
        opt.speed = (opt.speed + d + 3) % 3;
        save();
      },
    },
    {
      label: 'Camera',
      value: () => CAMS[camera()],
      change: (d) => {
        const c = (camera() + d + 3) % 3;
        opt.behind = c === 2;
        if (c < 2) opt.close = c === 0;
        save();
      },
    },
    { label: 'Instant replays', value: () => on(opt.replays), change: tog('replays') },
    { label: 'Screen shake', value: () => on(opt.shake), change: tog('shake') },
    {
      label: 'Resolution',
      value: () => (opt.res ? opt.res + '%' : 'Auto'),
      change: (d) => {
        const R = [0, 50, 60, 70, 80, 90, 100],
          i = R.indexOf(opt.res);
        opt.res = R[(i + d + R.length) % R.length];
        save();
        setRes();
      },
    },
    {
      label: 'Shadows',
      value: () => on(opt.shadows),
      change: () => {
        tog('shadows')();
        view.setShadows(opt.shadows);
      },
    },
    {
      label: 'Full screen',
      value: () => on(!!document.fullscreenElement),
      change: () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
      },
    },
    {
      label: 'Back',
      act: () => {
        audio.play('back');
        back();
      },
    },
  ]);
}
const same = (a: Device, b: Device): boolean =>
  a.kind === b.kind && (a.kind === 'pad' ? a.index === (b as typeof a).index : a.set === (b as typeof a).set);
function select(dev: Device = input.last): void {
  mode = 'select';
  view.mode = 'select';
  ui.endHud();
  seats = [{ dev, team: 0, pick: 0, locked: false }];
  partner = null;
  opt.styles.forEach((s, i) => view.dress(i, s));
  paintSelect();
}
const unlocked = (s: number): boolean =>
  STYLES[s] === 'Champion'
    ? opt.wins > 0
    : STYLES[s] === 'Captain'
      ? opt.wildWins > 0
      : STYLES[s] === 'Superstar'
        ? medals.have.size >= STAR
        : true;
/** The cup being played, and how far along it is. */
const cup = (): Round[] => (king ? [challenger(king, run)] : opt.cup && opt.wins ? WILD : TOUR),
  stage = (): number => (king ? 0 : Math.min(cup() === WILD ? opt.wild : opt.tour, cup().length - 1)),
  setStage = (n: number): void => {
    if (cup() === WILD) opt.wild = n;
    else opt.tour = n;
    save();
  };
const taken = (i: number, not?: Seat): boolean => seats.some((s) => s !== not && s.locked && s.pick === i);
function paintSelect(): void {
  const all = seats.every((s) => s.locked),
    solo = all && [0, 1].every((t) => seats.filter((s) => s.team === t).length < 2) && seats.length < 4,
    max = tour ? 2 : 4;
  view.picks = [...seats.filter((s) => s.locked).map((s) => s.pick), partner];
  const g = (a: 'ok' | 'back' | 'alt'): string => ui.g(a),
    join =
      seats.length < max
        ? ` &nbsp;·&nbsp; ${tour ? 'A friend can join your team: press a button' : 'Another controller? Press a button to join'}`
        : '';
  ui.select(
    seats,
    partner,
    partner !== null && all && solo
      ? `Now pick a partner for P1 ${g('ok')}`
      : `${g('ok')} lock in &nbsp; ${g('back')} undo &nbsp; ▲▼ outfit${seats.length > 1 && !tour ? ` &nbsp; ${g('alt')} switch sides` : ''}${join}`,
    opt.styles.map((s) => STYLES[s]),
  );
}
function navSelect(n: Nav, dev: Device): void {
  let s = seats.find((x) => same(x.dev, dev)) ?? null;
  if (!s) {
    // Anyone new joins with their first press. One keyboard can seat two people: WASD and the arrow keys.
    if (n === 'ok' && seats.length < (tour ? 2 : 4) && partner === null) {
      const t = tour ? 0 : seats.filter((x) => x.team === 1).length < 1 ? 1 : seats.filter((x) => x.team === 0).length < 2 ? 0 : 1;
      s = { dev, team: t as 0 | 1, pick: 0, locked: false };
      while (taken(s.pick, s)) s.pick++;
      seats.push(s);
      audio.play('ok');
      paintSelect();
      return;
    }
    if (dev.kind === 'kb' && seats.filter((x) => x.dev.kind === 'kb').length === 1) s = seats.find((x) => x.dev.kind === 'kb')!;
    else return;
  }
  const all = seats.every((x) => x.locked);
  if ((n === 'up' || n === 'down') && (!s.locked || (partner !== null && s === seats[0]))) {
    const i = s.locked ? partner! : s.pick;
    let k = opt.styles[i];
    do k = (k + (n === 'up' ? 1 : STYLES.length - 1)) % STYLES.length;
    while (!unlocked(k));
    opt.styles[i] = k;
    save();
    view.dress(i, k);
    audio.play('move');
  } else if (partner !== null && s === seats[0]) {
    if (n === 'left' || n === 'right') {
      do partner = (partner + (n === 'left' ? 3 : 1)) % 4;
      while (taken(partner));
      audio.play('move');
    } else if (n === 'ok') {
      audio.play('ok');
      ready();
      return;
    } else if (n === 'back') {
      partner = null;
      s.locked = false;
      audio.play('back');
    }
  } else if (!s.locked) {
    if (n === 'left' || n === 'right') {
      do s.pick = (s.pick + (n === 'left' ? 3 : 1)) % 4;
      while (taken(s.pick, s));
      audio.play('move');
    } else if (n === 'ok' && !taken(s.pick, s)) {
      s.locked = true;
      audio.play('ok');
      for (const o of seats) while (!o.locked && taken(o.pick, o)) o.pick = (o.pick + 1) % 4;
    } else if (n === 'alt' && !tour) {
      const t = (1 - s.team) as 0 | 1;
      if (seats.filter((x) => x.team === t).length < 2) s.team = t;
      audio.play('move');
    } else if (n === 'back') {
      audio.play('back');
      if (seats.length > 1) seats.splice(seats.indexOf(s), 1);
      else {
        mainMenu();
        return;
      }
    }
  } else if (n === 'back') {
    s.locked = false;
    audio.play('back');
  } else if (n === 'ok' && all) {
    ready();
    return;
  }
  if (seats.every((x) => x.locked) && partner === null) {
    const p1 = seats[0];
    if (seats.length < 4 && !seats.some((x) => x !== p1 && x.team === p1.team)) {
      partner = 0;
      while (taken(partner)) partner++;
    } else {
      ready();
      return;
    }
  }
  paintSelect();
}
const ready = (): void => {
  if (tour) board();
  else setup();
};
/** The tour map: who is next, and where. */
function board(): void {
  mode = 'menu';
  view.mode = 'title';
  const n = stage(),
    r = cup()[n],
    W = cup() === WILD;
  venue(r.venue, king || n === cup().length - 1 ? 'showdown' : r.venue);
  if (world.players.some((p) => p.human >= 0) || world.phase === 'over') world = demo();
  audio.unlock();
  if (king) {
    ui.tour(
      'King of the Court',
      cup(),
      0,
      [
        {
          label: king > 1 ? 'Defend the court' : 'Take the court',
          act: () => {
            audio.play('ok');
            begin();
          },
        },
        ...(king > 1
          ? [
              {
                label: 'Main menu',
                act: () => {
                  audio.play('back');
                  mainMenu(2);
                },
              },
            ]
          : [
              {
                label: 'Back',
                act: () => {
                  audio.play('back');
                  select(seats[0].dev);
                },
              },
            ]),
      ],
      king > 1 ? `${king - 1} in a row${opt.king ? ` &nbsp;·&nbsp; best ${opt.king}` : ''}` : 'Winner stays on. How long can you last?',
    );
    return;
  }
  ui.tour(W ? 'Wild Cup' : 'Beach Tour', cup(), n, [
    {
      label: n || W ? `Play the ${r.round.toLowerCase()}` : 'Play round 1',
      act: () => {
        audio.play('ok');
        begin();
      },
    },
    ...(opt.wins
      ? [
          {
            label: W ? 'Go to the Beach Tour' : 'Go to the Wild Cup',
            act: () => {
              opt.cup = W ? 0 : 1;
              save();
              audio.play('ok');
              board();
            },
          },
        ]
      : []),
    ...(n
      ? [
          {
            label: 'Start again',
            act: () => {
              setStage(0);
              audio.play('back');
              board();
            },
          },
        ]
      : []),
    {
      label: 'Back',
      act: () => {
        audio.play('back');
        const d = seats[0].dev;
        select(d);
      },
    },
  ]);
}
function setup(): void {
  mode = 'menu';
  view.mode = 'title';
  venue(opt.court);
  const D: Difficulty[] = ['easy', 'normal', 'hard', 'pro'],
    P = [5, 7, 11, 15, 21],
    cyc = <T>(a: T[], v: T, d: number): T => a[(a.indexOf(v) + d + a.length) % a.length];
  ui.menu('hush', '<div class="h big">Match setup</div>', [
    {
      label: 'Start match',
      act: () => {
        audio.play('ok');
        begin();
      },
    },
    ...(seats.length > 3
      ? []
      : [
          {
            label: 'Opponents',
            value: () => opt.diff[0].toUpperCase() + opt.diff.slice(1),
            change: (d: number) => {
              opt.diff = cyc(D, opt.diff, d);
              save();
            },
          },
        ]),
    {
      label: 'Court',
      value: () => VENUES.find((v) => v.id === opt.court)!.name,
      change: (d) => {
        opt.court = cyc(
          VENUES.map((v) => v.id),
          opt.court,
          d,
        );
        save();
        venue(opt.court);
      },
    },
    {
      label: 'Wind',
      value: () => (opt.court === 'gym' ? 'None indoors' : ['Calm', 'Breeze', 'Strong'][opt.wind]),
      change: (d) => {
        if (opt.court !== 'gym') {
          opt.wind = cyc([0, 1, 2], opt.wind, d);
          save();
        }
      },
    },
    {
      label: 'Ball',
      value: () => ({ match: 'Volleyball', beach: 'Beach ball', coconut: 'Coconut' })[opt.ball],
      change: (d) => {
        opt.ball = cyc(['match', 'beach', 'coconut'] as BallKind[], opt.ball, d);
        save();
      },
    },
    ...(seats.length > 1
      ? []
      : [
          {
            label: 'You control',
            value: () => (opt.follow ? 'Ball player' : 'Your beast'),
            change: () => {
              opt.follow = !opt.follow;
              save();
            },
          },
        ]),
    {
      label: 'Points per set',
      value: () => '' + opt.points,
      change: (d) => {
        opt.points = cyc(P, opt.points, d);
        save();
      },
    },
    {
      label: 'Sets',
      value: () => (opt.sets === 1 ? 'Single set' : 'Best of ' + opt.sets),
      change: () => {
        opt.sets = opt.sets === 1 ? 3 : 1;
        save();
      },
    },
    {
      label: 'Head start',
      value: () => (opt.lead ? `${opt.lead > 0 ? 'Blue' : 'Orange'} +${Math.min(Math.abs(opt.lead), opt.points - 3)}` : 'None'),
      change: (d) => {
        opt.lead = cyc(
          [-7, -5, -3, -2, -1, 0, 1, 2, 3, 5, 7].filter((n) => Math.abs(n) <= opt.points - 3),
          opt.lead,
          d,
        );
        save();
      },
    },
    {
      label: 'Change ends',
      value: () => (opt.points < 11 ? 'Not in short sets' : opt.change ? 'Every 7 points' : 'Never'),
      change: () => {
        if (opt.points >= 11) {
          opt.change = !opt.change;
          save();
        }
      },
    },
    {
      label: 'Back',
      act: () => {
        audio.play('back');
        const d = seats[0].dev;
        select(d);
      },
    },
  ]);
}
function begin(): void {
  const chars: number[] = [-1, -1, -1, -1],
    humans = [-1, -1, -1, -1];
  devs = seats.map((s) => s.dev);
  seats.forEach((s, k) => {
    let i = s.team * 2;
    if (chars[i] >= 0) i++;
    chars[i] = s.pick;
    humans[i] = k;
  });
  if (partner !== null) {
    const i = seats[0].team * 2;
    chars[chars[i] < 0 ? i : i + 1] = partner;
  }
  const st = (i: number): number => opt.styles[i],
    T = tour ? cup()[stage()] : null,
    own = humans.some((h, i) => h >= 0 && i < 2),
    base = { assist: opt.assist, follow: opt.follow, change: opt.change, humans };
  if (T && own) {
    cfg = {
      ...base,
      chars: [[CHAR_IDS[chars[0]], CHAR_IDS[chars[1]]], T.chars],
      difficulty: T.diff,
      points: T.points,
      sets: 1,
      names: ['', '', ...T.names],
      styles: [st(chars[0]), st(chars[1]), ...T.styles],
      indoor: T.venue === 'gym',
      snow: T.venue === 'snow',
      wind: T.wind,
      ball: T.ball,
    };
    startMatch();
    return;
  }
  const rest = [0, 1, 2, 3].filter((i) => !chars.includes(i));
  for (let i = 0; i < 4; i++) if (chars[i] < 0) chars[i] = rest.shift()!;
  const id = chars.map((i) => CHAR_IDS[i]);
  cfg = {
    ...base,
    chars: [
      [id[0], id[1]],
      [id[2], id[3]],
    ],
    difficulty: opt.diff,
    points: opt.points,
    sets: opt.sets,
    lead: opt.lead,
    styles: chars.map(st),
    indoor: opt.court === 'gym',
    snow: opt.court === 'snow',
    wind: [0, 4, 7.5][opt.wind],
    ball: opt.ball,
  };
  startMatch();
}
function startMatch(): void {
  view.trophy = 0;
  medals.reset();
  audio.ball = cfg.ball ?? 'match';
  replay.reset();
  ui.replay(false);
  cfg.seed = seedNow();
  world = new World(cfg);
  mode = 'match';
  view.mode = 'match';
  ui.clear();
  ui.startHud(world);
  audio.play('whistle2');
  view.flyIn(behind());
  overAt = 0;
  slow = 1;
  const T = tour ? cup()[stage()] : null;
  const [f, g] = world.fresh();
  ui.versus(world, T ? T.round : f + g ? 'Head start' : '', T ? 'first to ' + T.points : f + g ? `${f} - ${g}` : '');
}
let lesson = 0,
  lessonT = 0,
  /** One skill for as long as you like, instead of the whole course. */
  solo = false;
/** The training menu: the whole course, or any one skill. */
function lessons(sel = 0): void {
  if (mode !== 'menu') mainMenu(4);
  const go = (n: number, one: boolean) => (): void => {
    audio.play('ok');
    training(n, one);
  };
  ui.menu(
    'dim two',
    '<div class="h big">Training</div><div class="tag" style="margin-top:-.6em">Pick a skill to practise, or take them all in order</div>',
    [
      { label: 'Full course', value: () => `All ${DRILL_ORDER.length}`, act: go(0, false) },
      ...DRILL_ORDER.map((id, n) => ({
        label: DRILL_NAMES[id],
        value: () => (opt.learned.includes(id) ? '★' : ''),
        act: go(n, true),
      })),
      {
        label: 'Back',
        act: () => {
          audio.play('back');
          mainMenu(4);
        },
      },
    ],
    `${ui.g('ok')} choose &nbsp; ${ui.g('back')} back`,
    sel,
  );
}
function training(n = 0, one = false): void {
  solo = one;
  tour = false;
  venue('beach', 'training');
  replay.reset();
  ui.replay(false);
  lesson = n;
  lessonT = 0;
  devs = [input.last];
  cfg = {
    chars: [
      ['capybara', 'platypus'],
      ['panda', 'penguin'],
    ],
    humans: [0, -1, -1, -1],
    difficulty: 'normal',
    assist: opt.assist,
    drill: DRILL_ORDER[n],
    seed: seedNow(),
  };
  world = new World(cfg);
  mode = 'match';
  view.mode = 'match';
  slow = 1;
  overAt = 0;
  ui.clear();
  ui.startHud(world);
}
/** Sandcastles: one minute, and a computer partner who never stops setting, or a second player who does the setting. */
function castles(who: Device[] = [input.last]): void {
  tour = false;
  king = 0;
  const id = CHAR_IDS[opt.beast % 4],
    rest = CHAR_IDS.filter((c) => c !== id),
    mate = id === 'platypus' ? 'capybara' : 'platypus',
    st = (c: string): number => opt.styles[CHAR_IDS.indexOf(c as typeof id)] ?? 0,
    foes = rest.filter((c) => c !== mate);
  venue(opt.court === 'gym' ? 'beach' : opt.court, 'castles');
  replay.reset();
  ui.replay(false);
  devs = who;
  audio.ball = 'match';
  cfg = {
    chars: [
      [id, mate],
      [foes[1], foes[0]],
    ],
    humans: [0, who.length > 1 ? 1 : -1, -1, -1],
    difficulty: 'normal',
    assist: opt.assist,
    drill: 'castles',
    styles: [id, mate, foes[1], foes[0]].map(st),
    snow: opt.court === 'snow',
    seed: seedNow(),
  };
  world = new World(cfg);
  mode = 'match';
  view.mode = 'match';
  view.trophy = 0;
  slow = 1;
  overAt = 0;
  ui.clear();
  ui.startHud(world);
  ui.siege(world, opt[record()]);
  audio.play('whistle2');
  view.flyIn(behind());
  if (who.length > 1) ui.announce('Two players!', 'one sets, one hits', 'gold');
  else ui.announce('Sandcastles', 'gold flags are worth most', 'gold');
}
/** Career totals for the top of the medals page. */
function career(): [string, string][] {
  const c = { ...newCareer(), ...opt.life },
    f = CHARS[favourite(c) as keyof typeof CHARS];
  if (!c.played) return [];
  return [
    ['Matches', '' + c.played],
    ['Won', `${Math.round((c.won / c.played) * 100)}%`],
    ['Kills', '' + c.kills],
    ['Aces', '' + c.aces],
    ['Blocks', '' + c.blocks],
    ['Digs', '' + c.digs],
    ['Longest rally', '' + c.rally],
    ...(c.top ? [['Hardest hit', kmh(c.top)] as [string, string]] : []),
    ...(f ? [['Favourite', f.name] as [string, string]] : []),
  ];
}
/** Pairs have a best score of their own. */
const record = (): 'forts' | 'pairForts' => (devs.length > 1 ? 'pairForts' : 'forts');
function castlesOver(sel = 0): void {
  const s = world.siege!,
    best = s.score > opt[record()];
  if (best) {
    opt[record()] = s.score;
    save();
  }
  if (s.score >= 40) medals.give('forts');
  if (s.wave > 3) medals.give('beaches');
  mode = 'results';
  ui.endHud();
  audio.play(best || s.score >= 40 ? 'cheer' : 'whistle2');
  castleMenu(best, sel);
}
function castleMenu(best: boolean, sel = 0): void {
  const s = world.siege!;
  ui.menu(
    'dim',
    `<div class="h big">${best ? 'New best!' : 'Time!'}</div><div class="logo big" style="font-size:7em"><b style="margin:0">${s.score}</b></div><div class="tag">${s.razed} castles with ${s.balls} balls${best ? '' : ` &nbsp;·&nbsp; best ${opt[record()]}`}</div>${devs.length > 1 ? '' : '<div class="tag" style="margin-top:.3em;font-size:1em">A friend can join: press a button on another controller while you play</div>'}`,
    [
      {
        label: 'Again',
        act: () => {
          audio.play('ok');
          castles(devs);
        },
      },
      {
        label: 'Play as',
        value: () => CHARS[CHAR_IDS[opt.beast % 4]].name,
        change: (d) => {
          opt.beast = (opt.beast + d + 4) % 4;
          save();
          audio.play('move');
        },
      },
      {
        label: 'Main menu',
        act: () => {
          audio.play('back');
          mainMenu(3);
        },
      },
    ],
    '',
    sel,
  );
}
function nextLesson(): void {
  if (lesson + 1 < DRILL_ORDER.length) training(lesson + 1, solo);
  else if (solo) lessons();
  else {
    ui.announce('You are ready!', 'Go and win a match', 'gold');
    audio.play('cheer');
    mainMenu(0);
  }
}
function pause(): void {
  const gone = lost().map((k) => `P${k + 1}`);
  mode = 'pause';
  audio.play('back');
  ui.menu(
    'dim',
    `<div class="h big">Paused</div>${gone.length ? `<div class="tag" style="margin-top:-.6em">${gone.join(' and ')}: controller disconnected. Plug it back in, or carry on without it.</div>` : ''}`,
    [
      { label: 'Resume', act: resume },
      { label: 'Controls', act: () => controls(pause) },
      { label: 'Options', act: () => options(pause) },
      { label: 'Photo mode', act: photo },
      ...(world.siege
        ? [{ label: 'Start again', act: () => castles(devs) }]
        : world.drill
          ? [
              { label: 'Choose a skill', act: () => lessons(solo ? lesson + 1 : 0) },
              {
                label: 'Next lesson',
                act: () => {
                  ui.clear();
                  nextLesson();
                },
              },
            ]
          : king
            ? [
                {
                  label: 'Give up this run',
                  act: () => {
                    king = 1;
                    run++;
                    replay.reset();
                    ui.replay(false);
                    ui.endHud();
                    board();
                  },
                },
              ]
            : [
                { label: 'Restart match', act: () => startMatch() },
                ...(tour
                  ? [
                      {
                        label: 'Tour map',
                        act: () => {
                          replay.reset();
                          ui.replay(false);
                          ui.endHud();
                          board();
                        },
                      },
                    ]
                  : []),
              ]),
      { label: 'Quit to menu', act: () => mainMenu() },
    ],
  );
}
/** Photo mode: the moment stands still while you walk the camera round it. */
let camWas: CamMode = 'match',
  camDev: Device = { kind: 'kb', set: 0 };
function photo(): void {
  audio.play('ok');
  camWas = view.mode;
  camDev = input.last;
  mode = 'photo';
  const g = replay.playing ? replay.ghost! : world;
  view.startPhoto(g.ball.p);
  ui.clear();
  ui.photo(true, camDev);
}
function photoNav(nav: Nav): void {
  if (nav === 'back' || nav === 'start') {
    view.mode = camWas;
    view.cutNext = true;
    ui.photo(false);
    pause();
  } else if (nav === 'ok') {
    audio.play('tip');
    view.snapshot((b) => {
      if (!b) return;
      download(b, 'png');
      ui.flash('Saved to your downloads');
    });
  }
}
function photoFrame(dt: number): void {
  const i = input.read(camDev),
    k = camDev.kind === 'kb' ? input.read({ kind: 'kb', set: 1 }) : null;
  input.endFrame();
  view.turnPhoto(i.mx, -i.mz, k ? k.mx : i.ax, k ? k.mz : i.az, +i.dive - +i.special, dt);
  view.frame(replay.playing ? replay.ghost! : world, 1, 0);
  audio.update(dt);
}
function resume(): void {
  // A spare or re-plugged controller takes over the seat that lost its own.
  for (const k of lost()) {
    const g = input.pads().find((p) => !devs.some((d) => d.kind === 'pad' && d.index === p.index));
    if (g) devs[k] = { kind: 'pad', index: g.index };
  }
  lostN = lost().length;
  mode = 'match';
  ui.clear();
  held = true;
  input.endFrame();
  audio.play('ok');
}

// ---------------------------------------------------------------- game events: sound, rumble, slow motion
const log: string[] = [],
  replay = new Replay();
let call = '',
  want = 0,
  lastSpecial = false,
  keepIn = 0,
  keepWhy = '',
  keepSp = false;
function endReplay(): void {
  replay.playing = false;
  replay.ghost = null;
  ui.replay(false);
  view.mode = 'match';
  view.cutNext = true;
  view.fx.resetTrail();
  want = 0;
  const f = replay.after;
  replay.after = null;
  if (f) return f();
  if (world.phase === 'point') world.pt = Math.max(world.pt, 2.3);
}
function onEvent(e: GameEvent): void {
  if (capture) log.push(e.t === 'contact' ? e.kind + (e.special ? '*' : '') : e.t === 'point' ? 'point ' + e.why : e.t);
  if (mode === 'match') {
    medals.see(e, world);
    if (e.t === 'match') {
      opt.wonWith = [...medals.wonWith];
      opt.life = addMatch(opt.life, world);
      save();
    }
  }
  view.onEvent(e, world);
  const live = mode === 'match',
    vol = live ? 1 : 0.35;
  if (live) ui.onEvent(e, world, view);
  const buzz = (id: number, s: number, w: number, ms: number): void => {
    const p = world.players[id];
    if (live && p && p.human >= 0) input.shake(devs[p.human], s, w, ms);
  };
  switch (e.t) {
    case 'contact': {
      lastSpecial = e.special;
      const hard = e.kind === 'spike' || (e.kind === 'serve' && e.serve !== 'under');
      if (hard) {
        audio.play('spike', vol * Math.min(1.1, e.speed / 19));
        if (live) stop = Math.max(stop, e.special ? 0.13 : e.grade === 'perfect' ? 0.055 : 0.025);
        buzz(e.player, 0.9, 0.7, 150);
      } else {
        audio.play(
          e.kind === 'set' || e.kind === 'jumpset'
            ? 'set'
            : e.kind === 'tip'
              ? 'tip'
              : e.kind === 'roll' || e.kind === 'stand'
                ? 'spike'
                : 'bump',
          vol * 0.6,
        );
        buzz(e.player, 0.25, 0.4, 80);
      }
      if (live && e.grade === 'perfect' && world.players[e.player].human >= 0) audio.play('perfect');
      if (live && hard && (e.special || e.note === 'chain')) ui.rush(view, e.p, e.special ? '#d9b8ff' : '#ffe08a');
      if (e.special) audio.play('special', vol);
      if (e.note === 'chain' && live) {
        audio.play('special', 0.7);
        stop = Math.max(stop, 0.09);
      }
      if (live) incoming(e.player, e.kind);
      break;
    }
    case 'joust':
      audio.play('block', vol);
      audio.play('strain', vol);
      buzz(e.player, 0.35, 0.9, 1100);
      buzz(e.rival, 0.35, 0.9, 1100);
      break;
    case 'jousted':
      audio.play(e.even ? 'bump' : 'spike', vol);
      if (!e.even) audio.play('block', vol * 0.8);
      if (live) stop = Math.max(stop, 0.07);
      buzz(e.player, 1, 0.8, 200);
      buzz(e.rival, 0.6, 1, 260);
      break;
    case 'block':
      audio.play('block', vol);
      if (live) stop = Math.max(stop, 0.06);
      buzz(e.player, 1, 1, 200);
      break;
    case 'body':
      audio.play('bump', vol);
      buzz(e.player, 0.8, 0.5, 160);
      break;
    case 'ball':
      if (e.kind === 'ground') audio.play('sand', vol * Math.min(1, 0.25 + e.speed / 14));
      else audio.play(e.kind === 'net' ? 'net' : e.kind === 'tape' ? 'tape' : 'post', vol * Math.min(1, e.speed / 8));
      break;
    case 'point':
      if (live && !world.drill) {
        keepIn = 0.45;
        keepWhy = e.why;
        keepSp = lastSpecial;
      }
      if (live && !world.drill) {
        audio.play('whistle');
        audio.play(e.why === 'fault' || e.why === 'out' || e.why === 'net' ? 'aww' : 'cheer', world.rally > 8 ? 1.1 : 0.75);
        if (world.decided() >= 0) {
          // The point that wins the match: hold on to it.
          slow = 0.25;
          slowFor = 1.2;
          audio.play('cheer', 1.2);
        } else if (['kill', 'ace', 'block', 'tool', 'joust'].includes(e.why)) {
          slow = 0.32;
          slowFor = 0.42;
        }
        if (live && opt.replays && !world.drill && !q.has('noreplay')) {
          const c = e.p.y < 0.01 && !e.why.startsWith('f') && e.why !== 'net' && e.why !== 'block' ? Replay.margin(e.p) : null;
          if (c) {
            want = 2;
            call = c.cm > 0 ? `OUT by ${c.cm} cm` : `IN by ${Math.max(1, -c.cm)} cm`;
            view.spot = { x: e.p.x, z: e.p.z };
          } else if (replay.wants(world, e.why, lastSpecial)) want = 1;
        }
        for (const p of world.players) buzz(p.id, p.team === e.team ? 0.4 : 0.15, 0.3, 220);
      }
      break;
    case 'jump':
      audio.play('jump', vol);
      break;
    case 'dive':
      audio.play('dive', vol);
      break;
    case 'toss':
      audio.play('set', vol);
      break;
    case 'swing':
    case 'whiff':
      audio.play('whoosh', vol);
      break;
    case 'emote':
      audio.play('perfect', 0.6);
      break;
    case 'call':
      if (live) audio.voice(world.players[e.player].c.id);
      break;
    case 'five':
      audio.play('clap', vol);
      break;
    case 'drill':
      audio.play('perfect');
      audio.play('cheer', 0.5);
      break;
    case 'crash':
      audio.play('sand', vol);
      audio.play('dive', vol);
      audio.play('perfect', vol * 0.6);
      if (live) {
        stop = Math.max(stop, 0.05);
        buzz(world.me().id, 0.7, 0.4, 120);
      }
      break;
    case 'wave':
      audio.play('cheer', vol);
      break;
    case 'siege':
      if (live) castlesOver();
      break;
    case 'timeSlow':
      if (live) {
        slow = 0.4;
        slowFor = 0.5;
      }
      break;
    case 'change':
      if (live) {
        audio.play('whistle2');
        audio.play('cheer', 0.5);
        ui.announce('Change ends', 'every seven points');
      }
      break;
    case 'match':
      if (live) {
        audio.play('whistle2');
        audio.play('cheer', 1.2);
        overAt = 0.01;
        view.mode = 'win';
        ui.endHud();
      }
      break;
    case 'set':
      if (live)
        ui.announce(
          'Set won',
          world.players
            .filter((p) => p.team === e.team)
            .map((p) => p.c.name)
            .join(' & '),
          'gold c' + e.team,
        );
      break;
  }
}

/** When the ball crosses to a side with one person on it, say whose ball it is, and with assist on give a beat to react to a spike. */
function incoming(from: number, kind: string): void {
  const t = world.toPlay;
  if (world.players[from].team === t || world.phase !== 'rally') return;
  const us = world.players.filter((p) => p.team === t),
    h = us.filter((p) => p.human >= 0);
  if (!h.length) return;
  if (opt.assist && kind === 'spike' && slowFor <= 0) {
    slow = 0.55;
    slowFor = 0.3;
  }
  if (h.length === 1) {
    const m = us.find((p) => p.human < 0)!,
      mine = world.chaser[t] === m.id;
    ui.pop(view, { x: m.p.x, y: m.p.y + m.c.height + 0.45, z: m.p.z }, mine ? 'Mine!' : 'Yours!', mine ? 'good' : '');
    audio.voice(m.c.id, mine, 0.7);
  }
}
/** After the last point: rematch options, or the next stop on the tour. */
let shown: [World, MenuItem[], string, string] | null = null;
function results(items: MenuItem[], title = '', note = ''): void {
  const k = items[1]?.label.startsWith('Rematch') ? 2 : 1,
    list = replay.best ? [...items.slice(0, k), { label: 'Play of the match', act: () => playBest() }, ...items.slice(k)] : items;
  shown = [world, list, title, note];
  ui.results(...shown);
}
const clip = new Clip();
let saveHeld = true;
function download(b: Blob, ext: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = `beach-beasts-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** Shows the kept rally from the side, slowing down for the finish, then comes back to the results. */
function playBest(film = false): void {
  if (!replay.startBest(world)) return;
  audio.play('ok');
  ui.clear();
  held = saveHeld = true;
  view.mode = 'replay';
  view.cutNext = true;
  view.replaySide = replay.side();
  view.fx.resetTrail();
  mode = 'match';
  const rec =
    film &&
    clip.start(view.gl.domElement, audio.tap(), (b, ext) => {
      if (b) {
        download(b, ext);
        ui.flash('Saved to your downloads', true);
      } else ui.flash('Clip not saved', true);
    });
  ui.replay(true, 'Play of the match', Clip.kind() ? rec : undefined);
  replay.after = () => {
    clip.stop(replay.hold <= 0);
    mode = 'results';
    view.mode = 'win';
    ui.results(
      ...shown!,
      Math.max(
        0,
        shown![1].findIndex((i) => i.label === 'Play of the match'),
      ),
    );
  };
}
function finish(): void {
  if (!tour) {
    // One side ran away with it: offer the next level down or up along with the plain rematch.
    const us = world.players.filter((p) => p.human >= 0).map((p) => p.team),
      gap = world.setScores.reduce((n, [x, y]) => n + (us[0] ? y - x : x - y), 0) / Math.max(1, world.setScores.length),
      L: Difficulty[] = ['easy', 'normal', 'hard', 'pro'],
      at = L.indexOf(world.cfg.difficulty ?? 'normal'),
      to =
        us.length && us.every((t) => t === us[0])
          ? world.winner !== us[0] && gap <= -3
            ? L[at - 1]
            : world.winner === us[0] && gap >= 5
              ? L[at + 1]
              : undefined
          : undefined;
    if (!opt.seen) {
      opt.seen = true;
      save();
    }
    results([
      { label: 'Rematch', act: startMatch },
      ...(to
        ? [
            {
              label: `Rematch on ${to[0].toUpperCase() + to.slice(1)}`,
              act: () => {
                opt.diff = to;
                cfg.difficulty = to;
                save();
                startMatch();
              },
            },
          ]
        : []),
      { label: 'Change beasts', act: () => select(devs[0]) },
      { label: 'Main menu', act: () => mainMenu() },
    ]);
    return;
  }
  if (king) {
    const n = king;
    if (world.winner === 0) {
      const record = n > opt.king;
      if (record) {
        opt.king = n;
        save();
      }
      king++;
      if (n >= 5) medals.give('king');
      if (n >= 10) medals.give('king10');
      results(
        [
          { label: 'Next challengers', act: board },
          { label: 'Main menu', act: () => mainMenu(2) },
        ],
        n === 1 ? 'The court is yours!' : `${n} in a row!`,
        record && n > 1 ? 'Your best yet' : '',
      );
      return;
    }
    king = 1;
    run++;
    results(
      [
        { label: 'New run', act: board },
        { label: 'Main menu', act: () => mainMenu(2) },
      ],
      n === 1 ? 'Dethroned!' : `Dethroned after ${n - 1}`,
      `Best run: ${opt.king}`,
    );
    return;
  }
  const won = world.winner === 0,
    last = stage() >= cup().length - 1;
  if (!won) {
    results([
      { label: 'Try again', act: startMatch },
      { label: 'Tour map', act: board },
      { label: 'Main menu', act: () => mainMenu() },
    ]);
    return;
  }
  if (!last) {
    setStage(stage() + 1);
    results([
      { label: 'Next round', act: board },
      { label: 'Main menu', act: () => mainMenu() },
    ]);
    return;
  }
  const wild = cup() === WILD,
    n = wild ? ++opt.wildWins : ++opt.wins;
  setStage(0);
  if (!wild && n === 1) {
    opt.cup = 1;
    save();
  }
  medals.give(wild ? 'wild' : 'tour');
  view.trophy = wild ? 2 : 1;
  audio.play('special');
  audio.play('cheer', 1.2);
  view.party = 24;
  view.onRocket = () => audio.play('rocket');
  results(
    [
      { label: n === 1 && !wild ? 'See the Wild Cup' : 'Tour map', act: board },
      { label: 'Main menu', act: () => mainMenu() },
    ],
    wild ? 'Wild Cup winners!' : 'Tour champions!',
    n > 1 ? `Wins: ${n}` : wild ? 'New outfit for every beast: Captain' : 'New outfit for every beast: Champion. The Wild Cup is open!',
  );
}
/** The Behind camera needs everybody holding a controller on the same side; people playing against each other share the side view. */
function behind(): Behind {
  if (!opt.behind && q.get('cam') !== 'behind') return 0;
  const us = world.players.filter((p) => p.human >= 0);
  if (us.some((p) => p.team !== us[0].team)) return 0;
  return (us[0] ?? world.players[0]).side < 0 ? -1 : 1;
}
let setCall = true,
  held = true;
const replaySkip = (): boolean => !held;
function advance(dt: number, draw = true): void {
  if (clip.on && (!replay.playing || mode !== 'match')) clip.stop(false);
  if (mode === 'photo') {
    photoFrame(dt);
    return;
  }
  if (slowFor > 0) {
    slowFor -= dt;
    if (slowFor <= 0) slow = 1;
  }
  let sim = dt * slow * (mode === 'match' ? ([0.82, 1, 1.15][opt.speed] ?? 1) : 1);
  if (stop > 0) {
    stop -= dt;
    sim = 0;
  }
  if (mode === 'pause' || mode === 'select') sim = 0;
  if (mode === 'match' && want === 1 && world.phase === 'point' && world.pt > 1.25) {
    want = 0;
    if (draw && replay.start(world, 1.55, 0.3)) {
      ui.replay(true);
      view.mode = 'replay';
      view.cutNext = true;
      view.replaySide = replay.side();
      view.fx.resetTrail();
    }
  }
  if (mode === 'match' && want === 2 && world.phase === 'point' && world.pt > 1.1) {
    want = 0;
    if (draw && replay.start(world, 0.75, 0.02, 0.36, 1.5)) {
      ui.replay(true, 'Line call');
      view.mode = 'line';
      view.lineT = 0;
      view.cutNext = true;
      view.fx.resetTrail();
      setCall = false;
    }
  }
  if (!replay.playing) held = true;
  else if (
    !devs.some((d) => {
      const i = input.read(d);
      return i.jump || i.hit || i.touch || i.set;
    })
  )
    held = false;
  if (replay.playing && replay.after && !clip.on && mode === 'match') {
    const on = devs.some((d) => input.read(d).special);
    if (!on) saveHeld = false;
    else if (!saveHeld) {
      playBest(true);
      return;
    }
  }
  if (replay.playing && draw) {
    if (mode === 'pause') {
      view.frame(replay.ghost!, 1, 0);
      return;
    }
    view.far = replay.leading ? 1 : 0;
    const wait = clip.on && !clip.rolling,
      r = replay.step(wait ? 0 : dt);
    if (clip.on && !wait) ui.filming();
    for (const e of r.events) {
      view.onEvent(e, replay.ghost!);
      if (e.t === 'contact') audio.play(e.kind === 'spike' ? 'spike' : 'bump', 0.6);
      else if (e.t === 'block' || e.t === 'joust') audio.play('block', 0.7);
      else if (e.t === 'jousted') audio.play('spike', 0.6);
      else if (e.t === 'ball' && e.kind === 'ground') audio.play('sand', 0.6);
    }
    if (!setCall && replay.hold < 1.45) {
      setCall = true;
      ui.announce(call, '', call.startsWith('IN') ? 'gold low' : 'c1 low');
      audio.play(call.startsWith('IN') ? 'cheer' : 'aww', 0.6);
    }
    view.shake *= 0.5;
    view.zoom = 0;
    view.frame(replay.ghost!, r.a, dt * replay.rate);
    audio.update(dt);
    if (
      !replay.playing ||
      (devs.some((d) => {
        const i = input.read(d);
        return i.jump || i.hit || i.touch || i.set;
      }) &&
        replaySkip())
    )
      endReplay();
    return;
  }
  acc += sim;
  let n = 0;
  while (acc >= DT && n++ < 14) {
    world.step(mode === 'match' ? devs.map((d) => input.read(d, behind())) : []);
    input.endFrame();
    acc -= DT;
    replay.record(world, world.events);
    for (const e of world.events) onEvent(e);
    world.events.length = 0;
  }
  if (acc > 0.1) acc = 0;
  if (world.phase === 'over' && mode !== 'match' && mode !== 'results' && mode !== 'pause') world = demo();
  if (keepIn > 0 && (keepIn -= sim) <= 0 && mode === 'match') replay.keep(world, keepWhy, keepSp, 0.45);
  view.behind = behind();
  if (!draw) {
    view.settle(world);
    if (world.phase === 'over') overAt = Math.max(overAt, 0.01);
    return;
  }
  view.cine = mode === 'title';
  view.close = opt.close && !q.has('wide');
  view.still = !opt.shake;
  view.frame(world, Math.min(1, acc / DT), mode === 'pause' ? 0 : dt * (slow < 1 ? 0.6 : 1));
  if (mode === 'match' && world.siege) ui.siege(world, opt[record()]);
  else if (mode === 'match' && world.drill) {
    ui.lesson(world, devs[0], solo);
    if (world.drillOk >= world.drill.need) {
      if (!opt.learned.includes(world.drill.id)) {
        opt.learned = [...opt.learned, world.drill.id];
        save();
        if (solo) ui.announce('Skill learned!', 'keep going, or pick another', 'gold');
      }
      lessonT += dt;
      if (lessonT > 2.4 && !solo) nextLesson();
    }
  }
  if (mode === 'match') {
    ui.frame(world, view, devs);
    if (overAt) {
      overAt += dt;
      if (overAt > 2.2) {
        overAt = 0;
        mode = 'results';
        finish();
      }
    }
  }
  audio.setTension(mode === 'match' ? Math.min(1, world.rally / 12 + (world.matchPoint() >= 0 ? 0.35 : 0)) : 0);
  audio.update(dt);
}
function handleNav(): void {
  checkPads();
  for (const { nav, dev } of input.takeNav()) {
    audio.unlock();
    if (mode === 'title') {
      audio.play('ok');
      mainMenu();
    } else if (mode === 'select') navSelect(nav, dev);
    else if (mode === 'match') {
      if (nav === 'start') pause();
      else if (nav === 'ok' && world.siege && devs.length === 1 && !same(dev, devs[0])) castles([devs[0], dev]);
    } else if (mode === 'photo') photoNav(nav);
    else if (mode === 'pause' && nav === 'start') resume();
    else if (!ui.nav(nav) && nav === 'back') ui.back();
  }
}
addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (mode === 'title') mainMenu();
  else if (mode === 'select') {
    const i = ui.cardAt(e);
    if (i >= 0) {
      const s = seats[0];
      if (partner !== null) {
        if (!taken(i)) {
          partner = i;
          navSelect('ok', s.dev);
        }
      } else if (!taken(i, s)) {
        s.pick = i;
        s.locked = false;
        navSelect('ok', s.dev);
      }
    }
  }
});
/** Seats whose controller has gone. Checked every frame, because some wireless pads vanish without telling the browser. */
function lost(): number[] {
  const on = input.pads().map((g) => g.index);
  return devs.flatMap((d, k) => (d.kind === 'pad' && !on.includes(d.index) ? [k] : []));
}
let lostN = 0;
const checkPads = (): void => {
  const n = mode === 'match' ? lost().length : 0;
  if (mode !== 'match') return;
  if (n > lostN) pause();
  lostN = n;
};
input.onPads = checkPads;
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'match') pause();
  audio.sleep(document.hidden);
});
addEventListener('blur', () => {
  if (mode === 'match' && !capture) pause();
});

if (q.has('venue')) {
  view.setVenue(q.get('venue') as 'beach');
  world.cfg.snow = q.get('venue') === 'snow';
}
if (q.has('styles')) world.cfg.styles = q.get('styles')!.split(',').map(Number);
if (q.has('lesson')) training(+q.get('lesson')!);
else if (q.has('demo')) {
  mode = 'match';
  view.mode = 'match';
  world.cfg.points = 11;
  ui.startHud(world);
} else title();
if (!capture) {
  let last = performance.now();
  let faults = 0;
  requestAnimationFrame(function loop(t) {
    requestAnimationFrame(loop);
    const dt = (t - last) / 1000;
    last = t;
    // One bad frame must never freeze the game: report it, drop any replay, carry on.
    try {
      input.poll(t / 1000);
      handleNav();
      watch(dt);
      advance(Math.min(0.05, dt));
    } catch (e) {
      if (faults++ < 5) console.error(e);
      if (replay.playing) endReplay();
    }
  });
}
// Hook used by the screenshot and timelapse tools: steps the game by an exact amount.
Object.assign(window, {
  __cap: {
    replay,
    castles: () => castles(),
    training: (n: number) => training(n, true),
    menu: () => mainMenu(),
    song: () => audio.playing,
    king: (n: number) => {
      tour = true;
      king = n;
      run = 5;
      seats = [{ dev: { kind: 'kb', set: 0 }, team: 0, pick: 0, locked: true }];
      partner = 1;
      board();
    },
    board: (n: number, wild = false) => {
      tour = true;
      king = 0;
      if (wild) {
        opt.wins ||= 1;
        opt.cup = 1;
        opt.wild = n;
      } else {
        opt.cup = 0;
        opt.tour = n;
      }
      seats = [{ dev: input.last, team: 0, pick: 0, locked: true }];
      partner = 1;
      board();
    },
    finish: () => finish(),
    advance: (dt: number) => {
      input.poll(performance.now() / 1000);
      handleNav();
      advance(dt);
    },
    skip: (dt: number) => {
      stop = 0;
      slowFor = 0;
      slow = 1;
      advance(dt, false);
      view.fx.clear();
      document.querySelectorAll('.rush').forEach((e) => e.remove());
    },
    view,
    input,
    ui,
    log,
    Audio,
    medals,
    get world() {
      return world;
    },
    get mode() {
      return mode;
    },
  },
});
