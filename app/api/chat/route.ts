import Anthropic from '@anthropic-ai/sdk';
import { demoReply } from '@/lib/demo';
import { BadRequest, modeNote, parseChat, recent, systemPrompt } from '@/lib/prompt';
import type { ChatRequest } from '@/lib/types';

const MODEL = process.env.LOVMIBACK_MODEL || 'claude-opus-5-6';
const DEMO = process.env.LOVMIBACK_DEMO === '1';
const PER_MINUTE = 20;

let client: Anthropic | undefined;
const hits = new Map<string, { count: number; resetAt: number }>();

/** A basic brake on one visitor using up the AI budget. It resets when the server restarts. */
function tooMany(req: Request): boolean {
  const who = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  if (hits.size > 5000) for (const [key, hit] of hits) if (hit.resetAt < now) hits.delete(key);
  const hit = hits.get(who);
  if (!hit || hit.resetAt < now) {
    hits.set(who, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  return ++hit.count > PER_MINUTE;
}

async function* reply(chat: ChatRequest, signal: AbortSignal): AsyncGenerator<string> {
  if (DEMO) {
    yield demoReply(chat.mode, chat.history.length);
    return;
  }
  const messages: Anthropic.Beta.BetaMessageParam[] = recent(chat.history).map((m) => ({
    role: m.from === 'me' ? 'user' : 'assistant',
    content: m.text,
  }));
  // The API needs the user to speak first, and to have the last word before a reply.
  if (messages[0]?.role !== 'user') messages.unshift({ role: 'user', content: '(chat opened)' });
  if (messages.at(-1)!.role !== 'user') messages.push({ role: 'user', content: '(no new message)' });
  const last = messages.at(-1)!;
  last.content = [{ type: 'text', text: last.content as string, cache_control: { type: 'ephemeral' } }];
  messages.push({ role: 'system', content: modeNote(chat.mode, chat.localTime) });

  client ??= new Anthropic();
  const stream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: systemPrompt(chat.character), cache_control: { type: 'ephemeral' } }],
      messages,
      // If a safety check wrongly stops a reply, another model gets to answer.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    },
    { signal },
  );
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text;
  }
}

function problem(error: unknown): Response {
  const say = (status: number, message: string) => Response.json({ error: message }, { status });
  if (error instanceof BadRequest) return say(400, error.message);
  console.error(error);
  if (error instanceof Anthropic.AuthenticationError) return say(503, 'The AI key is missing or wrong. Check the server settings.');
  if (error instanceof Anthropic.RateLimitError) return say(429, 'Too many messages right now. Try again in a minute.');
  if (error instanceof Anthropic.APIError && error.status) return say(502, 'The AI service had a problem. Try again.');
  if (error instanceof Anthropic.AnthropicError) return say(503, 'The AI is not connected. Check the server settings.');
  return say(500, 'Something went wrong. Try again.');
}

export async function POST(req: Request): Promise<Response> {
  // Browsers can't send this type from another site without permission.
  if (!req.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'Send JSON.' }, { status: 415 });
  if (tooMany(req)) return Response.json({ error: 'Slow down a little. Try again in a minute.' }, { status: 429 });
  try {
    const chat = parseChat(await req.json().catch(() => null));
    const words = reply(chat, req.signal);
    // Waiting for the first words means a failure can still be reported properly.
    const first = await words.next();
    if (first.done) return Response.json({ error: 'No reply came back. Try saying it another way.' }, { status: 502 });
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => controller.enqueue(encoder.encode(first.value)),
      async pull(controller) {
        const next = await words.next();
        if (next.done) controller.close();
        else controller.enqueue(encoder.encode(next.value));
      },
      cancel: () => void words.return(undefined),
    });
    return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch (error) {
    return problem(error);
  }
}
