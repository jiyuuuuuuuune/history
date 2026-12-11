import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { LEGACY_KEY, STORAGE_KEY, clauses } from '../src/model.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = process.env.APP_URL || 'http://127.0.0.1:5173/';
const offline = url.startsWith('file:');
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.BROWSER_EXE }); });
after(async () => { await browser?.close(); });

const button = (page, name) => page.getByRole('button', { name, exact: true });
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), STORAGE_KEY);
const visible = locator => locator.waitFor({ state: 'visible' });

async function enter(page) {
  await page.goto(url);
  await page.getByLabel('익명 코드', { exact: true }).fill('H01');
  await button(page, '활동 시작').click();
  await visible(page.getByRole('heading', { name: '최초 전략 설계', exact: true }));
}

async function saveInitial(page) {
  await page.getByLabel('최초 전략의 근거', { exact: true }).fill('국제사회와 독립군의 활동 기반을 고려했다.');
  await page.getByLabel('R1 · 봉오동 전투 보도와 봉오동·청산리 지도 (무장투쟁론)').check();
  await button(page, '최초 전략 확정').click();
  await visible(button(page, '모둠 회의 시작'));
}

async function openLibrary(page) {
  await button(page, '자료실').click();
  const dialog = page.getByRole('dialog', { name: '전략 자료실' });
  await visible(dialog);
  return dialog;
}

async function finishDiscussion(page, mode) {
  await page.getByLabel(mode).check();
  await page.getByLabel('토의 핵심 내용').fill('역사적 조건에 따라 다른 전략을 토의했다.');
  await page.getByLabel('주요 합의 사항 (선택)').fill('여러 노선의 협력이 필요하다.');
  await page.getByLabel('토의 중 나온 이견 (선택)').fill('우선순위가 달랐다.');
  await button(page, '토의 완료').click();
  await visible(page.getByRole('heading', { name: '모둠 결의문', exact: true }));
}

async function saveReflection(page) {
  await button(page, '실제 역사와 성찰로').click();
  await visible(page.getByRole('heading', { name: '실제 역사와 성찰', exact: true }));
  await page.getByLabel('성찰 내용').fill('동료들의 근거와 나의 판단을 비교했다. <b>입력 그대로</b>');
  await button(page, '성찰 저장 및 보고서 생성').click();
  await visible(page.getByRole('heading', { name: '종합 학습 보고서' }));
}

async function downloaded(page, label) {
  const promise = page.waitForEvent('download');
  await button(page, label).click();
  const item = await promise;
  return { filename: item.suggestedFilename(), text: await readFile(await item.path(), 'utf8') };
}

async function keyboard(page, locator, key = 'Enter') {
  await locator.focus();
  await page.keyboard.press(key);
}

test('네 단계 전체 흐름을 검증한다 · 교사 수업 대기, 비교, 결의문 미리보기, 출력, 성찰과 복원', async () => {
  const page = await browser.newPage({ offline, viewport: { width: 1440, height: 960 }, acceptDownloads: true });
  const errors = [], requested = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requested.push(request.url()));
  try {
    await page.goto(url);
    assert.equal(await page.title(), '獨立 독립의 길');
    assert.equal(await page.locator('.brand strong').innerText(), '獨立 독립의 길');
    assert.equal(await page.locator('.brand div > span').last().innerText(), '하나의 목표, 서로 다른 선택');
    assert.equal(await page.locator('[data-step]').count(), 4);
    assert.equal(await page.locator('[data-step]:disabled').count(), 4);
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: process.env.SCREENSHOT_DIR + '/독립의길-초대장.png', fullPage: true });
    await enter(page);
    assert.deepEqual(await page.locator('main [data-points]').evaluateAll(items => items.map(input => Number(input.value))), [20, 20, 20, 20, 20]);
    await page.locator('#initial-armed').fill('15');
    await button(page, '최초 전략 확정').click();
    await visible(page.getByRole('alert').filter({ hasText: '합계' }));
    await visible(page.getByText('남은 자원 5', { exact: true }));
    await page.locator('#initial-armed').fill('35');
    await page.locator('#initial-diplomacy').fill('5');
    await page.getByLabel('최초 전략의 근거', { exact: true }).fill('작성하던 근거');
    const library = await openLibrary(page);
    assert.deepEqual(await library.locator('summary strong').allTextContents(), ['무장투쟁론', '외교독립론', '실력양성론', '의열투쟁론', '민중혁명론']);
    for (const summary of await library.locator('.route-card summary').all()) await summary.click();
    await visible(library.getByText(/홍범도, 김좌진/));
    await visible(library.getByText(/김규식, 이승만/));
    await visible(library.getByText(/안창호, 조만식, 이상재/));
    assert.equal(await library.getByRole('heading', { name: '조선혁명선언', exact: true }).count(), 2);
    await visible(library.getByText(/김상옥으로 보는 자료가 있으나/));
    assert.equal(await page.getByText(/1934년|신간회/).count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#initial-armed').inputValue(), '35');
    assert.equal(await page.getByLabel('최초 전략의 근거', { exact: true }).inputValue(), '작성하던 근거');
    await saveInitial(page);
    assert.equal((await stored(page)).step, 0);
    assert.equal(await page.locator('[data-step="1"]').isDisabled(), true);
    const personal = JSON.parse((await downloaded(page, '개인 최초 전략 JSON 다운로드')).text);
    assert.deepEqual(personal.allocation, [35, 5, 20, 20, 20]);
    assert.equal(personal.reason, '국제사회와 독립군의 활동 기반을 고려했다.');
    await page.reload();
    await button(page, '이어서 하기').click();
    await visible(button(page, '모둠 회의 시작'));
    await button(page, '모둠 회의 시작').click();
    await visible(page.getByRole('heading', { name: '모둠 회의', exact: true }));
    await button(page, '예시 보기').click();
    await visible(page.getByText('예시 A', { exact: true }));
    await page.getByText('모둠원 전략 비교에 추가', { exact: true }).click();
    const picker = page.locator('#member-file');
    const upload = text => picker.setInputFiles({ name: '전략.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await upload('{');
    await visible(page.getByText(/JSON 파일의 형식/));
    await upload(JSON.stringify({ schemaVersion: 1, allocation: [25, 25, 25, 25] }));
    await visible(page.getByText(/이 파일은 이전 네 노선/));
    await upload(JSON.stringify({ ...personal, anonymousCode: 'H02', reason: '청원서를 근거로 외교를 중시했다.' }));
    await visible(page.getByText('청원서를 근거로 외교를 중시했다.', { exact: false }));
    await page.getByLabel('모둠원 익명 코드').fill('H03');
    await page.getByLabel('모둠원의 최초 전략 근거').fill('기성회의 활동을 근거로 삼았다.');
    await button(page, '입력한 전략 추가').click();
    await visible(page.getByText('기성회의 활동을 근거로 삼았다.', { exact: false }));
    await button(page, 'H03 비교에서 삭제').click();
    await finishDiscussion(page, '모둠 대표 결의문');
    await page.getByText('모둠 회의와 최초 전략 참고', { exact: true }).click();
    await visible(page.getByText('청원서를 근거로 외교를 중시했다.', { exact: false }));
    await page.getByLabel('공동 배분에 합의함').check();
    await button(page, '결의문 미리보기').click();
    await visible(page.getByRole('alert').filter({ hasText: '제1조' }));
    await page.locator('#group-armed').fill('25');
    await page.locator('#group-direct').fill('15');
    for (const [key, label] of clauses) await page.getByLabel(label).fill('작성한 내용 ' + key);
    await page.getByLabel('추가 기록. 합의하지 못한 의견 (선택)').fill('우선순위에 의견 차이가 남았다.');
    await openLibrary(page);
    await page.keyboard.press('Escape');
    await button(page, '결의문 미리보기').click();
    const preview = page.getByRole('dialog', { name: '결의문 미리보기' });
    await visible(preview.getByText(clauses[3][1]));
    assert.equal((await stored(page)).group, null);
    await page.keyboard.press('Escape');
    await page.getByLabel(clauses[0][1]).fill('미리보기 후 고친 공동 전략');
    await button(page, '결의문 확정 및 저장').click();
    assert.equal((await stored(page)).group.strategy, '미리보기 후 고친 공동 전략');
    const group = JSON.parse((await downloaded(page, '결의문 JSON 다운로드')).text);
    assert.equal(group.title, '獨立 독립의 길');
    assert.deepEqual(group.group.allocation, [25, 20, 20, 20, 15]);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('blocked'); } } });
      window.print = () => { window.printMarkup = document.querySelector('#print-sheet, #report').outerHTML; };
    });
    await button(page, '결의문 복사').click();
    await visible(page.getByRole('dialog', { name: '텍스트 복사' }));
    assert.match(await page.getByLabel('복사할 텍스트').inputValue(), /미리보기 후 고친 공동 전략/);
    await page.keyboard.press('Escape');
    await button(page, '결의문 인쇄').click();
    assert.match(await page.evaluate(() => window.printMarkup), /獨立 독립의 길.*모둠 결의문/s);
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', window.printMarkup));
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#app').isVisible(), false);
    assert.equal(await page.locator('#print-sheet').isVisible(), true);
    assert.ok((await page.pdf()).length > 1000);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => document.querySelector('#print-sheet').remove());
    await saveReflection(page);
    await visible(page.getByRole('heading', { name: /신간회 결성/ }));
    await visible(page.getByText(/모둠 공동 배분 − 개인 최초 배분/).first());
    const report = JSON.parse((await downloaded(page, '보고서 JSON 다운로드')).text);
    assert.deepEqual(report.initial.allocation, [35, 5, 20, 20, 20]);
    assert.deepEqual(report.comparison, [-10, 15, 0, 0, -5]);
    assert.deepEqual(report.members.map(member => member.anonymousCode), ['H02']);
    assert.match(report.reflection, /<b>입력 그대로<\/b>/);
    assert.equal(await page.locator('#report b').count(), 0);
    for (const key of ['reviews', 'situationOrder', 'final']) assert.equal(Object.hasOwn(report, key), false);
    assert.equal(await page.getByText(/상황 검토|최종 개인 전략/).count(), 0);
    await button(page, '보고서 복사').click();
    await visible(page.getByRole('dialog', { name: '텍스트 복사' }));
    assert.match(await page.getByLabel('복사할 텍스트').inputValue(), /개인 최초 전략과 모둠 공동 전략 비교/);
    await page.keyboard.press('Escape');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('.topbar').isVisible(), false);
    assert.equal(await page.locator('#report').isVisible(), true);
    assert.ok((await page.pdf()).length > 1000);
    await page.emulateMedia({ media: 'screen' });
    await page.reload();
    await button(page, '보고서 열기').click();
    await visible(page.getByRole('heading', { name: '종합 학습 보고서' }));
    assert.equal(await page.getByLabel('성찰 내용').inputValue(), report.reflection);
    assert.deepEqual(errors, []);
    assert.ok(requested.every(request => request.startsWith(url) || request.startsWith('blob:')));
  } finally { await page.close(); }
});

test('모바일 크기와 키보드로 초기 배분과 개인 기기용 요약 경로를 진행한다', async () => {
  const page = await browser.newPage({ offline, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(url);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), '현재 활동으로 건너뛰기');
    await page.getByLabel('익명 코드', { exact: true }).focus();
    await page.keyboard.type('M01');
    await page.keyboard.press('Enter');
    const slider = page.getByRole('slider', { name: '의열투쟁론 배분 슬라이더' });
    await keyboard(page, slider, 'ArrowRight');
    assert.equal(await page.locator('#initial-righteous').inputValue(), '25');
    await page.keyboard.press('ArrowLeft');
    await page.getByLabel('최초 전략의 근거', { exact: true }).fill('노선별 주장과 가능성을 함께 고려했다.');
    await keyboard(page, button(page, '최초 전략 확정'));
    await keyboard(page, button(page, '모둠 회의 시작'));
    await keyboard(page, page.getByLabel('개인 기기용 결의문 요약'), 'Space');
    await page.getByLabel('토의 핵심 내용').fill('전략별 가능성을 비교했다.');
    await keyboard(page, button(page, '토의 완료'));
    await page.getByLabel('결의문 요약').fill('자원을 함께 나누기로 했다.');
    await keyboard(page, page.getByLabel('모둠에서 정한 공동 배분 옮겨 적기'), 'Space');
    await page.locator('#group-capacity').fill('30');
    await page.locator('#group-righteous').fill('10');
    await keyboard(page, button(page, '결의문 확정 및 저장'));
    await saveReflection(page);
    assert.deepEqual((await stored(page)).group.allocation, [20, 20, 30, 10, 20]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: process.env.SCREENSHOT_DIR + '/독립의길-모바일.png' });
  } finally { await page.close(); }
});

test('공동 배분에 합의하지 않아도 성찰로 진행한다', async () => {
  const page = await browser.newPage({ offline });
  try {
    await enter(page);
    await saveInitial(page);
    await button(page, '모둠 회의 시작').click();
    await finishDiscussion(page, '모둠 대표 결의문');
    await page.getByLabel('공동 배분에 합의하지 못함').check();
    assert.equal(await page.locator('#group-armed').isVisible(), false);
    await page.getByLabel('합의 사항', { exact: true }).fill('대화를 계속한다.');
    await page.getByLabel('남은 의견 차이').fill('노선의 우선순위');
    await button(page, '결의문 확정 및 저장').click();
    await saveReflection(page);
    assert.equal((await stored(page)).group.allocation, null);
    await visible(page.getByText('모둠이 공동 배분에 합의하지 못했습니다.').first());
  } finally { await page.close(); }
});

test('이전 네 노선 기록을 내려받고 새 세션을 초기화해도 원본을 보존한다', async () => {
  const page = await browser.newPage({ offline, acceptDownloads: true });
  const raw = '{"schemaVersion":1,"initial":{"allocation":[25,25,25,25]},"reviews":[]}';
  try {
    await page.addInitScript(({ key, data }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, data);
    }, { key: LEGACY_KEY, data: raw });
    await page.goto(url);
    await visible(page.getByText('이전 버전 기록 안내'));
    assert.equal((await downloaded(page, '이전 기록 원본 다운로드')).text, raw);
    await enter(page);
    await button(page, '공유 기기 기록 삭제').click();
    await button(page, '취소').click();
    assert.equal((await stored(page)).anonymousCode, 'H01');
    await button(page, '공유 기기 기록 삭제').click();
    await button(page, '기록 삭제').click();
    assert.equal(await stored(page), null);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), LEGACY_KEY), raw);
  } finally { await page.close(); }
});

test('손상된 새 기록과 브라우저 저장소 차단을 처리한다', async () => {
  const damaged = await browser.newPage({ offline });
  try {
    await damaged.addInitScript(key => localStorage.setItem(key, '{'), STORAGE_KEY);
    await damaged.goto(url);
    await visible(damaged.getByText(/저장된 기록을 확인할 수 없습니다/));
    await button(damaged, '기록 초기화').click();
    await button(damaged, '취소').click();
    assert.equal(await damaged.evaluate(key => localStorage.getItem(key), STORAGE_KEY), '{');
  } finally { await damaged.close(); }
  const blocked = await browser.newPage({ offline });
  try {
    await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
    await enter(blocked);
    await visible(blocked.getByText(/브라우저에 기록을 저장할 수 없습니다/));
    await saveInitial(blocked);
    await button(blocked, '모둠 회의 시작').click();
    await visible(blocked.getByRole('heading', { name: '모둠 회의', exact: true }));
  } finally { await blocked.close(); }
});
