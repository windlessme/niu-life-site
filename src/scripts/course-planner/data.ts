// 選課試排: the same course lists the app reads, from niu-app-android's
// course-data (built by course-data/scripts/scrape.py). Keep the rules here
// in step with the app's lib/features/course_planner/planner_data.dart.

export const DATA_ROOT = 'https://raw.githubusercontent.com/windlessme/niu-app-android/main/course-data/';
export const DAYS = ['一', '二', '三', '四', '五', '六', '日'];

export interface Period { id: string; label: string; time: string }
export type Slot = [day: number, period: string, room: string];

export interface Course {
  id: string;
  code: string;
  name: string;
  english: string;
  teacher: string;
  coTeachers: string;
  department: string;
  classes: string[];
  openTo: string[];
  slots: Slot[];
  credits: number | null;
  type: string;
  span: string;
  limit: number | null;
  enrolled: number | null;
  englishTaught: boolean;
  distance: boolean;
  remark: string;
  objective: string;
  prerequisite: string;
}

export interface Catalog {
  term: string;
  generatedAt: Date | null;
  periods: Period[];
  courses: Course[];
  byId: Map<string, Course>;
  haystack: Map<string, string>;
}

const text = (v: unknown) => (v == null ? '' : String(v).trim());
const texts = (v: unknown) => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);
const num = (v: unknown) => (typeof v === 'number' ? v : null);

function course(json: Record<string, unknown>): Course {
  return {
    id: text(json.id),
    code: text(json.code),
    name: text(json.name),
    english: text(json.english),
    teacher: text(json.teacher),
    coTeachers: text(json.coTeachers),
    department: text(json.department),
    classes: texts(json.classes),
    openTo: texts(json.openTo),
    slots: (Array.isArray(json.slots) ? json.slots : [])
      .filter((s): s is unknown[] => Array.isArray(s) && s.length >= 3 && typeof s[0] === 'number')
      .map((s) => [s[0] as number, String(s[1]), String(s[2])]),
    credits: num(json.credits),
    type: text(json.type),
    span: text(json.span),
    limit: num(json.limit),
    enrolled: num(json.enrolled),
    englishTaught: json.englishTaught === true,
    distance: json.distance === true,
    remark: text(json.remark),
    objective: text(json.objective),
    prerequisite: text(json.prerequisite),
  };
}

export async function loadCatalog(): Promise<Catalog> {
  const index = await (await fetch(`${DATA_ROOT}index.json`, { cache: 'no-cache' })).json();
  const entry = index?.terms?.[0];
  if (!entry?.path) throw new Error('No terms');
  const json = await (await fetch(`${DATA_ROOT}${entry.path}`, { cache: 'no-cache' })).json();
  const courses: Course[] = (json.courses ?? []).map(course);
  const generated = json.generatedAt ? new Date(json.generatedAt) : null;
  return {
    term: text(json.term),
    generatedAt: generated && !isNaN(generated.getTime()) ? generated : null,
    periods: (json.periods ?? []).map((p: Record<string, unknown>) => ({ id: text(p.id), label: text(p.label), time: text(p.time) })),
    courses,
    byId: new Map(courses.map((c) => [c.id, c])),
    haystack: new Map(courses.map((c) => [
      c.id,
      [c.name, c.english, c.teacher, c.coTeachers, c.code, c.department, ...c.classes, ...c.openTo].join(' ').toLowerCase(),
    ])),
  };
}

/** 1152 → 115 學年度第 2 學期. */
export const termLabel = (term: string) => (term.length === 4 ? `${term.slice(0, 3)} 學年度第 ${term.slice(3)} 學期` : term);

export const isGeneral = (c: Course) => c.department.includes('通識') || c.classes.some((x) => x.startsWith('通識'));

const key = (day: number, period: string) => `${day}:${period}`;
export const times = (c: Course) => new Set(c.slots.map(([d, p]) => key(d, p)));

export const shortPeriod = (p: Period) => (p.label === '特早課' ? '早' : p.id);

/** 二 1-3、四 5-6, in the catalog's period order. */
export function timeText(c: Course, periods: Period[]): string {
  const order = periods.map((p) => p.id);
  const short = (id: string) => {
    const p = periods.find((x) => x.id === id);
    return p ? shortPeriod(p) : id;
  };
  const parts: string[] = [];
  for (let day = 1; day <= 7; day++) {
    const ids = [...new Set(c.slots.filter(([d]) => d === day).map(([, p]) => p))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    if (!ids.length) continue;
    const runs: string[] = [];
    let start = 0;
    for (let i = 1; i <= ids.length; i++) {
      if (i < ids.length && order.indexOf(ids[i]) === order.indexOf(ids[i - 1]) + 1) continue;
      runs.push(start === i - 1 ? short(ids[start]) : `${short(ids[start])}-${short(ids[i - 1])}`);
      start = i;
    }
    parts.push(`${DAYS[day - 1]} ${runs.join(',')}`);
  }
  return parts.join('、');
}

export const rooms = (c: Course) => [...new Set(c.slots.map(([, , r]) => r))];

/** Periods 1–8 always, 特早課 and the evening only when planned. */
export function shownPeriods(catalog: Catalog, plan: Course[]): Period[] {
  const used = new Set(plan.flatMap((c) => c.slots.map(([, p]) => p)));
  return catalog.periods.filter((p) => {
    const n = Number(p.id);
    return (Number.isInteger(n) && n >= 1 && n <= 8) || used.has(p.id);
  });
}

export interface Filter { kind: '' | '必修' | '選修' | '通識'; day: number; freeOnly: boolean }

export function search(catalog: Catalog, query: string, filter: Filter, busy: Set<string>): Course[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return catalog.courses.filter((c) => {
    const hay = catalog.haystack.get(c.id) ?? '';
    if (!words.every((w) => hay.includes(w))) return false;
    if (filter.day && !c.slots.some(([d]) => d === filter.day)) return false;
    if (filter.kind === '通識' && !isGeneral(c)) return false;
    if ((filter.kind === '必修' || filter.kind === '選修') && (c.type !== filter.kind || isGeneral(c))) return false;
    if (filter.freeOnly && [...times(c)].some((t) => busy.has(t))) return false;
    return true;
  });
}

/** Slot key → the planned courses meeting there, for slots with two or more. */
export function clashes(plan: Course[]): Map<string, Course[]> {
  const at = new Map<string, Course[]>();
  for (const c of plan) for (const t of times(c)) at.set(t, [...(at.get(t) ?? []), c]);
  return new Map([...at].filter(([, list]) => list.length > 1));
}

export const slotKey = key;

/** https://niu-life.app/plan?t=1152&c=A19S67YX.A19S6MQ0 */
export const planLink = (term: string, ids: string[]) =>
  `https://niu-life.app/plan?${new URLSearchParams({ t: term, c: ids.join('.') })}`;

/** A plan link's term and courses, or null; keys are checked by shape only. */
export function parsePlan(params: URLSearchParams): { term: string; ids: string[] } | null {
  const term = params.get('t') ?? '';
  const ids = (params.get('c') ?? '').split('.').filter(Boolean);
  if (!/^\d{4}$/.test(term) || !ids.length || ids.length > 40 || !ids.every((id) => /^[A-Z0-9]{4,16}$/.test(id))) return null;
  return { term, ids };
}

/** The school's syllabus page, opened through outside.aspx as anyone. */
export function syllabusAddress(id: string): string {
  const page = `/Application/TKE/PRG/PRG1100_02.aspx?OP=Y&PKNO=${id}`;
  let bytes = '';
  for (const ch of page) {
    const unit = ch.charCodeAt(0);
    bytes += String.fromCharCode(unit & 0xff, unit >> 8);
  }
  return `https://acade.niu.edu.tw/NIU/outside.aspx?${new URLSearchParams({ mainPage: btoa(bytes) })}`;
}

