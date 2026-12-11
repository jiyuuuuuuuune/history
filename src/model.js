import { routes, TITLE } from './content.js';

export const VERSION = 2;
export const STORAGE_KEY = '1923-independence-session-v2';
export const LEGACY_KEY = '1923-independence-session-v1';
export const DEFAULT_ALLOCATION = routes.map(() => 100 / routes.length);
export const total = values => values.reduce((sum, value) => sum + value, 0);
export const validPoints = value => Number.isInteger(value) && value >= 0 && value <= 100 && value % 5 === 0;
export const validAllocation = values => Array.isArray(values) && values.length === routes.length &&
  Array.from(values).every(validPoints) && total(values) === 100;

const isText = value => typeof value === 'string' && value.length <= 4000;
const hasText = value => isText(value) && Boolean(value.trim());
const validCode = value => typeof value === 'string' && /^[\p{L}\p{N}_-]{1,20}$/u.test(value);
const ensure = (condition, message) => { if (!condition) throw new Error(message); };
const routeIds = routes.map(route => route.id);
// R6 was the founding statement. Keep accepting it in saved work and strategy imports.
const sourceIdsAllowed = [...routes.flatMap(route => route.sourceIds), 'R6'];
const uniqueIds = (values, allowed) => Array.isArray(values) &&
  new Set(values).size === values.length && Array.from(values).every(id => allowed.includes(id));
export const clauses = [
  ['strategy', '제1조. 우리 모둠의 독립운동 전략'],
  ['rationale', '제2조. 전략 선택의 역사적 근거'],
  ['limitations', '제3조. 전략의 한계 및 보완 방안'],
  ['cooperation', '제4조. 독립운동 노선 간 협력 방안'],
];

export function createSession(code) {
  ensure(validCode(code), '익명 코드는 1~20자의 문자, 숫자, 밑줄 또는 하이픈으로 입력해 주세요.');
  return { schemaVersion: VERSION, anonymousCode: code, step: 0, visitedRoutes: [],
    initial: null, members: [], discussion: null, group: null, reflection: '' };
}

export function visitRoute(session, id) {
  ensure(routeIds.includes(id), '알 수 없는 자료입니다.');
  if (session.visitedRoutes.includes(id)) return session;
  return { ...session, visitedRoutes: [...session.visitedRoutes, id] };
}

export function setInitial(session, allocation, reason, sourceIds) {
  ensure(session.step === 0 && !session.initial, '최초 전략은 한 번만 확정할 수 있습니다.');
  ensure(validAllocation(allocation), '각 노선에 0~100을 5점 단위로 배분하고 합계를 100으로 맞춰 주세요.');
  ensure(hasText(reason), '최초 전략의 근거를 입력해 주세요.');
  ensure(uniqueIds(sourceIds, sourceIdsAllowed), '선택한 자료 ID를 확인해 주세요.');
  const initial = { allocation: [...allocation], reason: reason.trim(), sourceIds: [...sourceIds] };
  return { ...session, initial };
}

export function startMeeting(session) {
  ensure(session.step === 0 && session.initial, '최초 전략을 확정한 뒤 모둠 회의를 시작할 수 있습니다.');
  return { ...session, step: 1 };
}

export function addMember(session, code, allocation, reason, sourceIds = []) {
  ensure(session.step === 1, '모둠 회의에서만 비교 대상을 추가할 수 있습니다.');
  const member = memberStrategy(code, allocation, reason, sourceIds);
  ensure(code.toLowerCase() !== session.anonymousCode.toLowerCase() &&
    !session.members.some(item => item.anonymousCode.toLowerCase() === code.toLowerCase()), '이미 비교에 포함된 익명 코드입니다.');
  return { ...session, members: [...session.members, member] };
}

function memberStrategy(code, allocation, reason, sourceIds) {
  ensure(validCode(code), '다른 학생의 익명 코드를 1~20자로 입력해 주세요.');
  ensure(validAllocation(allocation), '배분은 0~100, 5점 단위로 입력해 합계를 100으로 맞춰 주세요.');
  ensure(hasText(reason), '모둠원의 최초 전략 근거를 입력해 주세요.');
  ensure(uniqueIds(sourceIds, sourceIdsAllowed), '모둠원 전략의 자료 ID를 확인해 주세요.');
  return { anonymousCode: code, allocation: [...allocation], reason: reason.trim(), sourceIds: [...sourceIds] };
}

export function removeMember(session, code) {
  ensure(session.step === 1, '모둠 회의에서만 비교 대상을 삭제할 수 있습니다.');
  return { ...session, members: session.members.filter(member => member.anonymousCode !== code) };
}

export function finishDiscussion(session, mode, notes, agreement, dissent) {
  ensure(session.step === 1 && ['representative', 'personal'].includes(mode), '모둠 회의 기록 방법을 선택해 주세요.');
  ensure(hasText(notes), '토의 핵심 내용을 입력해 주세요.');
  ensure(isText(agreement) && isText(dissent), '합의 사항과 의견 차이를 각각 4,000자 이내로 작성해 주세요.');
  return { ...session, discussion: { mode, notes: notes.trim(), agreement: agreement.trim(), dissent: dissent.trim() }, step: 2 };
}

export function finishGroup(session, result) {
  ensure(session.step === 2, '모둠 결의문을 작성할 수 있는 단계가 아닙니다.');
  const { mode, allocation = null, dissent } = result;
  ensure(isText(dissent), '합의하지 못한 의견을 4,000자 이내로 작성해 주세요.');
  let group;
  if (session.discussion.mode === 'personal') {
    ensure(mode === 'summary' && hasText(result.summary), '모둠 결의문 요약을 입력해 주세요.');
    ensure(allocation === null || validAllocation(allocation), '모둠 배분은 0~100, 5점 단위로 입력해 합계를 100으로 맞춰 주세요.');
    group = { mode, allocation: allocation && [...allocation], summary: result.summary.trim(), dissent: dissent.trim() };
  } else if (mode === 'consensus') {
    ensure(validAllocation(allocation), '공동 배분은 0~100, 5점 단위로 입력해 합계를 100으로 맞춰 주세요.');
    ensure(clauses.every(([key]) => hasText(result[key])), '결의문 제1조부터 제4조까지 작성해 주세요.');
    group = { mode, allocation: [...allocation],
      ...Object.fromEntries(clauses.map(([key]) => [key, result[key].trim()])), dissent: dissent.trim() };
  } else {
    ensure(mode === 'disagreement', '모둠의 공동 배분 합의 여부를 선택해 주세요.');
    ensure(hasText(result.agreement) && hasText(dissent),
      '합의 사항과 남은 의견 차이를 각각 작성해 주세요. 합의 사항이 없다면 그 점을 적어 주세요.');
    group = { mode, allocation: null, agreement: result.agreement.trim(), dissent: dissent.trim() };
  }
  return { ...session, group, step: 3 };
}

export function finishReflection(session, reflection) {
  ensure(session.step === 3, '성찰은 마지막 단계에서 작성할 수 있습니다.');
  ensure(hasText(reflection), '성찰을 입력해 주세요.');
  return { ...session, reflection: reflection.trim() };
}

export function validateSession(data) {
  ensure(data && data.schemaVersion === VERSION && typeof data.updatedAt === 'string' &&
    Number.isFinite(Date.parse(data.updatedAt)), '지원되는 학습 기록 버전 또는 저장 시각을 확인할 수 없습니다.');
  let restored = createSession(data.anonymousCode);
  ensure(uniqueIds(data.visitedRoutes, routeIds), '자료 열람 기록이 올바르지 않습니다.');
  for (const id of data.visitedRoutes) restored = visitRoute(restored, id);
  if (data.initial) restored = setInitial(restored, data.initial.allocation, data.initial.reason, data.initial.sourceIds);
  if (data.step >= 1) restored = startMeeting(restored);
  ensure(Array.isArray(data.members), '모둠 비교 기록이 올바르지 않습니다.');
  for (const member of data.members) {
    restored = addMember(restored, member.anonymousCode, member.allocation, member.reason, member.sourceIds);
  }
  if (data.discussion) {
    const { mode, notes, agreement, dissent } = data.discussion;
    restored = finishDiscussion(restored, mode, notes, agreement, dissent);
  }
  if (data.group) restored = finishGroup(restored, data.group);
  if (data.reflection) restored = finishReflection(restored, data.reflection);
  for (const [key, value] of Object.entries(restored)) {
    ensure(JSON.stringify(value) === JSON.stringify(data[key]), '저장된 학습 기록의 단계 또는 내용이 일치하지 않습니다.');
  }
  return { ...restored, updatedAt: data.updatedAt };
}

export function personalExport(session) {
  ensure(session.initial, '개인 최초 전략을 먼저 확정해 주세요.');
  return { kind: '1923-personal-strategy', schemaVersion: VERSION,
    ...memberStrategy(session.anonymousCode, session.initial.allocation, session.initial.reason, session.initial.sourceIds) };
}

export function strategyDifferences(session) {
  return session.group?.allocation?.map((points, index) => points - session.initial.allocation[index]) ?? null;
}

export function reportExport(session) {
  ensure(session.reflection, '성찰을 저장한 후 보고서를 내보낼 수 있습니다.');
  return { kind: '1923-learning-report', title: TITLE, ...session, comparison: strategyDifferences(session) };
}

export function parseMemberJson(text) {
  ensure(text.length <= 1_000_000, '1MB 이하의 전략 JSON 파일을 선택해 주세요.');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('JSON 파일의 형식이 올바르지 않습니다.'); }
  ensure(data?.schemaVersion !== 1, '이 파일은 이전 네 노선 버전입니다. 현재 다섯 노선으로 자동 변환할 수 없습니다.');
  ensure(data?.schemaVersion === VERSION, '지원하는 버전의 전략 JSON 파일을 선택해 주세요.');
  if (data.kind === '1923-learning-report') {
    try { return personalExport(validateSession(data)); }
    catch { throw new Error('학습 보고서의 최초 전략을 확인할 수 없습니다.'); }
  }
  ensure(data.kind === '1923-personal-strategy', '이 앱에서 내보낸 개인 최초 전략 JSON을 선택해 주세요.');
  return memberStrategy(data.anonymousCode, data.allocation, data.reason, data.sourceIds);
}

export function loadSession(getStorage) {
  try {
    const storage = getStorage();
    const legacy = storage.getItem(LEGACY_KEY) !== null;
    const text = storage.getItem(STORAGE_KEY);
    if (text === null) return { status: 'empty', session: null, legacy };
    try { return { status: 'saved', session: validateSession(JSON.parse(text)), legacy }; }
    catch { return { status: 'invalid', session: null, legacy }; }
  } catch { return { status: 'unavailable', session: null, legacy: false }; }
}

export function saveSession(getStorage, session) {
  const updated = { ...session, updatedAt: new Date().toISOString() };
  try {
    getStorage().setItem(STORAGE_KEY, JSON.stringify(updated));
    return { session: updated, saved: true };
  } catch { return { session: updated, saved: false }; }
}

export function clearSession(getStorage) {
  try { getStorage().removeItem(STORAGE_KEY); return true; }
  catch { return false; }
}
