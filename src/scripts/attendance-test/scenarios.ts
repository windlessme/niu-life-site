/** What a test check-in ends in. `quick` follows the school's 快速點名 pages,
 *  `classic` Moodle's own attendance link. The app tells results apart by the
 *  wording on the page, so student.ts uses the same phrases. */
export const SCENARIOS = [
  { id: 'confirm', kind: 'quick', name: '簽到成功', about: '等 3 秒 → 確認簽到 → 暫存 → 完成' },
  { id: 'audit', kind: 'quick', name: '抽中複核', about: '簽到暫存後換成現場複核碼，再完成' },
  { id: 'closed', kind: 'quick', name: '點名未開放', about: '老師還沒開放，或已經結束' },
  { id: 'recorded', kind: 'classic', name: '直接成功', about: '掃描後馬上記錄出席' },
  { id: 'form', kind: 'classic', name: '自己選狀態', about: '要在網頁選「出席」再送出' },
  { id: 'already', kind: 'classic', name: '重複點名', about: '這個時段已經點過' },
  { id: 'disabled', kind: 'classic', name: '不能自己點名', about: '課程沒有開放學生自己點' },
  { id: 'expired', kind: 'quick', name: 'QR Code 過期', about: '掃到舊的 QR Code' },
  { id: 'silent', kind: 'classic', name: '沒有回應', about: '頁面沒有結果，約 45 秒後 App 會提示' },
] as const;

export type Scenario = (typeof SCENARIOS)[number];

/** The school changes its code about this often. */
export const LIFETIME = 35;

const SESSION = '1';

export function studentLink(scenario: Scenario, origin: string, now = Date.now()): string {
  const made = Math.floor(now / 1000) - (scenario.id === 'expired' ? 3600 : 0);
  const code = `test.${made}.${scenario.id}`;
  const url = new URL(`/attendance-test/${scenario.kind === 'quick' ? 'qrcheckin' : 'attendance'}`, origin);
  if (scenario.kind === 'quick') {
    url.searchParams.set('sessionid', SESSION);
    url.searchParams.set('code', code);
  } else {
    url.searchParams.set('qrpass', code);
    url.searchParams.set('sessid', SESSION);
  }
  return url.href;
}

/** The scenario a student link carries, and whether it is still fresh. */
export function readCode(params: URLSearchParams, now = Date.now()): { id: string; fresh: boolean } | null {
  const m = /^test\.(\d+)\.([a-z]+)$/.exec(params.get('code') ?? params.get('qrpass') ?? '');
  if (!m || !SCENARIOS.some((s) => s.id === m[2])) return null;
  return { id: m[2], fresh: now / 1000 - Number(m[1]) <= LIFETIME + 10 };
}
