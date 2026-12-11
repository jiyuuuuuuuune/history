import { TITLE, SUBTITLE, MEETING_DATE, ROUTE_NOTE, routes, sources, history, steps, discussionQuestions, reflectionQuestions, criteria } from './content.js';
import {
  VERSION, LEGACY_KEY, clauses, DEFAULT_ALLOCATION, total, validPoints, validAllocation,
  createSession, visitRoute, setInitial, startMeeting, addMember, removeMember,
  finishDiscussion, finishGroup, finishReflection, personalExport, reportExport, strategyDifferences, parseMemberJson,
  loadSession, saveSession, clearSession,
} from './model.js';

const app = document.querySelector('#app');
const archive = document.querySelector('#archive');
const reset = document.querySelector('#reset');
const output = document.querySelector('#output');
const getStorage = () => window.localStorage;
const loaded = loadSession(getStorage);
let session = loaded.session;
let storageStatus = loaded.status;
let hasStoredRecord = ['saved', 'invalid'].includes(loaded.status);
let activeStep = -1;
let showExamples = false;
let notice = '';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const paragraphs = items => '<ul class="questions">' + items.map(item => `<li>${escape(item)}</li>`).join('') + '</ul>';
const codeLabel = code => `<span class="code">${escape(code)}</span>`;
const fallback = '<p class="muted">아직 확정된 기록이 없습니다.</p>';
const examples = [
  { anonymousCode: '예시 A', allocation: [35, 20, 25, 10, 10], reason: '전투 성과와 활동 기반을 함께 고려했습니다.' },
  { anonymousCode: '예시 B', allocation: [15, 30, 15, 15, 25], reason: '국제사회에 독립 문제를 알리고 민중의 참여를 넓히고자 했습니다.' },
];

function commit(next) {
  if (next === session) return;
  const result = saveSession(getStorage, next);
  session = result.session;
  storageStatus = result.saved ? 'saved' : 'unsaved';
  if (result.saved) hasStoredRecord = true;
  updateStorageNotice();
}

function storageMessage() {
  if (storageStatus === 'invalid') return '저장된 기록을 확인할 수 없습니다. 새 활동을 시작하려면 기록 초기화를 선택해 주세요.';
  if (['unavailable', 'unsaved'].includes(storageStatus)) {
    return '브라우저에 기록을 저장할 수 없습니다. 현재 탭에서 계속 활동하고, 종료 전에 JSON을 내려받아 보관해 주세요.';
  }
  return '';
}

function updateStorageNotice() {
  const warning = document.querySelector('#storage-status');
  if (!warning) return;
  warning.textContent = storageMessage();
  warning.hidden = !warning.textContent;
}

function go(step, message = '') {
  activeStep = step;
  notice = message;
  showExamples = false;
  render();
  const heading = document.querySelector('#activity-title');
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start' });
}

function heading(title, description = '') {
  return `<div class="activity-heading"><div class="overline">STEP ${String(activeStep + 1).padStart(2, '0')}</div>
    <h1 id="activity-title" tabindex="-1">${title}</h1>${description ? `<p>${description}</p>` : ''}</div>`;
}

function chart(values) {
  const scale = Math.max(100, total(values));
  return `<div class="strategy-chart">
    <div class="stack" aria-hidden="true">${routes.map((route, index) =>
      `<span style="--route:${route.color};--share:${values[index] / scale * 100}"></span>`).join('')}</div>
    <ul class="chart-key">${routes.map((route, index) => `<li><i style="--route:${route.color}" aria-hidden="true"></i>
      <span>${route.name}</span><strong>${values[index]}</strong></li>`).join('')}</ul></div>`;
}

function allocationEditor(prefix, values = DEFAULT_ALLOCATION, legend = '다섯 노선에 자원 배분') {
  return `<fieldset class="allocation" data-allocation><legend>${legend}</legend>
    <div class="alloc-controls">${routes.map((route, index) => `<div class="alloc-row" style="--route:${route.color}">
      <label for="${prefix}-${route.id}"><i aria-hidden="true"></i>${route.name}</label>
      <input type="range" data-range min="0" max="100" step="5" value="${values[index]}" aria-label="${route.name} 배분 슬라이더">
      <input type="number" id="${prefix}-${route.id}" data-points min="0" max="100" step="5" value="${values[index]}" inputmode="numeric">
    </div>`).join('')}</div>
    <div class="allocation-readout" aria-live="polite"><strong data-total>합계 ${total(values)} / 100</strong><span data-remaining>남은 자원 0</span></div>
    <div class="allocation-preview">${chart(values)}</div></fieldset>`;
}

function readAllocation(editor) {
  return [...editor.querySelectorAll('[data-points]')].map(input =>
    input.value.trim() ? input.valueAsNumber : NaN);
}

function updateAllocation(editor) {
  const values = readAllocation(editor);
  const validEntries = values.every(validPoints);
  const sum = total(values);
  editor.querySelector('[data-total]').textContent = '합계 ' + (Number.isFinite(sum) ? sum : '—') + ' / 100';
  editor.querySelector('[data-remaining]').textContent = !validEntries ? '0~100을 5점 단위로 입력하세요' :
    sum > 100 ? '초과 자원 ' + (sum - 100) : '남은 자원 ' + (100 - sum);
  editor.querySelector('.allocation-readout').classList.toggle('invalid', !validAllocation(values));
  editor.querySelector('.allocation-preview').innerHTML = validEntries ? chart(values) : '';
}

function resetAllocation(editor, values) {
  editor.querySelectorAll('.alloc-row').forEach((row, index) => {
    row.querySelector('[data-points]').value = values[index];
    row.querySelector('[data-range]').value = values[index];
  });
  updateAllocation(editor);
}

function field(name, label, placeholder = '', value = '', required = false) {
  return `<label class="field"><span>${label}</span><textarea name="${name}" maxlength="4000"
    ${required ? 'required' : ''} placeholder="${escape(placeholder)}">${escape(value)}</textarea></label>`;
}

function submitRow(label) {
  return `<p class="form-error" role="alert" hidden></p><div class="actions"><button class="primary" type="submit">${label} <span aria-hidden="true">→</span></button></div>`;
}

function sourceLink(url) {
  try { return ['https:', 'http:'].includes(new URL(url).protocol) ? escape(url) : ''; }
  catch { return ''; }
}

function sourceLinks(links) {
  return links.map(([label, url]) => {
    const href = sourceLink(url);
    return href ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>` : '';
  }).filter(Boolean).join(' · ');
}

function material(id) {
  const source = sources[id];
  return `<article class="material"><div class="material-meta"><strong>자료 ${source.id}</strong></div>
    <h3>${escape(source.title)}</h3><p class="muted">${escape(source.date)} · ${escape(source.author)}</p>
    <p>${escape(source.summary)}</p>
    <figure class="source-excerpt"><figcaption>${escape(source.kind)}</figcaption><blockquote>${escape(source.excerpt)}</blockquote></figure>
    <p><strong>용어 풀이</strong> · ${escape(source.glossary)}</p><p><strong>사료 읽기</strong> · ${escape(source.question)}</p>
    <p class="source-citation">${sourceLinks([[source.citation + ' · 자료 열기', source.url], ...(source.links ?? [])])}</p></article>`;
}

function libraryCards() {
  return `<div class="library-list">${routes.map(route => `<details class="route-card" data-route="${route.id}" style="--route:${route.color}">
    <summary><i></i><span><strong>${route.name}</strong><small>${route.example}</small></span>
      <span class="route-status">${session?.visitedRoutes.includes(route.id) ? '열람함' : '자료 펼치기'}</span></summary>
    <div class="details-content"><dl class="fact-list">
      <div><dt>핵심 주장</dt><dd>${route.claim}</dd></div><div><dt>등장 배경</dt><dd>${route.background}</dd></div>
      <div><dt>인물·단체</dt><dd>${route.people}</dd></div><div><dt>사건·활동</dt><dd>${paragraphs(route.events)}</dd></div>
      <div><dt>성과와 가능성</dt><dd>${route.potential}</dd></div><div><dt>한계</dt><dd>${route.limit}</dd></div></dl>
      ${route.note ? `<p class="muted">${route.note}</p>` : ''}
      <div class="prompt"><strong>탐구 질문</strong>${paragraphs(route.questions)}</div>
      ${route.sourceIds.map(material).join('')}${route.links ? `<p class="source-citation">${sourceLinks(route.links)}</p>` : ''}</div></details>`).join('')}</div>`;
}

function invitation() {
  return `<section class="invitation"><div class="invite-copy">
    <div class="overline">회의 초대장 <span></span> ${MEETING_DATE} 상하이</div>
    <h1 id="activity-title" tabindex="-1">${TITLE}</h1>
    <p>당신은 독립운동의 방향을 논의하기 위해 초대받았습니다. 3·1 운동과 대한민국 임시정부 수립 이후, 어떤 전략에 힘을 모아야 할지 함께 판단해 보세요.</p>
    <div class="invite-rule"></div><strong>독립운동가들은 왜 같은 목표를 가지고도 서로 다른 방법을 선택했을까요?</strong>
    </div><div class="seal" aria-hidden="true"><span>독 립</span><span>회 의</span></div></section>
    <div class="callout"><strong>가상 회의 안내</strong><p>상하이 가상 회의의 기준일은 ${MEETING_DATE}입니다. 전략을 설계하고 토의할 때는 이 날짜까지의 역사 자료를 참고하세요. 실제 국민대표회의는 마지막 활동에서 살펴봅니다.</p></div>
    ${loaded.legacy ? `<section class="callout"><strong>이전 버전 기록 안내</strong><p>기존 기록은 네 노선으로 작성되어 다섯 노선 활동에서 이어갈 수 없습니다. 이전 기록은 이 브라우저에 보관되어 있습니다.</p>
      <button type="button" class="secondary" data-action="legacy-json">이전 기록 원본 다운로드</button><p role="status" data-output-feedback></p></section>` : ''}
    <section class="panel entry"><h2>${session ? '내 활동 이어하기' : '나의 익명 코드'}</h2>
    ${session ? `<p>${codeLabel(session.anonymousCode)} · ${steps[session.step]}</p>
      <div class="actions"><button class="primary" data-action="resume">${session.reflection ? '보고서 열기' : '이어서 하기'} <span aria-hidden="true">→</span></button>
      <button class="quiet" data-action="reset">기록 초기화</button></div>` :
    storageStatus === 'invalid' ? '<button class="secondary" data-action="reset">기록 초기화</button>' :
    `<form data-form="start"><p class="muted">실명 대신 임의 코드로 참여하세요. 예를 들어 H01을 사용할 수 있습니다.</p>
    <label class="visually-hidden" for="anonymous-code">익명 코드</label><input id="anonymous-code" name="code"
      type="text" placeholder="예: H01" maxlength="20" autocomplete="off" spellcheck="false" required>${submitRow('활동 시작')}</form>`}
    </section>`;
}

function initial() {
  if (session.initial) {
    return heading('최초 전략 설계', '처음 확정한 배분과 근거입니다.') +
      `<section class="panel">${strategyRecord(session.initial)}</section>${session.step === 0 ?
        '<div class="callout"><strong>교사의 역사 수업</strong><p>교사의 설명과 사료를 살펴보세요. 수업 안내에 따라 준비가 되면 모둠 회의를 시작하세요.</p></div><div class="actions"><button class="primary" data-action="start-meeting">모둠 회의 시작 <span aria-hidden="true">→</span></button></div>' : ''}`;
  }
  return heading('최초 전략 설계', '다섯 노선의 자료를 탐색한 뒤 100점을 배분하고 역사적 근거를 적으세요.') +
    `<div class="callout"><strong>가상 활동 자원 100점</strong><p>자원은 전략의 우선순위를 표현합니다. 실제 자금, 인원이나 성공 확률을 뜻하지 않습니다.</p></div>
    <details class="panel"><summary>독립운동 노선별 자료 탐색</summary><div class="details-content"><p class="muted">${ROUTE_NOTE}</p>${libraryCards()}</div></details>
    <form class="panel" data-form="initial" novalidate>${allocationEditor('initial')}
      <p class="prompt">어떤 독립운동 노선을 중요하게 생각하였으며, 그 이유는 무엇인가요? 역사적 사건이나 사료를 근거로 작성해 보세요.</p>
      ${field('reason', '최초 전략의 근거', '', '', true)}
      <fieldset class="source-select"><legend>근거에 활용한 자료 <small>선택</small></legend>
      ${routes.flatMap(route => route.sourceIds.map(id => `<label><input name="source" type="checkbox" value="${id}"> ${id} · ${sources[id].title} (${route.name})</label>`)).join('')}</fieldset>
      ${submitRow('최초 전략 확정')}</form>`;
}

function comparison(editable = false) {
  const own = `<div class="comparison-row"><h3>${codeLabel(session.anonymousCode)} <span>나의 최초 전략</span></h3>${strategyRecord(session.initial)}</div>`;
  const members = session.members.map(member => `<div class="comparison-row">
    <div class="split"><h3>${codeLabel(member.anonymousCode)} <span>모둠원의 최초 전략</span></h3>
    ${editable ? `<button class="quiet" type="button" data-action="remove-member" data-code="${escape(member.anonymousCode)}" aria-label="${escape(member.anonymousCode)} 비교에서 삭제">삭제</button>` : ''}
    </div>${strategyRecord(member)}</div>`).join('');
  const demo = editable && showExamples ? `<div class="examples"><p><strong>예시 데이터</strong> · 비교 연습용이며 학습 결과에 저장되지 않습니다.</p>
    ${examples.map(item => `<div class="comparison-row"><h3>${item.anonymousCode}</h3>${chart(item.allocation)}${labeledText('최초 전략의 근거', item.reason)}</div>`).join('')}</div>` : '';
  return own + members + demo;
}

function groupMeeting() {
  const editable = session.step === 1;
  return heading('모둠 회의', '모둠원들이 선택한 독립운동 전략을 비교해 보세요. 각 전략의 역사적 근거와 가능성, 한계를 논의하고 서로 다른 노선이 협력할 방법을 찾아봅시다.') +
    `<section class="panel"><div class="split"><h2>개인 최초 전략 비교</h2>
      ${editable ? '<button class="quiet" data-action="examples" aria-pressed="false">예시 보기</button>' : ''}</div>
      <div id="comparison">${comparison(editable)}</div></section>` + (session.discussion ? discussionRecord() : `
    <details class="panel"><summary>모둠원 전략 비교에 추가</summary><div class="details-content">
      <form data-form="member" novalidate>
        <label class="field"><span>모둠원 익명 코드</span><input type="text" name="code" maxlength="20" autocomplete="off" required></label>
        ${allocationEditor('member', DEFAULT_ALLOCATION, '모둠원 최초 배분')}
        ${field('memberReason', '모둠원의 최초 전략 근거', '', '', true)}
        <div class="actions"><button type="submit" class="secondary">입력한 전략 추가</button></div></form>
      <label class="field file-field"><span>개인 최초 전략 JSON 불러오기</span><input id="member-file" type="file" accept=".json,application/json"></label>
      <p id="member-result" class="feedback" role="status"></p></div></details>
    <form class="panel" data-form="discussion" novalidate><h2>토의 기록</h2>${paragraphs(discussionQuestions)}
      <fieldset class="choices"><legend>이 기기에서 남길 기록</legend>
      <label><input type="radio" name="mode" value="representative"> 모둠 대표 결의문</label>
      <label><input type="radio" name="mode" value="personal"> 개인 기기용 결의문 요약</label></fieldset>
      ${field('notes', '토의 핵심 내용', '전략의 근거와 가능성, 한계를 비교한 뒤 논의를 정리하세요.', '', true)}
      ${field('agreement', '주요 합의 사항 (선택)')}
      ${field('dissent', '토의 중 나온 이견 (선택)')}
      ${submitRow('토의 완료')}</form>`);
}

function groupResolution() {
  if (session.group) return heading('모둠 결의문') + groupRecord(session.group, true);
  const personal = session.discussion.mode === 'personal';
  return heading('모둠 결의문', personal ? '모둠이 함께 논의한 결론과 남은 이견을 내 기록에 요약하세요.' :
    '개인 전략을 참고해 모둠이 함께 추진할 전략을 정하고, 합의하기 어려웠던 점도 기록하세요.') +
    `<details class="panel"><summary>모둠 회의와 최초 전략 참고</summary><div class="details-content">${discussionRecord()}${comparison()}</div></details>
    <form class="panel" data-form="group" novalidate>${personal ? `
      ${field('summary', '결의문 요약', '공동 전략의 근거와 한계, 협력 방안 또는 합의 사항을 정리하세요.', '', true)}
      <label class="field"><span><input type="checkbox" name="includeAllocation"> 모둠에서 정한 공동 배분 옮겨 적기</span></label>
      <div data-personal-allocation hidden>${allocationEditor('group', DEFAULT_ALLOCATION, '모둠 공동 배분')}</div>
      ${field('summaryDissent', '추가 기록. 합의하지 못한 의견 (선택)')}` :
      `<fieldset class="choices"><legend>모둠의 결정</legend>
        <label><input type="radio" name="groupMode" value="consensus"> 공동 배분에 합의함</label>
        <label><input type="radio" name="groupMode" value="disagreement"> 공동 배분에 합의하지 못함</label></fieldset>
      <div data-group-pane="consensus" hidden>
        ${allocationEditor('group', DEFAULT_ALLOCATION, '모둠 공동 배분')}
        ${clauses.map(([key, label]) => field(key, label, '', '', true)).join('')}
        ${field('consensusDissent', '추가 기록. 합의하지 못한 의견 (선택)')}
      </div>
      <div data-group-pane="disagreement" hidden>${field('agreement', '합의 사항', '합의한 사항이 없다면 그 점을 적어 주세요.', '', true)}
      ${field('dissent', '남은 의견 차이', '', '', true)}</div>`}
    <p class="form-error" role="alert" hidden></p>
    <div class="actions"><button class="secondary" type="button" data-action="preview-group">결의문 미리보기</button>
      <button class="primary" type="submit">결의문 확정 및 저장 <span aria-hidden="true">→</span></button></div></form>`;
}

function actualHistory() {
  return heading('실제 역사와 성찰', '실제 역사에서 서로 다른 세력이 어떻게 협력을 모색했는지 살피고, 나와 모둠의 판단을 돌아보세요.') +
    `<section class="panel"><h2>국민대표회의와 연대의 모색</h2><p class="muted">우리 모둠 회의는 당시 독립운동 세력의 고민을 이해하기 위한 가상 활동입니다. 다섯 노선별 배분은 이 수업에서 사용하는 방식입니다. 실제 국민대표회의의 쟁점은 임시정부의 조직과 정통성이었습니다.</p>
      ${history.map(item => `<article class="record"><h3>${item.title} <span class="tag">${item.date}</span></h3><p>${item.summary}</p>
        <p class="source-citation">${sourceLinks([[item.citation, item.url]])}</p></article>`).join('')}</section>
    <section class="panel"><h2>개인 초기 판단과 모둠 공동 전략</h2>${strategyComparison()}
      <p class="muted">그래프는 나와 모둠의 배분 차이를 보여 줍니다. 내 판단의 변화 여부와 이유는 성찰에 기록하세요.</p></section>
    ${groupRecord()}
    <form class="panel" data-form="reflection" novalidate><h2>나의 성찰</h2>${paragraphs(reflectionQuestions)}
    ${field('reflection', '성찰 내용', '교사의 수업, 역사 자료와 동료의 의견을 근거로 내 판단을 설명하세요.', session.reflection, true)}
    ${submitRow(session.reflection ? '성찰 다시 저장' : '성찰 저장 및 보고서 생성')}</form>
    ${session.reflection ? report() : ''}`;
}

function labeledText(label, value) {
  return `<p class="written"><strong>${label}</strong>${escape(value || '기록 없음')}</p>`;
}

function strategyRecord(strategy) {
  return `<div class="strategy-record">${chart(strategy.allocation)}${labeledText('최초 전략의 근거', strategy.reason)}
    ${strategy.sourceIds.length ? labeledText('자료 ID', strategy.sourceIds.join(', ')) : ''}</div>`;
}

function strategyComparison() {
  const joint = session.group?.allocation;
  const difference = strategyDifferences(session);
  return `<div class="paired"><div><h4>나의 최초 독립운동 전략</h4>${chart(session.initial.allocation)}</div>
    <div><h4>우리 모둠의 최종 독립운동 전략</h4>${joint ? chart(joint) :
      `<p class="muted">${session.group.mode === 'disagreement' ? '모둠이 공동 배분에 합의하지 못했습니다.' : '이 기기에 모둠 공동 배분이 기록되지 않았습니다.'}</p>`}</div></div>
    ${difference ? `<p class="delta"><strong>모둠 공동 배분 − 개인 최초 배분</strong><br>${routes.map((route, index) =>
      route.name + ' ' + (difference[index] > 0 ? '+' : '') + difference[index]).join(' · ')}</p>` : ''}`;
}

function discussionRecord() {
  if (!session?.discussion) return '';
  return `<section class="panel"><h2>토의 기록</h2>${labeledText('토의 핵심 내용', session.discussion.notes)}
    ${labeledText('주요 합의 사항', session.discussion.agreement)}${labeledText('토의 중 나온 이견', session.discussion.dissent)}</section>`;
}

function groupDocument(result) {
  const content = {
    consensus: () => clauses.map(([key, label]) => labeledText(label, result[key])).join(''),
    disagreement: () => labeledText('합의 사항', result.agreement),
    summary: () => labeledText('개인 기기에 기록한 결의문 요약', result.summary),
  };
  return `<p class="side-label">${TITLE}</p><h2>모둠 결의문</h2>
    ${result.allocation ? chart(result.allocation) : '<p class="muted">공동 배분 기록 없음</p>'}
    ${content[result.mode]()}${result.dissent ? labeledText('추가 기록. 합의하지 못한 의견', result.dissent) : ''}`;
}

function groupRecord(result = session?.group, tools = false) {
  if (!result) return '';
  return `<section class="panel"><div class="group-document">${groupDocument(result)}</div>${tools ?
    `<div class="actions"><button class="secondary" data-action="copy-group">결의문 복사</button>
      <button class="secondary" data-action="print-group">결의문 인쇄</button>
      <button class="secondary" data-action="group-json">결의문 JSON 다운로드</button>
      <button class="primary" data-action="go-history">실제 역사와 성찰로 <span aria-hidden="true">→</span></button></div>
      <p class="feedback" role="status" data-output-feedback></p>` : ''}</section>`;
}

function report() {
  return `<section class="panel report" id="report" tabindex="-1"><div class="report-body">
    <p class="side-label">${TITLE}</p><div class="split"><h2>종합 학습 보고서</h2><span>익명 코드 ${codeLabel(session.anonymousCode)}</span></div>
    <section class="report-section"><h3>나의 최초 독립운동 전략</h3>${strategyRecord(session.initial)}</section>
    ${discussionRecord()}${groupRecord()}
    <section class="report-section"><h3>개인 최초 전략과 모둠 공동 전략 비교</h3>${strategyComparison()}</section>
    <section class="report-section"><h3>나의 성찰</h3><p class="written">${escape(session.reflection)}</p></section>
    <section class="report-section"><h3>교사 평가 기준</h3>${paragraphs(criteria)}</section></div>
    <p class="muted">인쇄 메뉴에서 종이 출력 또는 PDF 저장을 선택할 수 있습니다.</p>
    <div class="actions"><button class="primary" data-action="print">보고서 인쇄</button>
    <button class="secondary" data-action="copy-report">보고서 복사</button>
    <button class="secondary" data-action="report-json">보고서 JSON 다운로드</button></div>
    <p class="feedback" role="status" data-output-feedback></p></section>`;
}

function updateLibraryStatus() {
  document.querySelectorAll('details[data-route]').forEach(details => {
    if (session.visitedRoutes.includes(details.dataset.route)) details.querySelector('.route-status').textContent = '열람함';
  });
}


function sidebar() {
  const strategy = session?.initial;
  return `<aside class="sidebar" aria-label="나의 전략과 기록">
    <section class="side-panel"><div class="side-label">나의 전략</div><h2>개인 최초 전략</h2>
    ${strategy ? chart(strategy.allocation) : `<p class="muted">최초 전략을 확정하면 다섯 노선의 배분이 여기에 표시됩니다.</p>
    <ul class="route-legend">${routes.map(route => `<li><i style="--route:${route.color}"></i>${route.name}</li>`).join('')}</ul>`}
    ${strategy ? '<button class="secondary full" data-action="personal-json">개인 최초 전략 JSON 다운로드</button>' : ''}
    </section>
    <section class="side-panel"><div class="side-label">탐구 기록</div><h2>나의 기록</h2>
    <p class="muted">확정한 전략, 모둠의 논의와 성찰을 다시 읽을 수 있습니다.</p>
    <button class="secondary full" data-action="records">기록 열기 <span aria-hidden="true">↗</span></button></section>
    <p class="privacy">기록은 이 브라우저에 저장되며 교사에게 자동 제출되지 않습니다.</p></aside>`;
}

function render() {
  const view = activeStep < 0 ? invitation() : [initial, groupMeeting, groupResolution, actualHistory][activeStep]();
  const reached = session?.step ?? -1;
  const progress = reached + 1;
  app.innerHTML = `<header class="topbar"><div class="top-inner">
    <div class="brand"><div class="brand-mark" aria-hidden="true"><span>獨</span><span>立</span></div><div><strong>${TITLE}</strong>
      <span>${SUBTITLE}</span></div></div>
    <div class="top-tools"><span class="progress-label">수업 진행 <strong>${progress} / ${steps.length}</strong></span>
      <progress value="${progress}" max="${steps.length}" aria-label="수업 진행 단계"></progress>
      <button type="button" class="header-button" data-action="library">자료실 <span aria-hidden="true">↗</span></button>
    </div></div></header>
    <div class="workspace"><nav aria-label="수업 단계" class="lesson-nav"><div class="nav-caption">수업 순서 <span>한국사2 · 50분</span></div>
      <ol>${steps.map((label, index) => `<li><button type="button" data-step="${index}"
        ${index > reached ? 'disabled' : ''} ${index === activeStep ? 'aria-current="step"' : ''}>
        <span class="step-number">${String(index + 1).padStart(2, '0')}</span>
        <span class="step-label">${label}</span>
        ${index < reached || (index === 0 && session?.initial) || (index === steps.length - 1 && session?.reflection) ?
          '<span class="step-done" aria-label="완료">✓</span>' : ''}</button></li>`).join('')}</ol>
      ${session && activeStep !== reached ? '<button type="button" class="secondary full" data-action="resume">진행 중인 단계로 →</button>' : ''}
    </nav>
    <main id="activity" tabindex="-1"><p id="storage-status" class="warning" role="status" hidden></p>
      ${notice ? `<p class="notice" role="status">${escape(notice)}</p>` : ''}${view}
    </main>${sidebar()}</div>
    <footer class="site-footer"><span>고등학교 한국사2 · 1920년대 독립운동</span>
      ${session || storageStatus === 'invalid' ? '<button class="quiet" data-action="reset">공유 기기 기록 삭제</button>' : ''}</footer>`;
  updateStorageNotice();
}

function openDialog(dialog, title, content) {
  dialog.setAttribute('aria-labelledby', dialog.id + '-title');
  dialog.innerHTML = `<div class="dialog-header"><h2 id="${dialog.id}-title">${title}</h2>
    <form method="dialog"><button class="secondary" autofocus>닫기</button></form></div>${content}`;
  dialog.showModal();
}

function openArchive(type) {
  if (type === 'library') {
    openDialog(archive, '전략 자료실', `<p class="muted">${ROUTE_NOTE}</p>${libraryCards()}`);
    return;
  }
  openDialog(archive, '확정 기록', session?.initial ? `<h3>최초 전략</h3>${strategyRecord(session.initial)}
    ${discussionRecord()}${groupRecord()}${session.reflection ? labeledText('성찰', session.reflection) : ''}` : fallback);
}

function openReset() {
  reset.setAttribute('aria-labelledby', 'reset-title');
  reset.innerHTML = `<h2 id="reset-title">이 브라우저의 활동 기록 삭제</h2>
    <p>현재 다섯 노선 활동의 익명 코드와 저장 기록을 모두 삭제합니다. 삭제한 기록은 복구할 수 없습니다.</p>
    <p class="form-error" id="reset-error" role="alert" hidden></p><div class="actions">
    <form method="dialog"><button class="secondary" value="cancel" autofocus>취소</button></form>
    <button type="button" class="danger" data-action="confirm-reset">기록 삭제</button></div>`;
  reset.showModal();
}

function download(text, filename) {
  const blob = new Blob([text], { type: 'application/json' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  app.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function downloadRecord(payload, label) {
  download(JSON.stringify(payload, null, 2) + '\n', `독립의길-${label}-${session.anonymousCode}.json`);
}

async function copyRecord(button, selector) {
  const text = document.querySelector(selector).innerText.trim();
  const feedback = button.closest('.panel').querySelector('[data-output-feedback]');
  try {
    await navigator.clipboard.writeText(text);
    feedback.textContent = '텍스트를 복사했습니다.';
  } catch {
    openDialog(output, '텍스트 복사', `<p>아래 텍스트를 선택했습니다. Ctrl+C 또는 브라우저의 복사 메뉴를 사용하세요.</p>
      <label class="field"><span>복사할 텍스트</span><textarea readonly>${escape(text)}</textarea></label>`);
    const textarea = output.querySelector('textarea');
    textarea.focus();
    textarea.select();
  }
}

function printGroup() {
  const sheet = document.createElement('section');
  sheet.id = 'print-sheet';
  sheet.innerHTML = groupDocument(session.group);
  document.body.append(sheet);
  try { window.print(); } finally { sheet.remove(); }
}

function refreshComparison() {
  document.querySelector('#comparison').innerHTML = comparison(true);
}

function memberFeedback(message, isError = false) {
  const target = document.querySelector('#member-result');
  if (!target) return;
  target.textContent = message;
  target.classList.toggle('error-text', isError);
}

function groupResult(form) {
  const values = new FormData(form);
  const get = key => values.get(key) ?? '';
  const mode = session.discussion.mode === 'personal' ? 'summary' : get('groupMode');
  return {
    mode, allocation: mode === 'consensus' || values.has('includeAllocation') ?
      readAllocation(form.querySelector('[data-allocation]')) : null,
    ...Object.fromEntries(clauses.map(([key]) => [key, get(key)])),
    summary: get('summary'), agreement: get('agreement'),
    dissent: get({ consensus: 'consensusDissent', summary: 'summaryDissent', disagreement: 'dissent' }[mode]),
  };
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-step], button[data-action]');
  if (!button) return;
  if (button.dataset.step !== undefined) {
    const step = Number(button.dataset.step);
    if (step <= (session?.step ?? -1) && step !== activeStep) go(step);
    return;
  }
  switch (button.dataset.action) {
    case 'resume': go(session.step); break;
    case 'library': openArchive('library'); break;
    case 'records': openArchive('records'); break;
    case 'reset': openReset(); break;
    case 'confirm-reset': {
      const cleared = clearSession(getStorage);
      if (!cleared && hasStoredRecord) {
        const error = document.querySelector('#reset-error');
        error.textContent = '브라우저 저장 기록을 삭제할 수 없습니다. 같은 탭에서 다시 시도해 주세요.';
        error.hidden = false;
        return;
      }
      session = null;
      hasStoredRecord = false;
      storageStatus = cleared ? 'empty' : 'unavailable';
      reset.close();
      go(-1, '활동 기록을 초기화했습니다.');
      break;
    }
    case 'start-meeting': commit(startMeeting(session)); go(session.step); break;
    case 'go-history': go(session.step); break;
    case 'personal-json': downloadRecord(personalExport(session), '개인최초전략'); break;
    case 'report-json': downloadRecord(reportExport(session), '학습보고서'); break;
    case 'group-json': downloadRecord({ kind: '1923-group-resolution', schemaVersion: VERSION,
      title: TITLE, anonymousCode: session.anonymousCode, group: session.group }, '모둠결의문'); break;
    case 'legacy-json':
      try {
        const legacy = getStorage().getItem(LEGACY_KEY);
        if (legacy === null) throw new Error();
        download(legacy, '독립의길-이전네노선기록.json');
      } catch {
        button.parentElement.querySelector('[data-output-feedback]').textContent = '이전 기록에 접근할 수 없습니다.';
      }
      break;
    case 'print': window.print(); break;
    case 'print-group': printGroup(); break;
    case 'copy-group': copyRecord(button, 'main .group-document'); break;
    case 'copy-report': copyRecord(button, '#report .report-body'); break;
    case 'preview-group': {
      const form = button.form;
      const errorBox = form.querySelector('.form-error');
      errorBox.hidden = true;
      try {
        const draft = finishGroup(session, groupResult(form)).group;
        openDialog(output, '결의문 미리보기', `<p class="muted">미리보기입니다. 창을 닫고 수정하거나 확정할 수 있습니다.</p>${groupDocument(draft)}`);
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
      }
      break;
    }
    case 'remove-member':
      commit(removeMember(session, button.dataset.code));
      refreshComparison();
      memberFeedback('비교 목록에서 삭제했습니다.');
      document.querySelector('[data-action="examples"]').focus();
      break;
    case 'examples':
      showExamples = !showExamples;
      button.textContent = showExamples ? '예시 닫기' : '예시 보기';
      button.setAttribute('aria-pressed', showExamples);
      refreshComparison();
      break;
  }
});

document.addEventListener('toggle', event => {
  const details = event.target;
  if (!(details instanceof HTMLDetailsElement) || !details.open || !details.isConnected) return;
  if (details.dataset.route && session) {
    commit(visitRoute(session, details.dataset.route));
    updateLibraryStatus();
  }
}, true);

document.addEventListener('input', event => {
  const input = event.target;
  const editor = input.closest('[data-allocation]');
  if (!editor) return;
  const row = input.closest('.alloc-row');
  if (!row) return;
  if (input.matches('[data-range]')) row.querySelector('[data-points]').value = input.value;
  if (input.matches('[data-points]') && Number.isFinite(input.valueAsNumber)) {
    row.querySelector('[data-range]').value = input.value;
  }
  updateAllocation(editor);
});

document.addEventListener('change', async event => {
  const input = event.target;
  if (input.name === 'includeAllocation') {
    input.form.querySelector('[data-personal-allocation]').hidden = !input.checked;
  }
  if (input.name === 'groupMode') {
    document.querySelectorAll('[data-group-pane]').forEach(pane => { pane.hidden = pane.dataset.groupPane !== input.value; });
  }
  if (input.id !== 'member-file' || !input.files.length) return;
  const file = input.files[0];
  input.value = '';
  try {
    if (file.size > 1_000_000) throw new Error('1MB 이하의 전략 JSON 파일을 선택해 주세요.');
    const member = parseMemberJson(await file.text());
    if (!input.isConnected) return;
    commit(addMember(session, member.anonymousCode, member.allocation, member.reason, member.sourceIds));
    refreshComparison();
    memberFeedback('개인 전략을 불러왔습니다.');
  } catch (error) {
    if (input.isConnected) memberFeedback(error.message, true);
  }
});

document.addEventListener('submit', event => {
  const form = event.target;
  const type = form.dataset.form;
  if (!type) return;
  event.preventDefault();
  const values = new FormData(form);
  const get = key => values.get(key) ?? '';
  const getAllocation = () => readAllocation(form.querySelector('[data-allocation]'));
  const errorBox = form.querySelector('.form-error');
  if (errorBox) errorBox.hidden = true;
  try {
    let message = '';
    switch (type) {
      case 'start': commit(createSession(get('code').trim())); break;
      case 'initial':
        commit(setInitial(session, getAllocation(), get('reason'), values.getAll('source')));
        message = '최초 전략과 근거를 확정했습니다.';
        break;
      case 'member':
        commit(addMember(session, get('code').trim(), getAllocation(), get('memberReason')));
        form.reset();
        resetAllocation(form.querySelector('[data-allocation]'), DEFAULT_ALLOCATION);
        refreshComparison();
        memberFeedback('모둠원 전략을 비교 목록에 추가했습니다.');
        return;
      case 'discussion': commit(finishDiscussion(session, get('mode'), get('notes'), get('agreement'), get('dissent'))); break;
      case 'group':
        commit(finishGroup(session, groupResult(form)));
        go(activeStep, '모둠 결의문을 저장했습니다.');
        return;
      case 'reflection':
        commit(finishReflection(session, get('reflection')));
        go(session.step, '성찰을 저장했습니다.');
        document.querySelector('#report').focus();
        return;
    }
    go(session.step, message);
  } catch (error) {
    if (!errorBox) { memberFeedback(error.message, true); return; }
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  }
});

render();
