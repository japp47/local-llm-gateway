import { describe, expect, it } from 'vitest';
import {
  classifyHost,
  classifyWhere,
  isCloudModel,
  receiptFromGeneration,
} from '../src/services/receipt.js';

describe('privacy receipt: where an answer is made', () => {
  it('recognises Ollama cloud models by tag, suffix or remote host', () => {
    expect(isCloudModel('gemma4:cloud')).toBe(true);
    expect(isCloudModel('gpt-oss:120b-cloud')).toBe(true);
    expect(isCloudModel('deepseek-v3.1:671b-cloud')).toBe(true);
    expect(isCloudModel('llama3.2:3b')).toBe(false);
    expect(isCloudModel('cloudy-model:latest')).toBe(false); // "cloud" inside a name is not the tag
    expect(isCloudModel('renamed:latest', 'https://ollama.com:443')).toBe(true); // Ollama's own flag wins
  });

  it('classifies Ollama addresses without DNS lookups', () => {
    for (const h of ['127.0.0.1', 'localhost', '::1', '[::1]', 'host.docker.internal', '127.0.1.1'])
      expect(classifyHost(h)).toBe('this_computer');
    for (const h of [
      '192.168.1.9',
      '10.0.0.5',
      '172.20.1.1',
      '100.101.102.103',
      'gpu-box.local',
      'mac.tail1234.ts.net',
      'gpu-box',
      'fd12::1',
    ]) {
      expect(classifyHost(h)).toBe('your_network');
    }
    for (const h of ['8.8.8.8', '172.32.0.1', '100.128.0.1', 'api.example.com', '2001:db8::1'])
      expect(classifyHost(h)).toBe('internet');
  });

  it('a cloud model goes to the internet even through a local Ollama', () => {
    expect(classifyWhere('http://127.0.0.1:11434', { name: 'llama3.2:3b' })).toEqual({
      where: 'this_computer',
      host: '127.0.0.1',
    });
    expect(classifyWhere('http://127.0.0.1:11434', { name: 'gemma4:cloud' })).toEqual({
      where: 'internet',
      host: 'ollama.com',
    });
    expect(
      classifyWhere('http://127.0.0.1:11434', {
        name: 'x:latest',
        remoteHost: 'https://ollama.com:443',
      }),
    ).toEqual({ where: 'internet', host: 'ollama.com' });
    expect(classifyWhere('http://gpu-box.local:11434', { name: 'llama3.2:3b' })).toEqual({
      where: 'your_network',
      host: 'gpu-box.local',
    });
  });

  it('builds the receipt from a stored generation; none for rows from before receipts', () => {
    const g = {
      location: 'this_computer',
      endpointHost: '127.0.0.1',
      provider: 'ollama',
      model: 'llama3.2:3b',
      modelDigest: 'sha256:abc',
      sentMessages: 3,
      droppedMessages: 1,
      clientKind: 'session',
      clientName: 'Android phone',
      requestId: 'req_1',
      createdAt: new Date('2026-11-27T10:00:00Z'),
    };
    expect(receiptFromGeneration(g, 'this_computer')).toEqual({
      where: 'this_computer',
      host: '127.0.0.1',
      provider: 'ollama',
      model: 'llama3.2:3b',
      modelDigest: 'sha256:abc',
      sentMessages: 3,
      droppedMessages: 1,
      from: { kind: 'session', name: 'Android phone' },
      savedOn: 'this_computer',
      requestId: 'req_1',
      createdAt: '2026-11-27T10:00:00.000Z',
    });
    expect(
      receiptFromGeneration({ ...g, location: null, endpointHost: null }, 'server'),
    ).toBeNull();
  });
});
