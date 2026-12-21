import QRCode from 'qrcode';
import {
  DAYS, clashes, isGeneral, loadCatalog, parsePlan, planLink, rooms, search, shownPeriods, shortPeriod,
  slotKey, syllabusAddress, termLabel, timeText, times, type Catalog, type Course, type Filter,
} from './data';

/** Results drawn per page; reaching the end of the list draws another. */
const PAGE = 100;

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c != null && c !== false) el.append(c);
  return el;
}

const storage = {
  read(term: string): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(`coursePlanner.${term}`) ?? '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch { return []; }
  },
  write(term: string, ids: string[]) {
    try { localStorage.setItem(`coursePlanner.${term}`, JSON.stringify(ids)); } catch { /* private mode */ }
  },
};

const num = (n: number) => String(n);

export async function start(root: HTMLElement) {
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const meta = $<HTMLElement>('.cp-meta');
  const status = $<HTMLElement>('.cp-status');
  const toast = $<HTMLElement>('.cp-toast');
  const shareButton = $<HTMLButtonElement>('.cp-share');
  const scanButton = $<HTMLButtonElement>('.cp-scan');
  const input = $<HTMLInputElement>('.cp-query');
  const results = $<HTMLElement>('.cp-results');
  const resultCount = $<HTMLElement>('.cp-count');
  const kinds = $<HTMLElement>('.cp-kinds');
  const days = $<HTMLElement>('.cp-days');
  const free = $<HTMLInputElement>('.cp-free');
  const summary = $<HTMLElement>('.cp-summary');
  const week = $<HTMLElement>('.cp-week');
  const list = $<HTMLElement>('.cp-list');
  const dialog = $<HTMLDialogElement>('.cp-dialog');
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('.cp-tab')];

  let catalog: Catalog;
  try {
    catalog = await loadCatalog();
  } catch {
    status.textContent = '暫時無法讀取課程資料，請稍後重新整理。';
    return;
  }
  status.remove();
  root.classList.add('ready');

  let plan = storage.read(catalog.term).filter((id) => catalog.byId.has(id));
  let query = '';
  let filter: Filter = { kind: '', day: 0, freeOnly: false };
  let toastTimer = 0;
  let shown = PAGE;
  const more = h('li', { class: 'cp-more', 'aria-hidden': 'true' });

  const planned = () => plan.map((id) => catalog.byId.get(id)!).filter(Boolean);
  const save = () => storage.write(catalog.term, plan);

  const updated = catalog.generatedAt;
  meta.textContent = `${termLabel(catalog.term)}・${catalog.courses.length} 門課` +
    (updated ? `・資料更新於 ${updated.getMonth() + 1}/${updated.getDate()}` : '');

  function showToast(message: string, undo?: () => void) {
    clearTimeout(toastTimer);
    toast.replaceChildren(h('span', {}, message));
    if (undo) toast.append(h('button', { type: 'button', onclick: () => { undo(); toast.hidden = true; } }, '復原'));
    toast.hidden = false;
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 4000);
  }

  function toggle(c: Course) {
    if (plan.includes(c.id)) plan = plan.filter((id) => id !== c.id);
    else plan = [...plan, c.id];
    save();
    render();
  }

  // ── Dialogs ──────────────────────────────────────────────────────────
  function open(title: string, ...body: Child[]) {
    dialog.replaceChildren(
      h('div', { class: 'cp-dialog-head' },
        h('h2', {}, title),
        h('button', { type: 'button', class: 'cp-icon', 'aria-label': '關閉', onclick: () => dialog.close() }, '✕')),
      h('div', { class: 'cp-dialog-body' }, ...body),
    );
    if (!dialog.open) dialog.showModal();
  }
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  function details(c: Course) {
    const inPlan = plan.includes(c.id);
    const mine = times(c);
    const clashWith = planned().filter((p) => p.id !== c.id && [...times(p)].some((t) => mine.has(t)));
    const row = (label: string, value: string) => value ? h('div', { class: 'cp-kv' }, h('dt', {}, label), h('dd', {}, value)) : null;
    open(c.name,
      c.english ? h('p', { class: 'cp-english' }, c.english) : null,
      h('div', { class: 'cp-badges' },
        isGeneral(c) ? h('span', { class: 'cp-badge accent' }, '通識') : c.type ? h('span', { class: `cp-badge${c.type === '必修' ? ' accent' : ''}` }, c.type) : null,
        c.credits != null ? h('span', { class: 'cp-badge' }, `${num(c.credits)} 學分`) : null,
        c.englishTaught ? h('span', { class: 'cp-badge' }, '全英語') : null,
        c.distance ? h('span', { class: 'cp-badge' }, '遠距') : null),
      clashWith.length ? h('p', { class: 'cp-alert' }, `和試排裡的${clashWith.map((x) => `「${x.name}」`).join('、')}衝堂`) : null,
      h('dl', { class: 'cp-kvs' },
        row('老師', c.teacher), row('合授', c.coTeachers),
        row('時間', timeText(c, catalog.periods)), row('教室', rooms(c).join('、')),
        row('課號', c.code), row('開課系所', c.department), row('開課班級', c.classes.join('、')),
        c.limit != null ? row('人數', c.enrolled == null ? `上限 ${c.limit} 人` : `${c.enrolled} / ${c.limit} 人（資料更新時）`) : null,
        row('備註', c.remark), row('先修科目', c.prerequisite)),
      c.objective ? h('div', { class: 'cp-objective' }, h('h3', {}, '教學目標'), h('p', {}, c.objective)) : null,
      h('div', { class: 'cp-dialog-actions' },
        h('button', {
          type: 'button', class: 'pill pill-solid',
          onclick: () => {
            dialog.close();
            toggle(c);
            showToast(`已${inPlan ? '移出' : '加入'}「${c.name}」`, () => toggle(c));
          },
        }, inPlan ? '移出試排' : '加入試排'),
        h('a', { class: 'pill', href: syllabusAddress(c.id), target: '_blank', rel: 'noopener' }, '完整課程大綱')),
    );
  }

  async function share() {
    const link = planLink(catalog.term, plan);
    const canvas = h('canvas', { class: 'cp-qr', 'aria-label': '試排的 QR Code' });
    await QRCode.toCanvas(canvas, link, { width: 240, margin: 1, color: { dark: '#15171c', light: '#ffffff' } });
    const field = h('input', { class: 'cp-link', readonly: true, value: link, onfocus: (e: Event) => (e.target as HTMLInputElement).select() });
    open('分享試排',
      h('p', { class: 'cp-hint' }, `同學用相機或 NIU-Life 掃描，或打開連結，就能匯入這 ${plan.length} 門課。`),
      canvas,
      field,
      h('div', { class: 'cp-dialog-actions' },
        h('button', {
          type: 'button', class: 'pill pill-solid',
          onclick: async () => {
            try { await navigator.clipboard.writeText(link); showToast('已複製連結'); } catch { field.select(); }
          },
        }, '複製連結'),
        'share' in navigator ? h('button', {
          type: 'button', class: 'pill',
          onclick: () => navigator.share({ title: '我的選課試排', text: `我的 ${termLabel(catalog.term)}試排`, url: link }).catch(() => {}),
        }, '傳送') : null),
    );
  }

  function receive(shared: { term: string; ids: string[] }) {
    if (shared.term !== catalog.term) {
      showToast(`這份試排是 ${shared.term} 學期的，和目前的課程資料不同`);
      return;
    }
    const known = shared.ids.filter((id) => catalog.byId.has(id));
    if (!known.length) { showToast('找不到這份試排裡的課程'); return; }
    const missing = shared.ids.length - known.length;
    const apply = (replace: boolean) => {
      plan = replace ? known : [...plan, ...known.filter((id) => !plan.includes(id))];
      save();
      dialog.close();
      selectTab('plan');
      render();
    };
    open(`匯入 ${known.length} 門課？`,
      h('ul', { class: 'cp-import' }, ...known.slice(0, 8).map((id) => {
        const c = catalog.byId.get(id)!;
        return h('li', {}, c.name, h('small', {}, [c.teacher, timeText(c, catalog.periods)].filter(Boolean).join('・')));
      }),
        known.length > 8 ? h('li', {}, `…還有 ${known.length - 8} 門`) : null),
      missing ? h('p', { class: 'cp-hint' }, `有 ${missing} 門課已經不在課程資料裡。`) : null,
      h('div', { class: 'cp-dialog-actions' },
        h('button', { type: 'button', class: 'pill pill-solid', onclick: () => apply(true) }, plan.length ? '取代我的試排' : '匯入'),
        plan.length ? h('button', { type: 'button', class: 'pill', onclick: () => apply(false) }, '加進我的試排') : null),
    );
  }

  // Camera scanning where the browser can read QR codes itself (Chrome on
  // Android and desktop); elsewhere the phone's camera opens the link.
  const Detector = (window as unknown as { BarcodeDetector?: new (o: object) => { detect(v: CanvasImageSource): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (Detector) scanButton.hidden = false;
  async function scan() {
    if (!Detector) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    } catch {
      showToast('無法使用相機');
      return;
    }
    const video = h('video', { class: 'cp-video', playsInline: true, muted: true });
    video.srcObject = stream;
    const detector = new Detector({ formats: ['qr_code'] });
    let running = true;
    const stop = () => { running = false; stream.getTracks().forEach((t) => t.stop()); };
    dialog.addEventListener('close', stop, { once: true });
    open('掃描試排', h('p', { class: 'cp-hint' }, '對準同學分享的試排 QR Code。'), video);
    await video.play().catch(() => {});
    while (running) {
      try {
        for (const code of await detector.detect(video)) {
          const url = new URL(code.rawValue);
          const shared = url.host === 'niu-life.app' && url.pathname.replace(/\/$/, '') === '/plan' ? parsePlan(url.searchParams) : null;
          if (shared) { stop(); receive(shared); return; }
        }
      } catch { /* not a URL, or the frame was not ready */ }
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  // ── Rendering ────────────────────────────────────────────────────────
  function selectTab(name: 'plan' | 'search') {
    root.dataset.tab = name;
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.tab === name));
  }

  function courseRow(c: Course, trailing: Node) {
    return h('li', { class: 'cp-row' },
      h('button', { type: 'button', class: 'cp-row-main', onclick: () => details(c) },
        h('strong', {}, c.name),
        h('span', {}, [c.teacher, timeText(c, catalog.periods), c.credits != null ? `${num(c.credits)} 學分` : '', isGeneral(c) ? '通識' : c.type].filter(Boolean).join('・'))),
      trailing);
  }

  function renderSearch() {
    const busy = new Set(planned().flatMap((c) => [...times(c)]));
    const found = search(catalog, query, filter, busy);
    resultCount.textContent = `${found.length} 門課`;
    results.replaceChildren(...found.slice(0, shown).map((c) => {
      const inPlan = plan.includes(c.id);
      return courseRow(c, h('button', {
        type: 'button', class: `cp-add${inPlan ? ' on' : ''}`,
        'aria-label': inPlan ? `把「${c.name}」移出試排` : `把「${c.name}」加入試排`,
        title: inPlan ? '移出試排' : '加入試排',
        onclick: () => toggle(c),
      }, inPlan ? '✓' : '+'));
    }));
    if (found.length > shown) {
      more.textContent = '載入更多…';
      results.append(more);
    }
    for (const b of kinds.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.kind === filter.kind));
    for (const b of days.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === filter.day));
  }

  function renderPlan() {
    const courses = planned();
    const clash = clashes(courses);
    const clashing = new Set([...clash.values()].flat().map((c) => c.id));
    const credits = courses.reduce((sum, c) => sum + (c.credits ?? 0), 0);
    summary.textContent = courses.length
      ? `${courses.length} 門課・${num(credits)} 學分${clashing.size ? `・${clashing.size} 門衝堂` : ''}`
      : '還沒有課。從「找課」把想修的課加進來，就會排在週課表上。';
    shareButton.hidden = !courses.length;
    tabs.find((t) => t.dataset.tab === 'plan')!.textContent = courses.length ? `我的試排 ${courses.length}` : '我的試排';

    const weekend = courses.some((c) => c.slots.some(([d]) => d > 5));
    const dayCount = weekend ? 7 : 5;
    const periods = shownPeriods(catalog, courses);
    week.style.setProperty('--days', String(dayCount));
    const cells: Node[] = [h('div', { class: 'cp-corner' })];
    for (let d = 1; d <= dayCount; d++) cells.push(h('div', { class: 'cp-day' }, DAYS[d - 1]));
    for (const p of periods) {
      cells.push(h('div', { class: 'cp-period' }, h('strong', {}, shortPeriod(p)), h('small', {}, p.time.split('-')[0])));
      for (let d = 1; d <= dayCount; d++) {
        const here = courses.filter((c) => c.slots.some(([sd, sp]) => sd === d && sp === p.id));
        const clashed = clash.has(slotKey(d, p.id));
        cells.push(h('div', { class: `cp-cell${clashed ? ' clash' : ''}` },
          ...here.map((c) => h('button', { type: 'button', class: 'cp-chip', title: c.name, onclick: () => details(c) },
            h('span', {}, c.name), h('small', {}, c.slots.find(([sd, sp]) => sd === d && sp === p.id)?.[2] ?? '')))));
      }
    }
    week.replaceChildren(...cells);

    list.replaceChildren(...courses.map((c) => courseRow(c, clashing.has(c.id)
      ? h('span', { class: 'cp-badge danger' }, '衝堂')
      : h('button', {
        type: 'button', class: 'cp-add on', title: '移出試排', 'aria-label': `把「${c.name}」移出試排`,
        onclick: () => { toggle(c); showToast(`已移出「${c.name}」`, () => toggle(c)); },
      }, '−'))));
    $<HTMLElement>('.cp-list-head').hidden = !courses.length;
  }

  function render() {
    renderPlan();
    renderSearch();
  }

  // ── Controls ─────────────────────────────────────────────────────────
  for (const [kind, label] of [['', '全部'], ['必修', '必修'], ['選修', '選修'], ['通識', '通識']] as const) {
    kinds.append(h('button', { type: 'button', class: 'cp-filter', 'data-kind': kind, onclick: () => { filter = { ...filter, kind }; research(); } }, label));
  }
  days.append(h('button', { type: 'button', class: 'cp-filter', 'data-day': '0', onclick: () => { filter = { ...filter, day: 0 }; research(); } }, '每天'));
  DAYS.forEach((d, i) => days.append(h('button', { type: 'button', class: 'cp-filter', 'data-day': String(i + 1), onclick: () => { filter = { ...filter, day: i + 1 }; research(); } }, d)));
  // A new search starts from the top with one page.
  const research = () => { shown = PAGE; results.scrollTop = 0; renderSearch(); };
  input.addEventListener('input', () => { query = input.value; research(); });
  free.addEventListener('change', () => { filter = { ...filter, freeOnly: free.checked }; research(); });
  new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { shown += PAGE; renderSearch(); }
  }, { rootMargin: '600px 0px' }).observe(more);
  for (const t of tabs) t.addEventListener('click', () => selectTab(t.dataset.tab as 'plan' | 'search'));
  $<HTMLButtonElement>('.cp-to-search').addEventListener('click', () => { selectTab('search'); input.focus(); });
  shareButton.addEventListener('click', share);
  scanButton.addEventListener('click', scan);
  $<HTMLButtonElement>('.cp-clear').addEventListener('click', () => {
    const before = plan;
    plan = [];
    save();
    render();
    showToast(`已清空 ${before.length} 門課`, () => { plan = before; save(); render(); });
  });

  selectTab(plan.length ? 'plan' : 'search');
  render();

  // A shared link: ask, then drop it from the address so a reload keeps
  // the student's own plan.
  const shared = parsePlan(new URLSearchParams(location.search));
  if (location.search) history.replaceState(null, '', location.pathname);
  if (shared) receive(shared);
}
