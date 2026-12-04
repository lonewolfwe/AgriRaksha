import { GoogleGenAI, Type } from '@google/genai';
import type { AgronomicContext, SupportedLanguage } from './agronomy.ts';
import { logger } from './logger.ts';

export interface DiseaseDetectionInput {
  imageDataUrl: string;
  cropType: string;
  cropStage: string;
  language: SupportedLanguage;
  agronomicContext?: AgronomicContext | null;
}

export interface DiseaseDetectionResult {
  diseaseName: string;
  confidence: number;
  severity: 'low' | 'medium' | 'high';
  affectedArea: string;
  plainExplanation: string;
  language: SupportedLanguage;
  provider: 'gemini' | 'openai';
}

const LANGUAGE_INSTRUCTIONS: Record<SupportedLanguage, string> = {
  en: 'English (plain, everyday language for rural farmers)',
  hi: 'Hindi (सरल, बोलचाल की हिन्दी देवनागरी लिपि में — आसान किसान भाषा)',
  mr: 'Marathi (सोप्या ग्रामीण मराठी भाषेत देवनागरी लिपीत)',
  es: 'Spanish (español sencillo y claro para agricultores)',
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

export function parseBase64Image(dataUrl: string): { mimeType: string; base64Data: string } | null {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[2];
  if (base64Data.length > 1_800_000) return null;
  return { mimeType, base64Data };
}

function normalizeDiseaseOutput(
  parsed: Partial<DiseaseDetectionResult>,
  language: SupportedLanguage,
  provider: 'gemini' | 'openai'
): DiseaseDetectionResult {
  const severity: 'low' | 'medium' | 'high' =
    parsed.severity === 'high' || parsed.severity === 'medium' || parsed.severity === 'low'
      ? parsed.severity
      : 'medium';

  const rawConf = typeof parsed.confidence === 'number' ? parsed.confidence : 75;
  const confidence = Math.max(0, Math.min(100, Math.round(rawConf)));

  if (!parsed.diseaseName || !parsed.affectedArea || !parsed.plainExplanation) {
    throw new Error('Incomplete disease detection output from vision model.');
  }

  return {
    diseaseName: parsed.diseaseName.trim().slice(0, 115),
    confidence,
    severity,
    affectedArea: parsed.affectedArea.trim().slice(0, 115),
    plainExplanation: parsed.plainExplanation.trim().slice(0, 580),
    language,
    provider,
  };
}

function buildVisionPrompt(input: DiseaseDetectionInput): string {
  const sensorLine = input.agronomicContext
    ? `Recent field sensor state: Moisture=${input.agronomicContext.moistureStatus} (${input.agronomicContext.summaryMetrics.soilMoisture}%), Temp=${input.agronomicContext.summaryMetrics.temperature}°C, Humidity=${input.agronomicContext.summaryMetrics.humidity}%, Risks=${input.agronomicContext.riskFlags.join(', ') || 'none'}.`
    : 'No recent sensor reading attached.';

  return `
Inspect this crop leaf or plant photo and identify any visible crop disease, pest damage, nutrient spot, or confirm if the leaf looks healthy.
TARGET OUTPUT LANGUAGE: ${LANGUAGE_INSTRUCTIONS[input.language]}
Crop: ${input.cropType}
Growth stage: ${input.cropStage}
${sensorLine}

Instructions:
1. Write EVERY text field (diseaseName, affectedArea, plainExplanation) in the target language (${input.language}).
2. Use simple, everyday farmer language with zero scientific jargon.
3. Estimate confidence from 0 to 100.
4. Describe affectedArea clearly (for example, "Lower leaf edges (~25%)" in target language).
5. Set severity to "low", "medium", or "high" ("low" if healthy or minor).
`.trim();
}

function hasValidOpenAIKey(): boolean {
  const key = process.env.OPENAI_API_KEY?.trim() ?? '';
  return /^sk-[A-Za-z0-9_-]{10,}/.test(key);
}

export async function detectCropDiseaseFromImage(
  input: DiseaseDetectionInput
): Promise<DiseaseDetectionResult> {
  const parsedImg = parseBase64Image(input.imageDataUrl);
  if (!parsedImg) {
    throw new Error('Invalid or oversized crop image. Please upload a JPEG, PNG, or WebP photo under 1.5 MB.');
  }

  const prompt = buildVisionPrompt(input);
  const start = Date.now();
  const maxAttempts = 3;
  const preferOpenAI =
    hasValidOpenAIKey() && (!ai || process.env.LLM_PROVIDER?.toLowerCase() === 'openai');
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (preferOpenAI) {
        try {
          const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: 'gpt-4o-mini',
              response_format: { type: 'json_object' },
              messages: [
                {
                  role: 'system',
                  content:
                    'You are a field plant doctor helping farmers. Return JSON with keys: diseaseName (string), confidence (number 0-100), severity ("low"|"medium"|"high"), affectedArea (string), plainExplanation (string).',
                },
                {
                  role: 'user',
                  content: [
                    { type: 'text', text: prompt },
                    { type: 'image_url', image_url: { url: input.imageDataUrl } },
                  ],
                },
              ],
            }),
          });

          if (!res.ok) {
            throw new Error(`OpenAI Vision error (${res.status}): ${await res.text()}`);
          }
          const json = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const content = json.choices?.[0]?.message?.content;
          if (!content) throw new Error('OpenAI Vision returned empty content.');
          const out = normalizeDiseaseOutput(JSON.parse(content), input.language, 'openai');
          logger.info('Completed crop disease vision detection via OpenAI', {
            durationMs: Date.now() - start,
            diseaseName: out.diseaseName,
            severity: out.severity,
          });
          return out;
        } catch (openAiErr) {
          if (!ai) throw openAiErr;
          logger.warn('OpenAI Vision call failed, falling back to Gemini', {
            reason: openAiErr instanceof Error ? openAiErr.message : String(openAiErr),
          });
        }
      }

      if (!ai) {
        throw new Error('GEMINI_API_KEY is not configured on the server.');
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: parsedImg.mimeType,
                data: parsedImg.base64Data,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          systemInstruction:
            'You are a friendly village plant health expert inspecting a crop photo. Speak plainly and never use complex scientific jargon.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              diseaseName: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              severity: { type: Type.STRING },
              affectedArea: { type: Type.STRING },
              plainExplanation: { type: Type.STRING },
            },
            required: ['diseaseName', 'confidence', 'severity', 'affectedArea', 'plainExplanation'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Vision model returned an empty disease response.');
      }

      const out = normalizeDiseaseOutput(JSON.parse(rawText), input.language, 'gemini');
      logger.info('Completed crop disease vision detection via Gemini', {
        durationMs: Date.now() - start,
        diseaseName: out.diseaseName,
        severity: out.severity,
      });
      return out;
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient = msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxAttempts) {
        logger.error('Crop disease vision detection failed', error, {
          durationMs: Date.now() - start,
          attempt,
        });
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt - 1)));
    }
  }

  throw lastError;
}
