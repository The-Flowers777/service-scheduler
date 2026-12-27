import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aiConfigReady,
  aiErrorText,
  buildAiRequest,
  bytesToBase64,
  isAiEndpointValid,
  normalizeAiFill,
  noteRejectText,
  parseAiJson,
  sanitizeAiNote,
  NOTE_DISCLAIMER,
} from '../src/domain/ai.ts';

const NOW = new Date(2026, 11, 27, 15, 0).getTime(); // 2026-12-27 周日 15:00

test('isAiEndpointValid 仅接受 https 或本机调试 http', () => {
  assert.equal(isAiEndpointValid('https://ai.example.workers.dev'), true);
  assert.equal(isAiEndpointValid('http://localhost:8787'), true);
  assert.equal(isAiEndpointValid('http://127.0.0.1:8787'), true);
  assert.equal(isAiEndpointValid('http://evil.example.com'), false);
  assert.equal(isAiEndpointValid('https://' + 'a'.repeat(300)), false);
  assert.equal(isAiEndpointValid(''), false);
  assert.equal(isAiEndpointValid('ftp://x'), false);
});

test('aiConfigReady 需要总开关打开且地址有效', () => {
  assert.equal(aiConfigReady({ aiFillEnabled: true, aiEndpoint: 'https://a.workers.dev' }), true);
  assert.equal(aiConfigReady({ aiFillEnabled: false, aiEndpoint: 'https://a.workers.dev' }), false);
  assert.equal(aiConfigReady({ aiFillEnabled: true, aiEndpoint: ' ' }), false);
  assert.equal(aiConfigReady({ aiFillEnabled: true, aiEndpoint: 'https://a.workers.dev', extra: 1 }), true);
});

test('buildAiRequest 构造统一协议体，口令不进 URL；地址非法返回 null', () => {
  const req = buildAiRequest({ endpoint: ' https://a.workers.dev ', token: 'secret' }, 'fill', { text: '张姐 明天上午九点' });
  assert.ok(req);
  assert.equal(req.url, 'https://a.workers.dev');
  assert.equal(req.headers.Authorization, 'Bearer secret');
  const body = JSON.parse(req.body);
  assert.equal(body.mode, 'fill');
  assert.equal(body.text, '张姐 明天上午九点');

  const anon = buildAiRequest({ endpoint: 'https://a.workers.dev', token: '' }, 'ping', {});
  assert.equal(anon.headers.Authorization, undefined);

  assert.equal(buildAiRequest({ endpoint: 'http://remote.example.com', token: 'x' }, 'fill', {}), null);
});

test('parseAiJson 对空响应、非 JSON、数组分别抛明确错误码', () => {
  assert.throws(() => parseAiJson(''), /AI_EMPTY_RESPONSE/);
  assert.throws(() => parseAiJson('<html>oops</html>'), /AI_BAD_JSON/);
  assert.throws(() => parseAiJson('[1,2,3]'), /AI_BAD_SCHEMA/);
  assert.deepEqual(parseAiJson('{"ok":true}'), { ok: true });
});

test('normalizeAiFill 抽槽结果归一化：姓名、电话、地址、服务、多天天数', () => {
  const { parsed, fields } = normalizeAiFill({
    name: '张姐',
    phone: '138-0013-8000',
    address: '望京SOHO 3号楼 502',
    date_label: '明天',
    time_label: '上午九点',
    service_hint: '输液',
    plan_days: 3,
    note: '带门禁卡，需换鞋套',
  }, NOW);

  assert.equal(parsed.name, '张姐');
  assert.equal(parsed.phone, '13800138000');
  assert.equal(parsed.address, '望京SOHO 3号楼 502');
  assert.equal(parsed.serviceHint, '输液');
  assert.equal(parsed.planDays, 3);
  assert.equal(parsed.note, '带门禁卡，需换鞋套');
  assert.ok(parsed.startAt, '应解析出开始时间');
  const d = new Date(parsed.startAt);
  assert.equal(d.getDate(), 28);
  assert.equal(d.getHours(), 9);
  assert.equal(d.getMinutes(), 0);
  assert.equal(fields, 6);
});

test('normalizeAiFill 忽略越界天数与诊疗性备注，不编造未提供的字段', () => {
  const { parsed, fields } = normalizeAiFill({
    name: '',
    phone: '123',
    date_label: '',
    time_label: '',
    plan_days: 99,
    note: '建议服用降压药，剂量每次 10 毫克',
  }, NOW);

  assert.equal(parsed.name, undefined);
  assert.equal(parsed.phone, undefined);
  assert.equal(parsed.planDays, undefined);
  assert.equal(parsed.note, undefined, '诊疗性备注必须被丢弃');
  assert.equal(parsed.startAt, undefined);
  assert.equal(fields, 0);
});

test('sanitizeAiNote 附加免责声明并拒绝诊断/用药建议', () => {
  const good = sanitizeAiNote('已记录：张姐家老人在家输液，需自带留置针耗材，家属 12 点在。');
  assert.equal(good.ok, true);
  assert.ok(good.note?.includes('已记录'));
  assert.ok(good.note?.includes(NOTE_DISCLAIMER));
  assert.ok(good.note.length <= 300 + NOTE_DISCLAIMER.length + 3);

  assert.equal(sanitizeAiNote('').ok, false);
  assert.equal(sanitizeAiNote('   ').reason, 'empty');
  assert.equal(sanitizeAiNote('建议服用阿莫西林，每次 0.5 毫克').reason, 'medical_advice');
  assert.equal(sanitizeAiNote('可能是肺炎，建议输液治疗').reason, 'medical_advice');
  assert.equal(sanitizeAiNote('已记录：' + '事'.repeat(800)).reason, 'too_long');
});

test('bytesToBase64 与标准实现一致（覆盖长度 1/2/3 边界）', () => {
  for (const sample of ['', 'a', 'ab', 'abc', 'abcd', '服务预约']) {
    const bytes = new TextEncoder().encode(sample);
    assert.equal(bytesToBase64(bytes), Buffer.from(sample, 'utf8').toString('base64'));
  }
});

test('错误与拒绝原因映射为可读中文', () => {
  assert.match(aiErrorText(new Error('AI_TIMEOUT')), /超时/);
  assert.match(aiErrorText(new Error('AI_UNAUTHORIZED')), /口令/);
  assert.match(aiErrorText(new Error('ASR_FAILED')), /语音识别失败/);
  assert.match(aiErrorText(new Error('AI_BAD_CONFIG')), /https/);
  assert.match(aiErrorText(new Error('WHAT')), /本地规则/);
  assert.match(noteRejectText('medical_advice'), /不生成|只整理/);
  assert.match(noteRejectText('empty'), /没有可整理/);
});
