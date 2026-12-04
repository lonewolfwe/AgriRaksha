import { GoogleGenAI, Type } from '@google/genai';
import type { AgronomicContext, SupportedLanguage } from './agronomy.ts';
import type { DiseaseDetectionResult } from './diseaseEngine.ts';
import { logger } from './logger.ts';

export interface GeneratedRecommendation {
  headline: string;
  actionSteps: string[];
  timingWindow: string;
  whyItMatters: string;
  severity: 'low' | 'medium' | 'high';
  language: SupportedLanguage;
  provider: 'gemini' | 'openai';
}

const LANGUAGE_INSTRUCTIONS: Record<SupportedLanguage, string> = {
  en: 'English (simple, everyday spoken English suitable for rural farmers)',
  hi: 'Hindi (सरल, बोलचाल की हिन्दी देवनागरी लिपि में — किसान भाइयों के लिए आसान भाषा, कठिन तकनीकी शब्द नहीं)',
  mr: 'Marathi (सोप्या ग्रामीण मराठी भाषेत देवनागरी लिपीत — शेतकऱ्यांना सहज समजेल अशी भाषा)',
  es: 'Spanish (español sencillo, claro y práctico para agricultores, sin tecnicismos)',
};

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

function buildPrompt(
  context: AgronomicContext,
  language: SupportedLanguage,
  disease?: DiseaseDetectionResult | null
): string {
  const diseaseSection = disease
    ? `
Recent Leaf / Crop Photo Inspection:
- Detected Issue: ${disease.diseaseName} (confidence ${disease.confidence}%)
- Severity: ${disease.severity}
- Affected Area: ${disease.affectedArea}
- Visual Observation: ${disease.plainExplanation}
Important: Combine the sensor readings AND this photo finding together (for example, if fungus/rust/blight is present AND humidity or moisture is high, advise holding back irrigation and treating leaves safely; if dry stress AND disease, protect roots while treating spots).
`.trim()
    : '';

  return `
Analyze this field sensor snapshot${disease ? ' combined with the crop photo inspection' : ''} and give practical crop care advice.
TARGET OUTPUT LANGUAGE: ${LANGUAGE_INSTRUCTIONS[language]}

Farm & Crop Context:
- Crop: ${context.cropType}
- Growth Stage: ${context.cropStage}
- Soil Moisture Status: ${context.moistureStatus} (${context.summaryMetrics.soilMoisture}%)
- Temperature: ${context.summaryMetrics.temperature}°C (${context.temperatureStress})
- Air Humidity: ${context.summaryMetrics.humidity}% (${context.humidityRisk})
- Soil Nutrients (N-P-K): Nitrogen=${context.npkBalance.nitrogen} (${context.summaryMetrics.nitrogen} mg/kg), Phosphorus=${context.npkBalance.phosphorus} (${context.summaryMetrics.phosphorus} mg/kg), Potassium=${context.npkBalance.potassium} (${context.summaryMetrics.potassium} mg/kg)
- Risk Flags: ${context.riskFlags.length ? context.riskFlags.join(', ') : 'none'}
- Urgency: ${context.urgencyLevel}
${diseaseSection ? `\n${diseaseSection}` : ''}

Rules for your output:
1. Write EVERY single field (headline, actionSteps, timingWindow, whyItMatters) ONLY in the target output language (${language}).
2. Use simple, friendly, plain language that a farmer with low technical literacy can immediately follow. Avoid scientific jargon (never say "ppm", "mg/kg", "evapotranspiration", "pathogen", or "agronomic").
3. Be specific and actionable (e.g., "Water the field gently this evening", "Spread urea before watering", "Spray safe copper or neem spray and skip watering today").
4. Keep headline under 12 words. Provide 2 to 4 short actionSteps. Keep timingWindow short (e.g. "Within 24 hours", "Next 2-3 days", "Routine check").
5. Map severity: "high" if urgency is critical or disease severity is high, "medium" if watch or disease severity is medium, "low" if normal.
`.trim();
}

async function generateWithOpenAI(prompt: string, language: SupportedLanguage): Promise<GeneratedRecommendation> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured.');
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a trusted village agricultural advisor. Return valid JSON with keys: headline (string), actionSteps (array of 2-4 short strings), timingWindow (string), whyItMatters (string), severity ("low" | "medium" | "high").',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${errText}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = payload.choices?.[0]?.message?.content;
  if (!rawContent) {
    throw new Error('OpenAI returned an empty recommendation.');
  }

  const parsed = JSON.parse(rawContent) as Partial<GeneratedRecommendation>;
  return normalizeRecommendation(parsed, language, 'openai');
}

async function generateWithGemini(prompt: string, language: SupportedLanguage): Promise<GeneratedRecommendation> {
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a trusted local agricultural field advisor speaking directly to a farmer. Be clear, warm, practical, and completely jargon-free.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: {
            type: Type.STRING,
            description: 'Short plain-language action headline under 12 words in the target language.',
          },
          actionSteps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 to 4 clear, numbered-ready plain steps the farmer can take today.',
          },
          timingWindow: {
            type: Type.STRING,
            description: 'Simple time window such as Within 24 hours or Next 3 days in the target language.',
          },
          whyItMatters: {
            type: Type.STRING,
            description: '1-2 plain sentences explaining why this helps the crop right now.',
          },
          severity: {
            type: Type.STRING,
            description: 'Must be one of: low, medium, high.',
          },
        },
        required: ['headline', 'actionSteps', 'timingWindow', 'whyItMatters', 'severity'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty recommendation response.');
  }

  const parsed = JSON.parse(rawText) as Partial<GeneratedRecommendation>;
  return normalizeRecommendation(parsed, language, 'gemini');
}

function normalizeRecommendation(
  parsed: Partial<GeneratedRecommendation>,
  language: SupportedLanguage,
  provider: 'gemini' | 'openai'
): GeneratedRecommendation {
  const severity: 'low' | 'medium' | 'high' =
    parsed.severity === 'high' || parsed.severity === 'medium' || parsed.severity === 'low'
      ? parsed.severity
      : 'medium';

  const steps = Array.isArray(parsed.actionSteps)
    ? parsed.actionSteps
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 230))
        .slice(0, 6)
    : [];

  if (!parsed.headline || steps.length === 0 || !parsed.timingWindow || !parsed.whyItMatters) {
    throw new Error('Incomplete structured recommendation received from LLM.');
  }

  return {
    headline: parsed.headline.trim().slice(0, 190),
    actionSteps: steps,
    timingWindow: parsed.timingWindow.trim().slice(0, 110),
    whyItMatters: parsed.whyItMatters.trim().slice(0, 480),
    severity,
    language,
    provider,
  };
}

function hasValidOpenAIKey(): boolean {
  const key = process.env.OPENAI_API_KEY?.trim() ?? '';
  return /^sk-[A-Za-z0-9_-]{10,}/.test(key);
}

export async function generateCropRecommendation(
  context: AgronomicContext,
  language: SupportedLanguage,
  disease?: DiseaseDetectionResult | null
): Promise<GeneratedRecommendation> {
  const prompt = buildPrompt(context, language, disease);
  const start = Date.now();
  const maxAttempts = 3;
  const preferOpenAI =
    hasValidOpenAIKey() && (!ai || process.env.LLM_PROVIDER?.toLowerCase() === 'openai');

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (preferOpenAI) {
        try {
          const rec = await generateWithOpenAI(prompt, language);
          logger.info('Generated recommendation via OpenAI', {
            durationMs: Date.now() - start,
            language,
            severity: rec.severity,
          });
          return rec;
        } catch (openAiErr) {
          if (!ai) throw openAiErr;
          logger.warn('OpenAI call failed, falling back to Gemini', {
            reason: openAiErr instanceof Error ? openAiErr.message : String(openAiErr),
          });
        }
      }

      const rec = await generateWithGemini(prompt, language);
      logger.info('Generated recommendation via Gemini', {
        durationMs: Date.now() - start,
        language,
        severity: rec.severity,
      });
      return rec;
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient = msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxAttempts) {
        logger.error('LLM recommendation generation failed', error, {
          durationMs: Date.now() - start,
          language,
          attempt,
        });
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt - 1)));
    }
  }

  throw lastError;
}
