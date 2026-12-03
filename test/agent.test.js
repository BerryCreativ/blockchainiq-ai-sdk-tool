import test from 'node:test';
import assert from 'node:assert/strict';
import { generateText, stepCountIs } from 'ai';
import { MockLanguageModelV2 } from 'ai/test';
import { blockchainIqTools } from '../src/index.js';

// Offline: a mock model asks for the brief tool; a stub client stands in for the guarded client.
// Checks that the tools work through generateText exactly as the README shows. No network, no money.
test('generateText can call the brief tool and receive its result', async () => {
  let paidCalls = 0;
  const client = {
    free: async () => ({}),
    paid: async (path) => { paidCalls += 1; return { data: { path, coins: [] }, settlement: { transaction: '0xabc', network: 'eip155:8453' } }; },
  };
  const tools = blockchainIqTools({ client });
  let step = 0;
  const model = new MockLanguageModelV2({
    doGenerate: async () => {
      step += 1;
      const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
      if (step === 1) {
        return { content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'blockchainIqBrief', input: '{}' }], finishReason: 'tool-calls', usage, warnings: [] };
      }
      return { content: [{ type: 'text', text: 'done' }], finishReason: 'stop', usage, warnings: [] };
    },
  });
  const r = await generateText({ model, tools, prompt: 'brief please', stopWhen: stepCountIs(3) });
  assert.equal(r.text, 'done');
  assert.equal(paidCalls, 1);
  const out = r.steps[0].toolResults[0].output;
  assert.equal(out.ok, true);
  assert.equal(out.settlement.transaction, '0xabc');
  assert.equal(out.data.path, '/api/x402/v1/brief');
});

test('without a signer the paid tools return ok:false and nothing is paid', async () => {
  const tools = blockchainIqTools({ fetch: async () => new Response('{}', { status: 402, headers: { 'payment-required': 'x' } }) });
  const r = await tools.blockchainIqBrief.execute({}, { toolCallId: 't', messages: [] });
  assert.equal(r.ok, false);
  assert.match(r.error, /no signer/);
});
