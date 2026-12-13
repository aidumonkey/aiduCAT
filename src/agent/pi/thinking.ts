/**
 * pi thinking levels (Wei 2026-12-13「思考 level 没了…要做好，做的漂亮」).
 *
 * pi ≥1.10 owns reasoning as a per-session "thinking level"
 * (`set_thinking_level`, `--thinking`). aiduCAT stores the owner's pick in
 * `preferences.thinking` — a field of its own, never the Claude/Codex
 * `effort`, so a legacy `effort: max` left over from the Claude era cannot
 * silently crank pi to max.
 *
 * A model only accepts some levels (no reasoning → only `off`; a gateway
 * model that cannot disable thinking hides `off`; `xhigh`/`max` are opt-in
 * per model). pi clamps an unsupported pick itself; {@link clampPiThinking}
 * mirrors that rule exactly (pi-ai `clampThinkingLevel`: the nearest
 * supported level upward first, then downward) so the card and /status can
 * say what will really run without asking the child.
 */

export const PI_THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type PiThinkingLevel = (typeof PI_THINKING_LEVELS)[number];

/** pi's own default when neither the owner nor settings.json picked one. */
export const PI_DEFAULT_THINKING: PiThinkingLevel = 'medium';

export function isPiThinkingLevel(v: unknown): v is PiThinkingLevel {
  return typeof v === 'string' && (PI_THINKING_LEVELS as readonly string[]).includes(v);
}

/** Capitalized for cards (High / Xhigh), lowercase on the wire. */
export function piThinkingLabel(level: string): string {
  return level.charAt(0).toUpperCase() + level.slice(1);
}

/** The thinking-related bits of one models.json entry. */
export interface PiThinkingCaps {
  reasoning?: boolean;
  /** pi `thinkingLevelMap`: null hides a level; xhigh/max need a string. */
  thinkingLevelMap?: Partial<Record<PiThinkingLevel, string | null>>;
}

/** Levels pi offers for a model — same rule as pi-ai getSupportedThinkingLevels. */
export function supportedPiThinking(caps: PiThinkingCaps | undefined): PiThinkingLevel[] {
  if (!caps?.reasoning) return ['off'];
  return PI_THINKING_LEVELS.filter((level) => {
    const mapped = caps.thinkingLevelMap?.[level];
    if (mapped === null) return false;
    if (level === 'xhigh' || level === 'max') return mapped !== undefined;
    return true;
  });
}

/** The level pi will actually run for `level` on this model. */
export function clampPiThinking(caps: PiThinkingCaps | undefined, level: PiThinkingLevel): PiThinkingLevel {
  const available = supportedPiThinking(caps);
  if (available.includes(level)) return level;
  const at = PI_THINKING_LEVELS.indexOf(level);
  for (let i = at; i < PI_THINKING_LEVELS.length; i++) {
    if (available.includes(PI_THINKING_LEVELS[i]!)) return PI_THINKING_LEVELS[i]!;
  }
  for (let i = at - 1; i >= 0; i--) {
    if (available.includes(PI_THINKING_LEVELS[i]!)) return PI_THINKING_LEVELS[i]!;
  }
  return available[0] ?? 'off';
}

/**
 * One short line for the card / status: the pick, and what really runs when
 * the model moves it (`High` / `Off→Minimal` / `High（模型不思考）`).
 */
export function describePiThinking(
  level: PiThinkingLevel,
  caps: PiThinkingCaps | undefined,
): string {
  if (!caps) return piThinkingLabel(level);
  if (!caps.reasoning) return `${piThinkingLabel(level)}（模型不思考）`;
  const eff = clampPiThinking(caps, level);
  return eff === level ? piThinkingLabel(level) : `${piThinkingLabel(level)}→${piThinkingLabel(eff)}`;
}
