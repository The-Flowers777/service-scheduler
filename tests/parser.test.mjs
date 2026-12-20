import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickText } from '../src/domain/parser.ts';

const now = new Date(2026, 11, 20, 10, 0).getTime();

test('解析姓名、明天下午三点、地址与服务', () => {
  const r = parseQuickText('张姐 明天下午三点 望京SOHO 3号楼502 理疗两小时', now);
  assert.equal(r.name, '张姐');
  assert.equal(new Date(r.startAt).getHours(), 15);
  assert.equal(new Date(r.startAt).getMinutes(), 0);
  assert.equal(new Date(r.startAt).getDate(), 21);
  assert.equal(r.address, '望京SOHO 3号楼502');
  assert.equal(r.serviceHint, '理疗');
  assert.equal(r.durationHintMin, 120);
});

test('解析手机号并匹配客户姓名', () => {
  const r = parseQuickText('18741444187 李师傅 后天 14:30 幸福小区5号楼 换药', now);
  assert.equal(r.phone, '18741444187');
  assert.equal(r.name, '李师傅');
  assert.equal(new Date(r.startAt).getDate(), 22);
  assert.equal(new Date(r.startAt).getHours(), 14);
  assert.equal(new Date(r.startAt).getMinutes(), 30);
  assert.equal(r.serviceHint, '换药');
});

test('解析下周一上午九点半', () => {
  const r = parseQuickText('王女士 下周一上午九点半 康复训练', now);
  assert.equal(r.name, '王女士');
  assert.equal(new Date(r.startAt).getHours(), 9);
  assert.equal(new Date(r.startAt).getMinutes(), 30);
  assert.equal(new Date(r.startAt).getDay(), 1);
});

test('解析失败不抛错，只返回空字段', () => {
  const r = parseQuickText('随便说一句没有结构的话', now);
  assert.equal(r.startAt, undefined);
  assert.equal(r.phone, undefined);
  assert.equal(r.raw, '随便说一句没有结构的话');
});
