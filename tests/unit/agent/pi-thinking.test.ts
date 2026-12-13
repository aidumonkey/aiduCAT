import { describe, expect, it } from 'vitest';
import {
  clampPiThinking,
  describePiThinking,
  supportedPiThinking,
  isPiThinkingLevel,
} from '../../../src/agent/pi/thinking';
import { renderModelsJson, piThinkingFields } from '../../../src/agent/pi/models-file';
import { piThinkingClampNote } from '../../../src/agent/pi/adapter';
import { modelCard, modelSavedCard, parseModelCardSubmit } from '../../../src/card/model-card';
import { effectiveModelPrefs, normalizeChatModels, profileForChat } from '../../../src/config/chat-model';

// Wei 2026-12-13「思考 level 没了…要做好，做的漂亮」: pi thinking levels end to end.
const full = { reasoning: true, thinkingLevelMap: { xhigh: 'xhigh', max: 'max' } };
const noOff = { reasoning: true, thinkingLevelMap: { off: null, xhigh: 'xhigh', max: 'max' } };
const plain = { reasoning: true };
const none = { reasoning: false };

describe('pi thinking levels (mirror pi-ai clampThinkingLevel)', () => {
  it('lists supported levels per model', () => {
    expect(supportedPiThinking(full)).toEqual(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
    expect(supportedPiThinking(noOff)).toEqual(['minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
    expect(supportedPiThinking(plain)).toEqual(['off', 'minimal', 'low', 'medium', 'high']);
    expect(supportedPiThinking(none)).toEqual(['off']);
    expect(supportedPiThinking(undefined)).toEqual(['off']);
  });

  it('clamps upward first, then downward', () => {
    expect(clampPiThinking(noOff, 'off')).toBe('minimal');
    expect(clampPiThinking(plain, 'max')).toBe('high');
    expect(clampPiThinking(none, 'high')).toBe('off');
    expect(clampPiThinking(full, 'xhigh')).toBe('xhigh');
  });

  it('describes the pick and any clamp in one short phrase', () => {
    expect(describePiThinking('high', full)).toBe('High');
    expect(describePiThinking('off', noOff)).toBe('Off→Minimal');
    expect(describePiThinking('high', none)).toBe('High（模型不思考）');
    expect(describePiThinking('max', undefined)).toBe('Max');
  });

  it('only accepts pi level names', () => {
    expect(isPiThinkingLevel('minimal')).toBe(true);
    expect(isPiThinkingLevel('ultra')).toBe(false);
    expect(isPiThinkingLevel('')).toBe(false);
  });
});

describe('pi models.json thinking fields (from 10router capabilities)', () => {
  it('marks reasoning combos, opts in xhigh/max, hides off when it cannot be disabled', () => {
    const models = JSON.parse(renderModelsJson({
      baseUrl: 'http://x/v1',
      models: [
        { id: 'GPT-6.1-Sol', reasoning: true, thinkingFormat: 'openai', thinkingCanDisable: true },
        { id: 'GLM-5.3-Flash', reasoning: true, thinkingFormat: 'openai', thinkingCanDisable: false },
        { id: 'DeepSeek-V4.1-Flash', reasoning: true, thinkingFormat: 'deepseek', thinkingCanDisable: true },
        { id: 'f00', reasoning: false },
        { id: 'odd', reasoning: true, thinkingFormat: 'made-up' },
      ],
    })).providers['10router'].models;
    expect(models[0]).toMatchObject({
      reasoning: true,
      thinkingLevelMap: { xhigh: 'xhigh', max: 'max' },
      compat: { supportsReasoningEffort: true, thinkingFormat: 'openai' },
    });
    expect(models[0].thinkingLevelMap).not.toHaveProperty('off');
    expect(models[1].thinkingLevelMap.off).toBeNull();
    expect(models[2].compat.thinkingFormat).toBe('deepseek');
    expect(models[3]).not.toHaveProperty('reasoning');
    expect(models[3]).not.toHaveProperty('compat');
    expect(models[4].compat).not.toHaveProperty('thinkingFormat');
  });

  it('writes nothing for a model the gateway did not mark', () => {
    expect(piThinkingFields({ id: 'x' })).toEqual({});
  });
});

describe('pi thinking clamp note (adapter)', () => {
  it('is silent when pi ran the picked level', () => {
    expect(piThinkingClampNote('high', 'high', 'GPT-6.1-Sol')).toBeUndefined();
    expect(piThinkingClampNote('high', undefined, 'GPT-6.1-Sol')).toBeUndefined();
  });
  it('says what really ran', () => {
    expect(piThinkingClampNote('off', 'minimal', 'GLM-5.3-Flash')).toContain('没有 Off 档，本轮按 Minimal 思考');
    expect(piThinkingClampNote('high', 'off', 'f00')).toContain('不支持思考');
  });
});

describe('pi /model card: Thinking column', () => {
  const combos = [
    { id: '1', name: 'GPT-6.1-Sol' },
    { id: '2', name: 'f00' },
  ];
  const caps = { 'GPT-6.1-Sol': full, f00: none };

  it('shows a Thinking select with pi’s seven levels, preselected, and no Effort', () => {
    const json = JSON.stringify(modelCard({
      combos, agentKind: 'pi', currentModel: 'GPT-6.1-Sol', currentThinking: 'xhigh', currentEffort: 'max', thinkingCaps: caps,
    }));
    expect(json).toContain('**Thinking**');
    expect(json).toContain('"name":"thinking"');
    expect(json).toContain('"initial_option":"xhigh"');
    for (const l of ['Off', 'Minimal', 'Low', 'Medium', 'High', 'Xhigh', 'Max']) expect(json).toContain(`"content":"${l}"`);
    expect(json).toContain('thinking: Xhigh');
    expect(json).not.toMatch(/Effort|effort|推理强度/);
  });

  it('labels a non-reasoning combo and says the default when nothing is picked', () => {
    const json = JSON.stringify(modelCard({ combos, agentKind: 'pi', currentModel: 'f00', thinkingCaps: caps }));
    expect(json).toContain('f00 · 不思考');
    expect(json).not.toContain('GPT-6.1-Sol · 不思考');
    expect(json).toContain('thinking: 默认 Medium（模型不思考）');
    expect(json).toContain('默认 Medium');
  });

  it('saved card reports thinking (with a clamp) instead of effort', () => {
    const saved = JSON.stringify(modelSavedCard('GLM-5.3-Flash', 'max', 'default', '10router', 'pi', 'default', {
      thinking: 'off', caps: noOff,
    }));
    expect(saved).toContain('thinking `Off→Minimal`');
    expect(saved).not.toMatch(/effort/i);
  });

  it('parses the thinking field and rejects junk', () => {
    expect(parseModelCardSubmit({ thinking: 'high' }, combos).thinking).toBe('high');
    expect(parseModelCardSubmit({ thinking: 'ultra' }, combos).thinking).toBeNull();
    expect(parseModelCardSubmit({}, combos).thinking).toBeNull();
  });
});

describe('pi thinking per chat (stored apart from effort)', () => {
  it('a group’s own thinking wins; the default carries its own', () => {
    const profile = {
      preferences: {
        model: 'GLM-5.3-Flash',
        effort: 'max',
        thinking: 'low',
        chatModels: normalizeChatModels({ 'oc-1': { model: 'GPT-6.1-Sol', thinking: 'high' }, 'oc-2': { model: 'f0' } }),
      },
    };
    expect(effectiveModelPrefs(profile, undefined).thinking).toBe('low');
    expect(effectiveModelPrefs(profile, 'oc-1').thinking).toBe('high');
    expect(effectiveModelPrefs(profile, 'oc-2').thinking).toBeUndefined();
    expect(profileForChat(profile, 'oc-1').preferences.thinking).toBe('high');
    expect(profileForChat(profile, 'oc-2').preferences).not.toHaveProperty('thinking');
  });
});
