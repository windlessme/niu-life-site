import QRCode from 'qrcode';
import { LIFETIME, SCENARIOS, studentLink, type Scenario } from './scenarios';

const root = document.querySelector<HTMLElement>('[data-attendance-test]')!;
const image = root.querySelector<HTMLImageElement>('.at-qr img')!;
const left = root.querySelector<HTMLElement>('.at-left')!;
const label = root.querySelector<HTMLElement>('.at-now')!;
const copy = root.querySelector<HTMLButtonElement>('.at-copy')!;

let scenario: Scenario = SCENARIOS[0];
let link = '';
let until = 0;

async function renew() {
  until = Date.now() + LIFETIME * 1000;
  link = studentLink(scenario, location.origin);
  const made = link;
  const data = await QRCode.toDataURL(link, { width: 640, margin: 2, errorCorrectionLevel: 'M' });
  if (made === link) image.src = data;
}

root.querySelectorAll<HTMLInputElement>('input[name="scenario"]').forEach((input) =>
  input.addEventListener('change', () => {
    scenario = SCENARIOS.find((s) => s.id === input.value)!;
    label.textContent = scenario.name;
    void renew();
  }),
);
// Browsers may restore the last choice after a reload.
const checked = root.querySelector<HTMLInputElement>('input[name="scenario"]:checked');
scenario = SCENARIOS.find((s) => s.id === checked?.value) ?? SCENARIOS[0];
label.textContent = scenario.name;

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(link);
    copy.textContent = '已複製';
  } catch {
    prompt('複製這個連結', link);
  }
  setTimeout(() => (copy.textContent = '複製點名連結'), 1600);
});

void renew();
setInterval(() => {
  const seconds = Math.ceil((until - Date.now()) / 1000);
  if (seconds <= 0) void renew();
  left.textContent = `${Math.max(seconds, 0)} 秒後更換`;
}, 500);
