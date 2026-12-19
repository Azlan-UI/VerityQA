import type { ConfigService } from '@nestjs/config';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArtifactStore } from '../artifacts/artifact-store';
import { HttpMethod } from '../database/entities/api-endpoint.enums';
import { StepAction } from '../database/entities/test-case.enums';
import { TestRunStatus } from '../database/entities/test-run.enums';
import { readOpinion } from '../ai-analysis/analyst';
import { decideStatus } from './run-closing';
import { findToken, isSame, readField } from './runner/api-driver';
import { describeStep } from './runner/describe';
import { Redactor } from './runner/redactor';
import { TestInputs } from './runner/test-inputs';
import { cleanTrace } from './runner/trace-cleaner';

const ACCOUNT = { username: 'ann@example.com', password: 'p&ss "w" /1' };

describe('decideStatus', () => {
  const none = {
    passed: 0,
    failed: 0,
    blocked: 0,
    skipped: 0,
    inconclusive: 0,
  };
  it.each([
    [{ passed: 2 }, TestRunStatus.PASSED],
    [{ passed: 1, failed: 1 }, TestRunStatus.PARTIAL],
    [{ passed: 1, skipped: 1 }, TestRunStatus.PARTIAL],
    [{ failed: 1, blocked: 1 }, TestRunStatus.FAILED],
    [{ blocked: 1, inconclusive: 1 }, TestRunStatus.ERROR],
  ])('%j gives %s', (counts, status) => {
    expect(decideStatus({ ...none, ...counts })).toBe(status);
  });
});

describe('TestInputs', () => {
  const inputs = new TestInputs([{ name: 'id', value: '../a?b' }], ACCOUNT);
  const request = (path: string, body?: string) => ({
    action: StepAction.REQUEST,
    method: HttpMethod.POST,
    path,
    body,
  });

  it('cannot change where a path leads', () => {
    expect(inputs.step(request('/items/{{id}}')).path).toBe(
      '/items/..%2Fa%3Fb',
    );
    const empty = new TestInputs([{ name: 'x', value: '' }], null);
    expect(() => empty.step(request('/{{x}}/evil.example'))).toThrow('path');
  });

  it('keeps a body valid JSON', () => {
    const { body } = inputs.step(
      request('/x', '{"password":"{{ account.password }}"}'),
    );
    expect(JSON.parse(body!)).toEqual({ password: ACCOUNT.password });
    expect(() => inputs.step(request('/x', '{"id":{{id}}}'))).toThrow('JSON');
  });

  it('says what is missing', () => {
    const open = { action: StepAction.OPEN, path: '/{{account.username}}' };
    expect(() => new TestInputs([], null).step(open)).toThrow(
      'no test account',
    );
    expect(() => new TestInputs([], null).step(request('/{{id}}'))).toThrow(
      '"id" is missing',
    );
  });

  it('does not fill in a value that looks like a placeholder', () => {
    const tricky = new TestInputs(
      [{ name: 'a', value: '{{account.password}}' }],
      ACCOUNT,
    );
    const step = { action: StepAction.FILL, target: 'x', value: '{{a}}' };
    expect(tricky.step(step).value).toBe('{{account.password}}');
  });
});

describe('Redactor', () => {
  const redactor = new Redactor(Object.values(ACCOUNT));

  it.each([
    ACCOUNT.password,
    encodeURIComponent(ACCOUNT.password),
    new URLSearchParams({ p: ACCOUNT.password }).toString(),
    JSON.stringify(ACCOUNT.password),
    Buffer.from(ACCOUNT.password).toString('base64'),
  ])('hides the password written as %s', (form) => {
    const text = redactor.text(`before ${form} after`);
    expect(text).toContain('[redacted]');
    expect(text).toMatch(/^before .* after$/);
    expect(redactor.contains(text)).toBe(false);
  });

  it('hides secret-looking fields and parameters', () => {
    const text =
      redactor.json({ name: 'Lamp', session_token: 'abc' }) +
      redactor.url('https://example.com/a?token=abc&page=2');
    expect(text).not.toContain('abc');
    expect(text).toContain('Lamp');
    expect(text).toContain('page=2');
  });
});

describe('cleanTrace', () => {
  it('cleans events and drops files it does not know', () => {
    const event = {
      type: 'before',
      callId: 'call@1',
      params: {
        value: ACCOUNT.password,
        url: 'https://example.com/?token=abc',
        cookie: 'sid=1',
      },
    };
    const picture = 'screencast/page@3e2114c5-1797.jpeg';
    const frame = { type: 'screencast-frame', file: picture };
    const lines = [event, frame].map((item) => JSON.stringify(item));
    const zip = Buffer.from(
      zipSync({
        'trace.trace': strToU8(lines.join('\n')),
        [picture]: strToU8('picture'),
        'resources/body.json': strToU8(ACCOUNT.password),
      }),
    );
    const files = unzipSync(cleanTrace(zip, new Redactor([ACCOUNT.password])));
    expect(Object.keys(files).sort()).toEqual([picture, 'trace.trace']);
    const [cleaned, cleanedFrame] = Buffer.from(files['trace.trace'])
      .toString()
      .split('\n')
      .map((line) => JSON.parse(line) as unknown);
    expect(cleanedFrame).toEqual(frame);
    expect(cleaned).toEqual({
      type: 'before',
      callId: 'call@1',
      params: {
        value: '[redacted]',
        url: 'https://example.com/?token=redacted',
        cookie: '[redacted]',
      },
    });
  });
});

describe('API checks', () => {
  it('reads fields by path', () => {
    const body = { items: [{ name: 'Lamp', price: null }] };
    expect(readField(body, 'items.0.name')).toBe('Lamp');
    expect(readField(body, 'items.0.price')).toBeNull();
    expect(readField(body, 'items.1.name')).toBeUndefined();
    expect(readField(body, 'constructor')).toBeUndefined();
  });

  it('compares values by meaning', () => {
    expect(isSame('2', '2')).toBe(true);
    expect(isSame(2, '2')).toBe(true);
    expect(isSame(true, 'true')).toBe(true);
    expect(isSame(null, 'null')).toBe(true);
    expect(isSame(2, '3')).toBe(false);
    expect(isSame({ a: 1 }, 'not JSON')).toBe(false);
  });

  it('finds a sign-in token, but nothing that breaks a header', () => {
    expect(findToken({ user: { id: 1 }, access_token: 'abc' })).toBe('abc');
    expect(findToken({ data: { token: 'abc' } })).toBe('abc');
    expect(findToken({ token: 'a\r\nX-Evil: 1' })).toBeNull();
    expect(findToken({ tokenCount: 'abc' })).toBeNull();
    expect(findToken('abc')).toBeNull();
  });
});

describe('describeStep', () => {
  it('shows placeholders, not values', () => {
    expect(
      describeStep({
        action: StepAction.FILL,
        target: 'Password',
        value: '{{account.password}}',
      }),
    ).toBe('Fill "Password" with "{{account.password}}"');
  });
});

describe('readOpinion', () => {
  it('refuses answers without an observation or a cause', () => {
    expect(readOpinion('no JSON')).toBeNull();
    expect(readOpinion('{"observed":"x","possibleCauses":[]}')).toBeNull();
    expect(readOpinion('{"possibleCauses":["x"]}')).toBeNull();
  });

  it('keeps only known fields', () => {
    const answer = {
      observed: 'x',
      possibleCauses: ['a', 1, 'b', 'c', 'd'],
      severity: 'HIGH',
      nextSteps: 'none',
      status: 'PASSED',
    };
    expect(readOpinion(JSON.stringify(answer))).toEqual({
      observed: 'x',
      possibleCauses: ['a', 'b', 'c'],
      severity: 'HIGH',
      nextSteps: [],
    });
  });
});

describe('ArtifactStore', () => {
  it('stays inside its folder', async () => {
    const root = await mkdtemp(join(tmpdir(), 'verityqa-store-'));
    const config = { get: () => root } as unknown as ConfigService;
    const store = new ArtifactStore(config);
    try {
      const file = await store.save('run', 'txt', Buffer.from('hello'));
      expect(file.sizeBytes).toBe(5);
      await expect(
        store.save('../out', 'txt', Buffer.from('x')),
      ).rejects.toThrow('outside');
      await expect(store.read('../secret.txt')).rejects.toThrow('outside');
      await store.remove(file.storagePath);
      expect(await store.read(file.storagePath)).toBeNull();
      expect(await readdir(root)).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
