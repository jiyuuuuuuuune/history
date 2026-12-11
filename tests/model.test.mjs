import test from 'node:test';
import assert from 'node:assert/strict';
import { history, routes, sources, steps, TITLE } from '../src/content.js';
import * as model from '../src/model.js';

const initialPoints = [40, 25, 15, 10, 10];
const groupPoints = [20, 25, 25, 15, 15];
const first = () => model.setInitial(model.createSession('H01'), initialPoints, '전략의 역사적 근거', ['R2']);
const meeting = () => model.startMeeting(first());
const discussion = (mode = 'representative', session = meeting()) =>
  model.finishDiscussion(session, mode, '토의 내용', '주요 합의', '남은 의견');
const resolution = {
  mode: 'consensus', allocation: groupPoints, strategy: '전략', rationale: '근거',
  limitations: '한계와 보완', cooperation: '협력 방안', dissent: '소수 의견',
};

function memoryStorage() {
  const store = new Map();
  return {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
}

test('정식 단계와 다섯 노선 순서, 날짜에 맞는 사료와 읽기 질문', () => {
  assert.equal(TITLE, '獨立 독립의 길');
  assert.deepEqual(steps, ['최초 전략 설계', '모둠 회의', '모둠 결의문', '실제 역사와 성찰']);
  assert.deepEqual(routes.map(route => route.name), ['무장투쟁론', '외교독립론', '실력양성론', '의열투쟁론', '민중혁명론']);
  assert.deepEqual(model.DEFAULT_ALLOCATION, [20, 20, 20, 20, 20]);
  assert.equal(new Set(routes.map(route => route.color)).size, routes.length);
  for (const route of routes) {
    assert.equal(route.questions.length, 2);
    for (const id of route.sourceIds) {
      for (const key of ['title', 'date', 'author', 'kind', 'excerpt', 'glossary', 'summary', 'question', 'citation', 'url']) {
        assert.ok(sources[id][key], id + ' ' + key);
      }
      assert.doesNotMatch(sources[id].date, /192[4-9]|193[0-9]/);
    }
  }
  assert.equal(sources.R4.url, sources.R5.url);
  assert.notEqual(sources.R4.question, sources.R5.question);
  assert.ok(history.some(item => item.title.includes('신간회')));
});

test('잘못된 합계와 공백 근거를 거절하고 최초 전략을 두 번 확정할 수 없다', () => {
  const start = model.createSession('모둠-01');
  const visited = model.visitRoute(start, 'armed');
  assert.equal(model.visitRoute(visited, 'armed'), visited);
  assert.throws(() => model.startMeeting(start), /최초 전략/);
  for (const points of [[15, 20, 20, 20, 20], [25, 20, 20, 20, 20], [-5, 45, 20, 20, 20],
    [105, 0, 0, 0, 0], [19, 21, 20, 20, 20], [25, 25, 25, 25], Array(5)]) {
    assert.throws(() => model.setInitial(start, points, '이유', []), /합계/);
  }
  assert.throws(() => model.setInitial(start, model.DEFAULT_ALLOCATION, ' \n ', []), /근거/);
  assert.throws(() => model.setInitial(first(), model.DEFAULT_ALLOCATION, '근거', []), /한 번/);
  assert.equal(first().step, 0);
  assert.equal(meeting().step, 1);
});

test('모둠의 최초 배분과 근거를 비교하고 중복 및 네 노선 JSON을 거절한다', () => {
  const added = model.addMember(meeting(), 'H02', groupPoints, '다른 역사적 근거', ['R4']);
  assert.equal(added.members[0].reason, '다른 역사적 근거');
  assert.throws(() => model.addMember(added, 'h02', groupPoints, '중복'), /이미/);
  assert.throws(() => model.addMember(added, 'H03', groupPoints, ''), /근거/);
  assert.throws(() => model.parseMemberJson('{'), /형식/);
  assert.throws(() => model.parseMemberJson('{"schemaVersion":1}'), /네 노선/);
  const personal = model.personalExport(first());
  assert.deepEqual(model.parseMemberJson(JSON.stringify(personal)), {
    anonymousCode: 'H01', ...added.initial,
  });
  assert.equal(model.removeMember(added, 'H02').members.length, 0);
});

test('대표, 이견, 개인 요약 경로를 검증하고 기록을 성찰로 연결한다', () => {
  assert.throws(() => model.finishGroup(discussion(), { ...resolution, strategy: ' ' }), /제1조/);
  assert.throws(() => model.finishGroup(discussion(), { ...resolution, allocation: [20, 20, 20, 20, 15] }), /합계/);
  const regular = model.finishGroup(discussion(), resolution);
  assert.deepEqual(regular.initial.allocation, initialPoints);
  assert.deepEqual(model.strategyDifferences(regular), [-20, 0, 10, 5, 5]);
  const disagreement = model.finishGroup(discussion(), { mode: 'disagreement', agreement: '협력', dissent: '우선순위' });
  const summary = model.finishGroup(discussion('personal'), { mode: 'summary', summary: '공동 전략 요약', allocation: groupPoints, dissent: '' });
  const noAllocation = model.finishGroup(discussion('personal'), { mode: 'summary', summary: '공동 배분 없음', dissent: '' });
  assert.equal(model.strategyDifferences(disagreement), null);
  assert.equal(model.strategyDifferences(noAllocation), null);
  assert.deepEqual(model.strategyDifferences(summary), model.strategyDifferences(regular));
  for (const group of [regular, disagreement, summary, noAllocation]) {
    assert.equal(group.step, 3);
    const { session } = model.saveSession(memoryStorage, model.finishReflection(group, '성찰 기록'));
    const report = model.reportExport(session);
    assert.equal(report.title, TITLE);
    assert.equal(report.reflection, '성찰 기록');
    assert.equal(report.discussion.agreement, '주요 합의');
    for (const key of ['reviews', 'situationOrder', 'final']) assert.equal(Object.hasOwn(report, key), false);
    assert.deepEqual(model.validateSession(JSON.parse(JSON.stringify(report))), session);
    assert.deepEqual(model.parseMemberJson(JSON.stringify(report)).allocation, initialPoints);
  }
});

test('새 기록 저장과 복원·초기화 과정에서 이전 기록 원본을 보존한다', () => {
  const storage = memoryStorage();
  const getStorage = () => storage;
  const prior = '{"schemaVersion":1,"reviews":[]}';
  storage.setItem(model.LEGACY_KEY, prior);
  assert.deepEqual(model.loadSession(getStorage), { status: 'empty', session: null, legacy: true });
  const state = model.finishReflection(model.finishGroup(discussion(), resolution), '성찰');
  const saved = model.saveSession(getStorage, state);
  assert.equal(saved.saved, true);
  assert.deepEqual(model.loadSession(getStorage).session, saved.session);
  assert.equal(storage.getItem(model.LEGACY_KEY), prior);
  storage.setItem(model.STORAGE_KEY, '{');
  assert.equal(model.loadSession(getStorage).status, 'invalid');
  assert.equal(model.clearSession(getStorage), true);
  assert.equal(storage.getItem(model.LEGACY_KEY), prior);
  const blocked = () => { throw new Error('disabled'); };
  assert.equal(model.loadSession(blocked).status, 'unavailable');
  assert.equal(model.saveSession(blocked, state).saved, false);
  assert.equal(model.clearSession(blocked), false);
});
