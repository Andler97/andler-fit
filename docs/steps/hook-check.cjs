#!/usr/bin/env node
// Checks the steps hook and card logic: node docs/steps/hook-check.cjs (exit 1 on any failure).
// useSteps / StepsSection (src/components/steps-card.tsx), src/lib/steps.ts and the coach's step line run on a
// stand-in React runtime (state, refs, callbacks, effects; re-render on set) with mocked expo-sensors (a pedometer
// over a list of step events), AsyncStorage, react-native (AppState, Platform), expo-router (focus) and a fake clock,
// on Sofia time. Nothing is rendered: it checks what the hook asks Core Motion for and what it hands the screen.
//
// Covered: iPhone only; no prompt until a tap; the week as 7 day spans plus a live watch that starts before the
// read; leaving the screen or the app stops the watch; overlapping refreshes and a slow older read; a refresh held
// at each of its waits while a newer refresh, leaving the screen, the app going to the background or hiding steps
// happens; midnight; a refusal; a failed read with access kept or lost; the goal (per user, edits during a refresh
// win); hiding and showing (also during a refresh); Profile's settings-only mode; which card shows on which day;
// the coach's line.
// Each guard in the hook was broken on purpose and made a check fail, except two that back up another: the
// generation check right after the saved choices load (the next one stops the same refresh) and the live watch's
// own (the state update checks again). STEPS_SRC=<dir> runs this against another copy of src, which is how those
// mutation checks ran.
process.env.TZ = 'Europe/Sofia';
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert/strict');
const ts = require('typescript');
const ROOT = process.env.STEPS_SRC || path.join(__dirname, '..', '..', 'src');

// ---------- fake clock ----------
const RealDate = Date;
const clock = { now: new RealDate(2026, 11, 20, 15, 0, 0).getTime() };
class FakeDate extends RealDate {
  constructor(...a) {
    if (a.length) super(...a);
    else super(clock.now);
  }
  static now() {
    return clock.now;
  }
}
global.Date = FakeDate;
const at = (y, m, d, h = 0, min = 0, s = 0) => new RealDate(y, m - 1, d, h, min, s).getTime();

// ---------- stand-in React (one component per runtime; re-renders on setState in a microtask) ----------
const depsEq = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
const current = { rt: null };
function runtime(component) {
  const slots = [];
  let idx = 0;
  let dirty = false;
  let pending = [];
  let alive = true;
  const rt = {
    value: null,
    renders: 0,
    render() {
      if (!alive) return;
      const prev = current.rt;
      current.rt = rt;
      idx = 0;
      dirty = false;
      rt.value = component();
      rt.renders++;
      current.rt = prev;
      const effs = pending;
      pending = [];
      for (const e of effs) e();
    },
    schedule() {
      if (dirty || !alive) return;
      dirty = true;
      queueMicrotask(() => dirty && rt.render());
    },
    unmount() {
      alive = false;
      for (const s of slots) if (s?.kind === 'effect' && s.cleanup) s.cleanup();
    },
    useState(init) {
      const i = idx++;
      if (!slots[i]) {
        const s = { kind: 'state', v: typeof init === 'function' ? init() : init };
        s.set = (v) => {
          const n = typeof v === 'function' ? v(s.v) : v;
          if (!Object.is(n, s.v)) {
            s.v = n;
            rt.schedule();
          }
        };
        slots[i] = s;
      }
      return [slots[i].v, slots[i].set];
    },
    useRef(init) {
      const i = idx++;
      if (!slots[i]) slots[i] = { kind: 'ref', r: { current: init } };
      return slots[i].r;
    },
    useCallback(fn, deps) {
      const i = idx++;
      const s = slots[i];
      if (s && depsEq(s.deps, deps)) return s.fn;
      slots[i] = { kind: 'cb', fn, deps };
      return fn;
    },
    useEffect(fn, deps) {
      const i = idx++;
      const s = slots[i];
      if (s && s.deps && depsEq(s.deps, deps)) return;
      if (!s) slots[i] = { kind: 'effect', deps: null, cleanup: null };
      pending.push(() => {
        const old = slots[i];
        if (old?.cleanup) old.cleanup();
        const c = fn();
        slots[i] = { kind: 'effect', deps, cleanup: typeof c === 'function' ? c : null };
      });
    },
  };
  return rt;
}
const ReactStub = {
  useState: (...a) => current.rt.useState(...a),
  useRef: (...a) => current.rt.useRef(...a),
  useCallback: (...a) => current.rt.useCallback(...a),
  useEffect: (...a) => current.rt.useEffect(...a),
};
const settle = async (n = 30) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};

// ---------- react-native, expo-router ----------
const platform = { os: 'ios' };
const appState = {
  fns: new Set(),
  addEventListener(_t, fn) {
    this.fns.add(fn);
    return { remove: () => this.fns.delete(fn) };
  },
  emit(s) {
    for (const f of [...this.fns]) f(s);
  },
};
const RN = {
  AppState: appState,
  Linking: { openSettings: async () => {} },
  Platform: {
    get OS() {
      return platform.os;
    },
  },
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
};
const focus = { on: true };
const Router = {
  useFocusEffect: (cb) => ReactStub.useEffect(() => (focus.on ? cb() : undefined), [cb, focus.on]),
};

// ---------- holds: a held call answers with what it would have said when it was made, once released ----------
const hold = { kind: null, skip: 0, p: null, release: null, held: 0 };
/** Hold the calls of one kind ('prefs', 'access' or 'read') after the first `skip` of them. */
function holdCalls(kind, skip = 0) {
  Object.assign(hold, { kind, skip, held: 0 });
  hold.p = new Promise((r) => (hold.release = r));
}
/** New calls go through again; the held ones still wait for hold.release(). */
const stopHolding = () => void (hold.kind = null);
async function maybeHold(kind) {
  if (hold.kind !== kind) return;
  if (hold.skip > 0) return void hold.skip--;
  hold.held++;
  await hold.p;
}

// ---------- expo-sensors: a pedometer over a list of step events ----------
const P = {
  available: true,
  status: 'undetermined', // 'granted' | 'denied' | 'undetermined'
  answer: 'granted', // what the user taps in the prompt
  prompts: 0,
  fail: false,
  events: [],
  queries: [],
  watchers: [],
  stepsBetween(s, e) {
    return this.events.filter((x) => x.t >= s && x.t < e).reduce((n, x) => n + x.n, 0);
  },
  active() {
    return this.watchers.filter((w) => !w.removed);
  },
};
const perm = () => ({ granted: P.status === 'granted', status: P.status, canAskAgain: P.status !== 'denied', expires: 'never' });
const Pedometer = {
  isAvailableAsync: async () => P.available,
  getPermissionsAsync: async () => {
    const answer = perm();
    await maybeHold('access');
    return answer;
  },
  requestPermissionsAsync: async () => {
    P.prompts++;
    if (P.status === 'undetermined') P.status = P.answer;
    return perm();
  },
  // Answers with the steps counted when asked; a held query delivers that answer late.
  getStepCountAsync: async (start, end) => {
    P.queries.push([start.getTime(), end.getTime()]);
    const steps = P.stepsBetween(start.getTime(), end.getTime());
    const slow = P.hold;
    if (slow) await slow;
    await maybeHold('read');
    if (P.fail) {
      if (P.failRevokes) P.status = 'denied'; // the read failed because Motion & Fitness was just switched off
      throw new Error('An error occurred while querying pedometer data');
    }
    return { steps };
  },
  watchStepCount: (cb) => {
    const w = { cb, start: clock.now, removed: false, remove() { this.removed = true; } };
    P.watchers.push(w);
    return w;
  },
};
/** n steps now; the clock moves on a second; live watchers get their running total since they started. */
function walk(n) {
  P.events.push({ t: clock.now, n });
  clock.now += 1000;
  for (const w of P.active()) w.cb({ steps: P.stepsBetween(w.start, clock.now) });
}

// ---------- AsyncStorage ----------
const store = new Map();
const gate = { p: null };
const wgate = { p: null };
const AsyncStorage = {
  // Reads what's stored when called; a held gate delivers it late (a slow read that started before a write).
  multiGet: async (keys) => {
    const snap = keys.map((k) => [k, store.has(k) ? store.get(k) : null]);
    if (gate.p) await gate.p;
    await maybeHold('prefs');
    return snap;
  },
  // Writes land when called; a held write gate makes the caller wait for the answer (a slow save).
  setItem: async (k, v) => {
    store.set(k, v);
    if (wgate.p) await wgate.p;
  },
  removeItem: async (k) => {
    store.delete(k);
    if (wgate.p) await wgate.p;
  },
};

// ---------- module loading ----------
const jsx = (type, props) => ({ type, props });
const kit = {
  Button: 'Button',
  Card: 'Card',
  Ionicons: 'Ionicons',
  ProgressBar: 'ProgressBar',
  SectionTitle: 'SectionTitle',
  confirmAsync: async (...a) => {
    kit.confirms.push(a);
    return kit.confirmAnswer;
  },
  confirms: [],
  confirmAnswer: true,
};
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    fileName: file,
  }).outputText;
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  cache.set(file, m.exports);
  m._compile(out, file);
  cache.set(file, m.exports);
  return m.exports;
}
const orig = Module._load;
Module._load = function (req, parent, isMain) {
  if (req === 'react') return ReactStub;
  if (req === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
  if (req === 'react-native') return RN;
  if (req === 'expo-router') return Router;
  if (req === 'expo-sensors') return { Pedometer };
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: AsyncStorage };
  if (req === 'react-native-svg') return { __esModule: true, default: 'Svg', Path: 'Path' };
  if (req === '@/components/kit') return kit;
  if (req === '@/components/steps-sheet') return { StepsSheet: 'StepsSheet' };
  if (req === '@/lib/theme') return { space: { xs: 6, sm: 10, md: 16, lg: 24, xl: 32 } };
  if (req === '@/providers/theme') return { makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) };
  if (req.startsWith('@/')) {
    const base = path.join(ROOT, req.slice(2));
    for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return load(base + ext);
  }
  return orig.apply(this, arguments);
};
global.__DEV__ = false;
const Card = load(path.join(ROOT, 'components/steps-card.tsx'));
const coach = load(path.join(ROOT, 'lib/coach.ts'));
const core = load(path.join(ROOT, 'lib/steps-core.ts'));

// ---------- helpers ----------
const UID = 'user-1';
function mountSteps(opts = { live: true }, uid = UID) {
  const rt = runtime(() => Card.useSteps(uid, opts));
  rt.render();
  return rt;
}
/** A week of history ending today (Sun 20 Dec 2026): noon events for the 6 days before, 4,200 by 09:00 today. */
function seedWeek() {
  P.events = [];
  const before = [6400, 11200, 8900, 0, 10050, 7600];
  P.events.push({ t: at(2026, 12, 13, 12), n: 99999 }); // 7 days back: outside the week
  before.forEach((n, i) => n && P.events.push({ t: at(2026, 12, 14 + i, 12), n }));
  P.events.push({ t: at(2026, 12, 20, 9), n: 4200 });
}
function reset() {
  clock.now = at(2026, 12, 20, 15, 0);
  platform.os = 'ios';
  Object.assign(P, { available: true, status: 'undetermined', answer: 'granted', prompts: 0, fail: false, failRevokes: false, failOnRelease: false, hold: null, queries: [], watchers: [] });
  seedWeek();
  store.clear();
  gate.p = null;
  wgate.p = null;
  hold.kind = null;
  focus.on = true;
  appState.fns.clear();
  kit.confirms = [];
  kit.confirmAnswer = true;
}

let passed = 0;
const failures = [];
async function test(name, fn) {
  reset();
  try {
    await fn();
    passed++;
  } catch (e) {
    failures.push(`✗ ${name}\n  ${(e.stack || e.message).split('\n').slice(0, 6).join('\n  ')}`);
  }
}

(async () => {
  await test('Android and web: no steps, no sensor calls', async () => {
    for (const os of ['android', 'web']) {
      platform.os = os;
      P.status = 'granted';
      const rt = mountSteps();
      await settle();
      assert.equal(rt.value.available, false, os);
      assert.equal(rt.value.access, null, os);
      assert.equal(rt.value.counts, null, os);
      assert.equal(P.queries.length + P.watchers.length, 0, os);
      rt.unmount();
    }
  });

  await test('iPhone, never asked: "ask", nothing read, no prompt until a tap', async () => {
    const rt = mountSteps();
    await settle();
    assert.equal(rt.value.available, true);
    assert.equal(rt.value.access, 'ask');
    assert.equal(rt.value.counts, null);
    assert.equal(P.prompts, 0);
    assert.equal(P.queries.length, 0);
    assert.equal(P.watchers.length, 0);
    rt.unmount();
  });

  await test('Show my steps: one prompt, then the week (7 spans) and a live watch', async () => {
    const rt = mountSteps();
    await settle();
    await rt.value.ask();
    await settle();
    assert.equal(P.prompts, 1);
    assert.equal(rt.value.access, 'granted');
    assert.equal(P.queries.length, 7);
    assert.deepEqual(P.queries[0], [at(2026, 12, 14), at(2026, 12, 15)], 'oldest day, midnight to midnight');
    assert.deepEqual(P.queries[6], [at(2026, 12, 20), clock.now], 'today up to now');
    assert.deepEqual(rt.value.counts, {
      '2026-12-14': 6400,
      '2026-12-15': 11200,
      '2026-12-16': 8900,
      '2026-12-17': 0,
      '2026-12-18': 10050,
      '2026-12-19': 7600,
      '2026-12-20': 4200,
    });
    assert.equal(P.active().length, 1);
    rt.unmount();
    assert.equal(P.active().length, 0, 'unmount stops the watch');
  });

  await test('Live steps add to today only, without double counting', async () => {
    P.status = 'granted';
    const rt = mountSteps();
    await settle();
    walk(120);
    await settle();
    walk(35);
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4355);
    assert.equal(rt.value.counts['2026-12-19'], 7600);
    // A fresh read (pull to refresh) agrees with the live total.
    await rt.value.refresh();
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4355);
    walk(10);
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4365);
    assert.equal(P.active().length, 1, 'one watch after the refresh');
    rt.unmount();
  });

  await test('Leaving the screen stops the watch; coming back reads again', async () => {
    P.status = 'granted';
    const rt = mountSteps();
    await settle();
    focus.on = false;
    rt.render();
    await settle();
    assert.equal(P.active().length, 0, 'blur stops');
    P.events.push({ t: clock.now, n: 500 }); // walked with Today closed
    clock.now += 60000;
    focus.on = true;
    rt.render();
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4700);
    assert.equal(P.active().length, 1);
    rt.unmount();
  });

  await test('Background stops the watch; back in the app reads again', async () => {
    P.status = 'granted';
    const rt = mountSteps();
    await settle();
    appState.emit('background');
    assert.equal(P.active().length, 0);
    P.events.push({ t: clock.now, n: 800 });
    clock.now += 60000;
    appState.emit('active');
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 5000);
    assert.equal(P.active().length, 1);
    rt.unmount();
  });

  await test('Overlapping refreshes: the last one wins, one watch', async () => {
    P.status = 'granted';
    const rt = mountSteps();
    appState.emit('active');
    appState.emit('active');
    const r = rt.value.refresh();
    appState.emit('active');
    await r;
    await settle();
    assert.equal(P.active().length, 1);
    walk(5);
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4205);
    rt.unmount();
  });

  await test('A slow read from an older refresh doesn’t replace a newer one', async () => {
    P.status = 'granted';
    const rt = mountSteps();
    await settle();
    let release;
    P.hold = new Promise((r) => (release = r));
    appState.emit('active'); // refresh A: its 7 queries are slow
    await settle(10);
    P.hold = null;
    walk(300);
    appState.emit('active'); // refresh B reads 4,500 and watches from here
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4500);
    release(); // A's old answer (4,200) arrives last
    await settle();
    walk(5);
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4505);
    assert.equal(P.active().length, 1);
    rt.unmount();
  });

  // A refresh is stopped at each of its waits while something newer happens; when its wait ends it must change nothing.
  const stops = {
    prefs: () => holdCalls('prefs'),
    access: () => holdCalls('access'),
    read: () => holdCalls('read'),
    'failed read': () => {
      holdCalls('read');
      P.failOnRelease = true;
    },
    'access check after a failed read': () => {
      P.fail = true;
      holdCalls('access', 1);
    },
  };
  const interrupts = {
    'a newer refresh': async (rt) => void rt.value.refresh(),
    'leaving the screen': async (rt) => {
      focus.on = false;
      rt.render();
    },
    'the app going to the background': async () => appState.emit('background'),
    'hiding steps': async (rt) => rt.value.setHidden(true),
  };
  const resume = {
    'a newer refresh': async () => {},
    'leaving the screen': async (rt) => {
      focus.on = true;
      rt.render();
    },
    'the app going to the background': async () => appState.emit('active'),
    'hiding steps': async (rt) => rt.value.setHidden(false),
  };
  for (const [where, stop] of Object.entries(stops)) {
    for (const [what, interrupt] of Object.entries(interrupts)) {
      await test(`A refresh stopped at its ${where} by ${what} changes nothing when it goes on`, async () => {
        P.status = 'granted';
        const rt = mountSteps();
        await settle();
        stop();
        void rt.value.refresh();
        await settle(10);
        assert.ok(hold.held > 0, 'the refresh is waiting');
        stopHolding();
        P.fail = false;
        await interrupt(rt);
        await settle();
        const watching = what === 'a newer refresh' ? 1 : 0;
        if (P.failOnRelease) P.fail = true;
        hold.release(); // the old refresh goes on
        await settle();
        P.fail = false;
        assert.equal(P.active().length, watching, 'watches after the old refresh went on');
        assert.equal(rt.value.failed, false);
        assert.equal(rt.value.hidden, what === 'hiding steps');
        await resume[what](rt);
        await settle();
        assert.equal(P.active().length, 1);
        walk(5);
        await settle();
        assert.equal(rt.value.counts['2026-12-20'], 4205);
        assert.equal(rt.value.failed, false);
        rt.unmount();
      });
    }
  }

  await test('Past midnight: the next step starts the new day, yesterday keeps its steps', async () => {
    P.status = 'granted';
    clock.now = at(2026, 12, 20, 23, 59, 0);
    const rt = mountSteps();
    await settle();
    walk(50);
    await settle();
    assert.equal(rt.value.counts['2026-12-20'], 4250);
    clock.now = at(2026, 12, 21, 0, 0, 10);
    walk(30);
    await settle();
    assert.equal(rt.value.counts['2026-12-21'], 30, 'the new day');
    assert.equal(rt.value.counts['2026-12-20'], 4250, 'yesterday, whole');
    assert.equal(rt.value.counts['2026-12-14'], undefined, 'the oldest day moved on');
    assert.equal(P.active().length, 1);
    walk(20);
    await settle();
    assert.equal(rt.value.counts['2026-12-21'], 50);
    rt.unmount();
  });

  await test('Refused: "blocked", nothing read, no second prompt', async () => {
    P.answer = 'denied';
    const rt = mountSteps();
    await settle();
    await rt.value.ask();
    await settle();
    assert.equal(rt.value.access, 'blocked');
    assert.equal(P.queries.length, 0);
    await rt.value.ask();
    await settle();
    assert.equal(P.prompts, 2, 'requested again (iOS shows nothing the second time)');
    assert.equal(P.status, 'denied');
    rt.unmount();
  });

  await test('A failed read: "failed" while granted; "blocked" when access went away', async () => {
    P.status = 'granted';
    P.fail = true;
    const rt = mountSteps();
    await settle();
    assert.equal(rt.value.failed, true);
    assert.equal(P.active().length, 0, 'no watch after a failed read');
    P.fail = false;
    await rt.value.refresh();
    await settle();
    assert.equal(rt.value.failed, false);
    assert.equal(rt.value.counts['2026-12-20'], 4200);
    P.fail = true;
    P.failRevokes = true; // still "granted" when the refresh starts; the read fails as access goes away
    appState.emit('active');
    await settle();
    assert.equal(rt.value.access, 'blocked');
    assert.equal(rt.value.failed, false, 'Settings card, not "unavailable"');
    assert.equal(P.active().length, 0);
    rt.unmount();
  });

  await test('The goal: snapped, saved per user, read back; bad saved values fall back', async () => {
    P.status = 'granted';
    const rt = mountSteps();
    await settle();
    assert.equal(rt.value.goal, 10000);
    rt.value.setGoal(7300);
    await settle();
    assert.equal(rt.value.goal, 7500);
    assert.equal(store.get('andlerfit:step-goal:user-1'), '7500');
    rt.unmount();
    const again = mountSteps();
    await settle();
    assert.equal(again.value.goal, 7500);
    again.unmount();
    const other = mountSteps({ live: true }, 'user-2');
    await settle();
    assert.equal(other.value.goal, 10000, 'another user on the phone has their own');
    other.unmount();
    store.set('andlerfit:step-goal:user-1', 'garbage');
    const bad = mountSteps();
    await settle();
    assert.equal(bad.value.goal, 10000);
    bad.unmount();
  });

  await test('A goal change during a refresh isn’t overwritten by what it read', async () => {
    P.status = 'granted';
    store.set('andlerfit:step-goal:user-1', '10000');
    const rt = mountSteps();
    await settle();
    let open;
    gate.p = new Promise((r) => (open = r));
    appState.emit('active'); // refresh waits on storage
    await settle(5);
    rt.value.setGoal(12000);
    await settle(5);
    gate.p = null;
    open();
    await settle();
    assert.equal(rt.value.goal, 12000);
    assert.equal(store.get('andlerfit:step-goal:user-1'), '12000');
    rt.unmount();
  });

  await test('Hide and show: stops the watch, kept across launches, reads again when shown', async () => {
    P.status = 'granted';
    const rt = mountSteps();
    await settle();
    await rt.value.setHidden(true);
    await settle();
    assert.equal(rt.value.hidden, true);
    assert.equal(P.active().length, 0);
    assert.equal(store.get('andlerfit:steps-hidden:user-1'), '1');
    rt.unmount();
    const next = mountSteps();
    await settle();
    assert.equal(next.value.hidden, true);
    assert.equal(P.active().length, 0, 'hidden: no watch on launch');
    const q = P.queries.length;
    await next.value.setHidden(false);
    await settle();
    assert.equal(next.value.hidden, false);
    assert.equal(store.has('andlerfit:steps-hidden:user-1'), false);
    assert.equal(P.queries.length, q + 7);
    assert.equal(P.active().length, 1);
    next.unmount();
  });

  await test('Showing steps during a refresh: the refresh that read "hidden" doesn’t hide them again', async () => {
    P.status = 'granted';
    store.set('andlerfit:steps-hidden:user-1', '1');
    const rt = mountSteps();
    await settle();
    assert.equal(rt.value.hidden, true);
    let openRead, openWrite;
    gate.p = new Promise((r) => (openRead = r));
    appState.emit('active'); // this refresh has read "hidden" and waits on storage
    await settle(5);
    wgate.p = new Promise((r) => (openWrite = r));
    const showing = rt.value.setHidden(false); // its save is slow, so its own refresh hasn't started
    await settle(5);
    assert.equal(rt.value.hidden, false);
    gate.p = null;
    openRead();
    await settle();
    assert.equal(rt.value.hidden, false, 'the older refresh hid them again');
    wgate.p = null;
    openWrite();
    await showing;
    await settle();
    assert.equal(rt.value.hidden, false);
    assert.equal(P.active().length, 1);
    assert.equal(rt.value.counts?.['2026-12-20'], 4200);
    rt.unmount();
  });

  await test('Profile (live off): permission and choices only; never reads or watches', async () => {
    P.status = 'granted';
    const rt = mountSteps({ live: false });
    await settle();
    assert.equal(rt.value.access, 'granted');
    assert.equal(rt.value.counts, null);
    assert.equal(P.queries.length + P.watchers.length, 0);
    rt.unmount();
  });

  await test('Profile while hidden still knows iOS has to ask (for the switch to prompt)', async () => {
    store.set('andlerfit:steps-hidden:user-1', '1');
    const rt = mountSteps({ live: false });
    await settle();
    assert.equal(rt.value.hidden, true);
    assert.equal(rt.value.access, 'ask');
    rt.unmount();
  });

  // ---------- StepsSection: which card, on which day ----------
  const section = (steps, day, today = '2026-12-20') => {
    const rt = runtime(() => Card.StepsSection({ steps, day, today, guard: (f) => f() }));
    rt.render();
    return rt.value;
  };
  const base = {
    available: true,
    access: 'granted',
    hidden: false,
    goal: 10000,
    counts: { '2026-12-20': 4200 },
    failed: false,
    refresh: async () => {},
    ask: async () => {},
    setGoal: () => {},
    setHidden: async () => {},
  };
  const cardOf = (tree) => tree?.props.children.filter(Boolean).map((c) => c.type.name ?? c.type);

  await test('Section: counts on the 7 days the phone keeps; nothing before or ahead', async () => {
    assert.deepEqual(cardOf(section(base, '2026-12-20')), ['SectionTitle', 'StepsCountCard', 'StepsSheet']);
    assert.deepEqual(cardOf(section(base, '2026-12-14')), ['SectionTitle', 'StepsCountCard', 'StepsSheet']);
    assert.equal(section(base, '2026-12-13'), null);
    assert.equal(section(base, '2026-12-21'), null);
  });

  await test('Section: ask and Settings only on today; failed read; hidden, unknown or Android: nothing', async () => {
    assert.deepEqual(cardOf(section({ ...base, access: 'ask' }, '2026-12-20')), ['SectionTitle', 'StepsAskCard']);
    assert.equal(section({ ...base, access: 'ask' }, '2026-12-19'), null);
    assert.deepEqual(cardOf(section({ ...base, access: 'blocked' }, '2026-12-20')), ['SectionTitle', 'StepsOffCard']);
    assert.equal(section({ ...base, access: 'blocked' }, '2026-12-18'), null);
    assert.deepEqual(cardOf(section({ ...base, failed: true }, '2026-12-19')), ['SectionTitle', 'StepsFailedCard', 'StepsSheet']);
    assert.equal(section({ ...base, hidden: true }, '2026-12-20'), null);
    assert.equal(section({ ...base, access: null }, '2026-12-20'), null);
    assert.equal(section({ ...base, available: false }, '2026-12-20'), null);
    assert.equal(section({ ...base, available: null }, '2026-12-20'), null);
  });

  await test('Section: "Not now" asks first, and hides only on yes (not a red button)', async () => {
    let hidden = null;
    const steps = { ...base, access: 'ask', setHidden: async (v) => void (hidden = v) };
    const card = section(steps, '2026-12-20').props.children[1];
    kit.confirmAnswer = false;
    await card.props.onHide();
    assert.equal(hidden, null);
    kit.confirmAnswer = true;
    await card.props.onHide();
    assert.equal(hidden, true);
    assert.deepEqual(kit.confirms[0], ['Hide steps?', 'You can show them again in Profile.', 'Hide', false]);
  });

  // ---------- coach ----------
  await test('Coach: the step line comes after the diary lines and before the app tips', async () => {
    const lines = (steps) =>
      coach.todayLines({ kcal: 900, target: 2000, protein: 60, proteinTarget: 150, entries: 3, hour: 14, steps });
    const ids = (steps) => lines(steps).map((l) => l.id);
    assert.deepEqual(ids(null).slice(0, 3), ['today.toGo', 'today.protein', 'tip.addFood']);
    assert.deepEqual(ids({ count: 4200, goal: 10000 }).slice(0, 4), ['today.toGo', 'today.protein', 'today.steps', 'tip.addFood']);
    const far = lines({ count: 4201, goal: 10000 })[2];
    assert.equal(far.text, 'About 5,800 steps to your goal. A brisk 10-minute walk is roughly 1,000.');
    assert.equal(lines({ count: 4250, goal: 10000 })[2].text, far.text, 'same line for a few more steps');
    assert.equal(lines({ count: 9100, goal: 10000 })[2].id, 'today.stepsClose');
    assert.equal(lines({ count: 10000, goal: 10000 })[2].id, 'today.stepsDone');
    assert.equal(lines({ count: 15000, goal: 10000 })[2].pose, 'cheer');
  });

  if (failures.length) {
    console.error(failures.join('\n'));
    console.error(`${failures.length} failed, ${passed} passed.`);
    process.exit(1);
  }
  console.log(`${passed} checks passed.`);
})().catch((e) => {
  console.error('CRASH', e);
  process.exit(1);
});
