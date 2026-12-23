import { readCode } from './scenarios';

/** Wording follows what the app looks for on M 園區 (attendance_repository.dart). */
const main = document.querySelector<HTMLElement>('#region-main')!;
const params = new URLSearchParams(location.search);
const page = document.body.dataset.page!;
const key = `attendance-test:${location.search}`;

const done = {
  get: () => { try { return sessionStorage.getItem(key); } catch { return null; } },
  set: (value: string) => { try { sessionStorage.setItem(key, value); } catch { /* private window */ } },
};

function show(title: string, text: string, extra = '') {
  main.innerHTML = `<h2></h2><p class="text"></p>${extra}`;
  main.querySelector('h2')!.textContent = title;
  main.querySelector('.text')!.textContent = text;
}

function notice(text: string, tone: 'good' | 'bad') {
  main.innerHTML = `<div class="alert ${tone}" role="alert"></div>`;
  main.querySelector('.alert')!.textContent = text;
}

const after = (seconds: number, action: () => void) => setTimeout(action, seconds * 1000);

function finished(audit: boolean) {
  done.set('recorded');
  notice(audit ? '教師已確認現場複核，出席紀錄已完成（測試）' : '簽到已寫入 Attendance（測試）', 'good');
}

function waiting(audit: boolean) {
  show('簽到已暫存', '請留在這個頁面，等老師完成點名。（測試：約 8 秒後會自動繼續）');
  after(8, () => {
    if (!audit) return finished(false);
    const code = String(Math.floor(1000 + Math.random() * 9000));
    show('現場隨機複核', '請把複核碼給老師看。（測試：約 12 秒後會自動完成）', `<p class="code">${code}</p>`);
    after(12, () => finished(true));
  });
}

function confirmPage(audit: boolean) {
  show('確認 QR code 簽到', '請等待 3 秒後確認簽到。', '<button type="button" class="primary" disabled>確認簽到</button>');
  const button = main.querySelector('button')!;
  const text = main.querySelector('.text')!;
  let left = 3;
  const timer = setInterval(() => {
    left--;
    if (left > 0) return void (text.textContent = `請等待 ${left} 秒後確認簽到。`);
    clearInterval(timer);
    text.textContent = '現在可以確認簽到。';
    button.disabled = false;
  }, 1000);
  button.addEventListener('click', () => waiting(audit));
}

/** Moodle goes back to the activity page once the attendance is saved. */
function recorded() {
  done.set('recorded');
  location.replace('/attendance-test/view?id=1');
}

function form() {
  main.innerHTML = `<h2>出席紀錄（測試）</h2>
    <form action="/mod/attendance/attendance.php" method="post">
      <input type="hidden" name="sessid" value="1">
      <label><input type="radio" name="status" value="1" required> 出席</label>
      <label><input type="radio" name="status" value="2"> 遲到</label>
      <button type="submit" class="primary">儲存變更</button>
    </form>`;
  main.querySelector('form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    recorded();
  });
}

function start() {
  if (page === 'view') return notice('您在此上課時段的出席已被記錄（測試）', 'good');
  const code = readCode(params);
  if (!code) return notice('這不是有效的測試連結，請重新掃描測試頁上的 QR Code。', 'bad');
  if (done.get() === 'recorded') {
    return page === 'qrcheckin' ? finished(false) : notice('您的出席已被標記為：出席（測試）', 'good');
  }
  if (!code.fresh) return notice(page === 'qrcheckin' ? '此 QR code 已失效（測試）' : 'QR code 已過期（測試）', 'bad');
  switch (code.id) {
    case 'confirm': return confirmPage(false);
    case 'audit': return confirmPage(true);
    case 'closed': return notice('本次點名尚未開放、已結束，或你不在名單中。（測試）', 'bad');
    case 'recorded': return recorded();
    case 'form': return form();
    case 'already': return notice('您的出席已被標記為：出席（測試）', 'good');
    case 'disabled': return notice('自我標記已被禁用（測試）', 'bad');
    default: return show('M 園區', '這一頁沒有點名結果。（測試）');
  }
}

start();
