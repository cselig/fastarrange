import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';

export interface ModelOption {
  id: string;
  label: string;
  provider: 'google' | 'anthropic' | 'openai';
  description: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'google/gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    provider: 'google',
    description: 'Fast, high-quality arrangements (AI Studio & Gateway)',
  },
  {
    id: 'google/gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    provider: 'google',
    description: 'Ultra-fast lightweight arrangements (AI Studio & Gateway)',
  },
  {
    id: 'google/gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview',
    provider: 'google',
    description: 'Deep harmonic planning & counterpoint (Paid AI Studio / Gateway)',
  },
  {
    id: 'anthropic/claude-sonnet-4.6',
    label: 'Claude Sonnet 4.6',
    provider: 'anthropic',
    description: 'Balanced musical structure & voicing (Gateway or Anthropic key)',
  },
  {
    id: 'openai/gpt-5.4',
    label: 'GPT-5.4',
    provider: 'openai',
    description: 'High-precision orchestration (Gateway or OpenAI key)',
  },
];

export interface ProviderStatus {
  gatewayConfigured: boolean;
  googleConfigured: boolean;
  anthropicConfigured: boolean;
  openaiConfigured: boolean;
  defaultModel: string;
  availableModels: ModelOption[];
}

function getGoogleApiKey(): string | undefined {
  return process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || undefined;
}

function hasGatewayAuth(): boolean {
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);
}

export function getProviderStatus(): ProviderStatus {
  const gatewayConfigured = hasGatewayAuth();
  const googleConfigured = Boolean(getGoogleApiKey());
  const anthropicConfigured = Boolean(process.env.ANTHROPIC_API_KEY);
  const openaiConfigured = Boolean(process.env.OPENAI_API_KEY);

  const availableModels = MODEL_OPTIONS.filter((m) => {
    if (gatewayConfigured) return true;
    if (m.provider === 'google' && googleConfigured) return true;
    if (m.provider === 'anthropic' && anthropicConfigured) return true;
    if (m.provider === 'openai' && openaiConfigured) return true;
    return false;
  });

  let defaultModel = process.env.AI_MODEL || '';
  if (!defaultModel) {
    if (googleConfigured) {
      defaultModel = 'google/gemini-3.5-flash';
    } else if (gatewayConfigured) {
      defaultModel = 'google/gemini-3.5-flash';
    } else if (anthropicConfigured) {
      defaultModel = 'anthropic/claude-sonnet-4.6';
    } else if (openaiConfigured) {
      defaultModel = 'openai/gpt-5.4';
    } else {
      defaultModel = 'google/gemini-3.5-flash';
    }
  }

  return {
    gatewayConfigured,
    googleConfigured,
    anthropicConfigured,
    openaiConfigured,
    defaultModel,
    availableModels: availableModels.length > 0 ? availableModels : MODEL_OPTIONS,
  };
}

/**
 * Resolves a provider/model ID (e.g. "google/gemini-2.5-flash") into either:
 * - A direct provider LanguageModel when a direct API key (like Google AI Studio) is set locally, OR
 * - A plain "provider/model" string routed through Vercel AI Gateway when AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN is present.
 */
export function resolveLanguageModel(requestedModel?: string): {
  model: LanguageModel | string;
  modelId: string;
  mode: 'gateway' | 'direct-google' | 'direct-anthropic' | 'direct-openai';
} {
  const status = getProviderStatus();
  const modelId = (requestedModel?.trim() || status.defaultModel).trim();
  const [providerPrefix, ...rest] = modelId.includes('/') ? modelId.split('/') : ['google', modelId];
  const bareModelName = rest.join('/');

  // Prefer AI Gateway when Gateway credentials are active
  if (hasGatewayAuth()) {
    return { model: modelId, modelId, mode: 'gateway' };
  }

  if (providerPrefix === 'google') {
    const apiKey = getGoogleApiKey();
    if (!apiKey) {
      throw new Error(
        'No Gemini API key found. Add GOOGLE_GENERATIVE_AI_API_KEY (or GEMINI_API_KEY) to apps/web/.env.local, or configure AI_GATEWAY_API_KEY.'
      );
    }
    const google = createGoogleGenerativeAI({ apiKey });
    return { model: google(bareModelName), modelId, mode: 'direct-google' };
  }

  if (providerPrefix === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY is not set (or configure AI_GATEWAY_API_KEY).');
    }
    const anthropic = createAnthropic({ apiKey });
    return { model: anthropic(bareModelName), modelId, mode: 'direct-anthropic' };
  }

  if (providerPrefix === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not set (or configure AI_GATEWAY_API_KEY).');
    }
    const openai = createOpenAI({ apiKey });
    return { model: openai(bareModelName), modelId, mode: 'direct-openai' };
  }

  throw new Error(`Unsupported provider prefix "${providerPrefix}" in model "${modelId}".`);
}
