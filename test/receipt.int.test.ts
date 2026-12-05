// The privacy receipt, end to end through the API: sent in `meta`, stored with the
// generation, returned on transcript messages; cloud models refused unless allowed.
// On both storage backends.
import { afterEach, describe, expect, it } from 'vitest';
import { FakeProvider, makeTestApp, parseSse, PHONE_IP } from './helpers.js';

type T = Awaited<ReturnType<typeof makeTestApp>>;
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Mobile Safari/537.36';

describe('privacy receipt', () => {
  let t: T;
  afterEach(async () => {
    await t?.close();
  });

  const setup = async (env: Record<string, string> = {}) => {
    const provider = new FakeProvider();
    provider.script = { chunks: ['Hi'], usage: { promptTokens: 5, completionTokens: 1 } };
    t = await makeTestApp(provider, env);
    return t.addUser('receipt@example.com');
  };
  const create = async (headers: Record<string, string>, extra: Record<string, unknown> = {}) =>
    (
      await t.app.inject({ method: 'POST', url: '/v1/conversations', headers, payload: extra })
    ).json();
  const send = (
    headers: Record<string, string>,
    id: string,
    content: string,
    extra: Record<string, unknown> = {},
    remoteAddress?: string,
  ) =>
    t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${id}/messages`,
      headers,
      payload: { content, ...extra },
      ...(remoteAddress ? { remoteAddress } : {}),
    });
  const metaOf = (payload: string) => parseSse(payload).find((e) => e.event === 'meta')!.data;

  it('every answer carries a receipt: where, what was sent, who asked; the transcript returns the same one', async () => {
    const a = await setup();
    const conv = await create(a.headers);
    const savedOn = t.deps.config.mode === 'single' ? 'this_computer' : 'server';

    const first = metaOf((await send(a.headers, conv.id, 'one')).payload);
    expect(first.receipt).toMatchObject({
      where: 'this_computer',
      host: '127.0.0.1',
      provider: 'fake',
      model: 'fake-model',
      sentMessages: 1,
      droppedMessages: 0,
      from: { kind: 'key', name: null },
      savedOn,
    });
    expect(first.receipt.requestId).toMatch(/^req_/);

    const second = metaOf((await send(a.headers, conv.id, 'two')).payload);
    expect(second.receipt.sentMessages).toBe(3); // one, Hi, two: nothing else

    const transcript = (
      await t.app.inject({ method: 'GET', url: `/v1/conversations/${conv.id}`, headers: a.headers })
    ).json();
    expect(transcript.messages.map((m: any) => [m.role, m.receipt === null])).toEqual([
      ['user', true],
      ['assistant', false],
      ['user', true],
      ['assistant', false],
    ]);
    expect(transcript.messages[1].receipt).toEqual(first.receipt);
    expect(transcript.messages[3].receipt).toEqual(second.receipt);
  });

  it('names the phone that asked (the device name, as it was then)', async () => {
    const a = await setup();
    const conv = await create(a.headers);
    const code = (
      await t.app.inject({
        method: 'POST',
        url: '/v1/web/codes',
        headers: a.headers,
        payload: { purpose: 'pair' },
      })
    ).json().code;
    const phone = {
      host: `${PHONE_IP}:3000`,
      origin: `http://${PHONE_IP}:3000`,
      'user-agent': ANDROID,
    };
    const signIn = await t.app.inject({
      method: 'POST',
      url: '/web/session',
      remoteAddress: PHONE_IP,
      headers: phone,
      payload: { code },
    });
    const cookie = signIn.cookies.find((c) => c.name === 'llmgw_session')!.value;

    const res = await send(
      { ...phone, cookie: `llmgw_session=${cookie}` },
      conv.id,
      'from my phone',
      {},
      PHONE_IP,
    );
    expect(res.statusCode).toBe(200);
    expect(metaOf(res.payload).receipt.from).toEqual({ kind: 'session', name: 'Android phone' });
  });

  it('a cloud model is refused by default, even if ALLOWED_MODELS lists it, and nothing is saved', async () => {
    const a = await setup({ ALLOWED_MODELS: 'fake-model,gemma4:cloud' });
    const conv = await create(a.headers);
    const res = await send(a.headers, conv.id, 'secret client data', { model: 'gemma4:cloud' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toMatchObject({
      code: 'cloud_model_blocked',
      hint: expect.stringContaining('CLOUD_MODELS=allow'),
    });
    const models = (
      await t.app.inject({ method: 'GET', url: '/v1/models', headers: a.headers })
    ).json();
    expect(models.data.map((m: any) => m.id)).toEqual(['fake-model']);
    const transcript = (
      await t.app.inject({ method: 'GET', url: `/v1/conversations/${conv.id}`, headers: a.headers })
    ).json();
    expect(transcript.messageCount).toBe(0);
  });

  it('with CLOUD_MODELS=allow, the receipt says the message went to ollama.com', async () => {
    const a = await setup({ ALLOWED_MODELS: 'fake-model,gemma4:cloud', CLOUD_MODELS: 'allow' });
    const conv = await create(a.headers);
    const res = await send(a.headers, conv.id, 'hello', { model: 'gemma4:cloud' });
    expect(res.statusCode).toBe(200);
    expect(metaOf(res.payload).receipt).toMatchObject({
      where: 'internet',
      host: 'ollama.com',
      model: 'gemma4:cloud',
    });
  });
});
