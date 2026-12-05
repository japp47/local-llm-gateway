import type { FastifyPluginAsync } from 'fastify';
import {
  CreateConversationBody as CreateBody,
  ForkBody,
  IdParams as Params,
  ListConversationsQuery as ListQuery,
  RenameConversationBody as RenameBody,
  SendMessageBody as SendBody,
  TranscriptQuery,
} from '../api/schemas.js';
import type { Deps } from '../app.js';
import { decodeListCursor, encodeListCursor } from '../lib/cursor.js';
import { AppError } from '../lib/errors.js';
import { sseFrame, writeChunk } from '../lib/sse.js';
import { receiptFromGeneration, type ReceiptJson } from '../services/receipt.js';
import type { Conversation, Message } from '../storage/index.js';

const toConversation = (c: Conversation) => ({
  id: c.id,
  title: c.title,
  defaultModel: c.defaultModel,
  systemPrompt: c.systemPrompt,
  parentConversationId: c.parentConversationId,
  forkedFromMessageId: c.forkedFromMessageId,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

const toMessage = (m: Message, receipt: ReceiptJson | null = null) => ({
  id: m.id,
  seq: m.seq,
  role: m.role,
  content: m.content,
  status: m.status,
  model: m.model,
  createdAt: m.createdAt,
  receipt,
});

export const conversationRoutes: FastifyPluginAsync<{ deps: Deps }> = async (app, { deps }) => {
  const { config, repos } = deps;
  const userId = (req: { auth: { userId: string } | null }) => req.auth!.userId;

  app.post('/conversations', async (req, reply) => {
    const body = CreateBody.parse(req.body ?? {});
    const model = body.model ?? (await deps.models.getDefault()).id;
    await deps.models.check(model);
    const conv = await repos.conversations.create({
      userId: userId(req),
      defaultModel: model,
      title: body.title,
      systemPrompt: body.systemPrompt,
    });
    return reply.code(201).send(toConversation(conv));
  });

  app.post('/conversations/:id/forks', async (req, reply) => {
    const { id } = Params.parse(req.params);
    const body = ForkBody.parse(req.body);
    if (body.defaultModel !== undefined) await deps.models.check(body.defaultModel);

    const result = await repos.conversations.fork({
      userId: userId(req),
      sourceConversationId: id,
      fromMessageId: body.fromMessageId,
      title: body.title,
      defaultModel: body.defaultModel,
    });
    if (result.kind === 'conversation_not_found') {
      throw new AppError(404, 'conversation_not_found', 'conversation not found');
    }
    if (result.kind === 'message_not_found') {
      throw new AppError(404, 'message_not_found', 'fork message not found in conversation');
    }

    return reply.code(201).send({
      ...toConversation(result.conversation),
      messageCount: result.messageCount,
    });
  });

  app.get('/conversations', async (req) => {
    const q = ListQuery.parse(req.query);
    const after = q.cursor ? decodeListCursor(q.cursor) : undefined;
    const rows = await repos.conversations.list(userId(req), q.limit + 1, after); // +1: is there more?
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
      data: page.map(toConversation),
      nextCursor: rows.length > q.limit && last ? encodeListCursor(last) : null,
    };
  });

  app.get('/conversations/:id', async (req) => {
    const { id } = Params.parse(req.params);
    const q = TranscriptQuery.parse(req.query);
    const conv = await repos.conversations.get(userId(req), id);
    if (!conv) throw new AppError(404, 'conversation_not_found', 'conversation not found');
    const [page, messageCount] = await Promise.all([
      repos.messages.listPage(conv.id, q.after, q.limit),
      repos.messages.countAll(conv.id),
    ]);
    const last = page.rows[page.rows.length - 1];
    const answers = page.rows.filter((m) => m.role === 'assistant').map((m) => m.id);
    const savedOn = config.mode === 'single' ? 'this_computer' : 'server';
    const receipts = new Map(
      (await repos.generations.forMessages(userId(req), answers)).map((g) => [
        g.messageId,
        receiptFromGeneration(g, savedOn),
      ]),
    );
    return {
      ...toConversation(conv),
      messages: page.rows.map((m) => toMessage(m, receipts.get(m.id) ?? null)),
      messageCount, // total in the conversation, not just this page
      nextAfter: page.hasMore && last ? last.seq : null, // pass as ?after= to get the next page
    };
  });

  app.patch('/conversations/:id', async (req) => {
    const { id } = Params.parse(req.params);
    const { title } = RenameBody.parse(req.body);
    const conv = await repos.conversations.rename(userId(req), id, title);
    if (!conv) throw new AppError(404, 'conversation_not_found', 'conversation not found');
    return toConversation(conv);
  });

  app.delete('/conversations/:id', async (req, reply) => {
    const { id } = Params.parse(req.params);
    if (!(await repos.conversations.remove(userId(req), id))) {
      throw new AppError(404, 'conversation_not_found', 'conversation not found');
    }
    return reply.code(204).send();
  });

  app.post('/conversations/:id/messages', async (req, reply) => {
    const { id } = Params.parse(req.params);
    const body = SendBody.parse(req.body);

    const ac = new AbortController();
    const timeout = setTimeout(() => ac.abort(), config.REQUEST_TIMEOUT_MS);
    const res = reply.raw;
    res.on('close', () => {
      if (!res.writableEnded) ac.abort();
    });

    let began = false;
    try {
      await deps.conversations.sendMessage(
        {
          userId: userId(req),
          conversationId: id,
          content: body.content,
          model: body.model,
          temperature: body.temperature,
          requestId: req.id,
          client: {
            kind: req.auth!.via === 'session' ? 'session' : 'key',
            name: req.auth!.clientName ?? null,
          },
          signal: ac.signal,
          log: req.log,
        },
        {
          begin: async (info) => {
            began = true;
            reply.hijack(); // from here on we own the socket; Fastify error handling no longer applies
            res.writeHead(200, {
              'content-type': 'text/event-stream',
              'cache-control': 'no-cache',
              connection: 'keep-alive',
              'x-accel-buffering': 'no',
              'x-request-id': req.id,
            });
            await writeChunk(res, sseFrame('start', info));
          },
          event: (e) => writeChunk(res, sseFrame(e.type, e)),
        },
      );
      res.end();
      return reply;
    } catch (err) {
      if (!began) throw err; // still a normal HTTP response: Fastify's error handler renders JSON
      req.log.error({ err }, 'conversation stream failed');
      await writeChunk(
        res,
        sseFrame('error', { type: 'error', code: 'internal_error', message: 'internal error' }),
      );
      res.end();
      return reply;
    } finally {
      clearTimeout(timeout);
    }
  });
};
