import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  transformToAgronomicContext,
  validateSensorPayload,
  type CropStage,
  type RawSensorPayload,
  type SupportedLanguage,
} from './src/server/agronomy.ts';
import { detectCropDiseaseFromImage } from './src/server/diseaseEngine.ts';
import { generateCropRecommendation } from './src/server/recommendationEngine.ts';
import { logger } from './src/server/logger.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface WebhookInboxItem {
  eventId: string;
  receivedAt: string;
  payload: RawSensorPayload;
  agronomicContext: ReturnType<typeof transformToAgronomicContext>;
  recommendation: Awaited<ReturnType<typeof generateCropRecommendation>>;
}

const webhookInbox: WebhookInboxItem[] = [];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Request correlation & basic monitoring
  app.use((req, res, next) => {
    const requestId = crypto.randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        logger.info('API request completed', {
          requestId,
          route: `${req.method} ${req.path}`,
          status: res.statusCode,
          durationMs: Date.now() - start,
        });
      }
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      environment: isProduction ? 'production' : 'development',
      aiEngineConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY),
    });
  });

  // IoT Ingestion Pipeline: raw sensor payload -> agronomic transformation -> LLM recommendation
  app.post('/api/iot/ingest', async (req, res) => {
    const isExternalWebhook = req.header('x-iot-source') === 'webhook';

    const validation = validateSensorPayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const raw = validation.data;
    const agronomicContext = transformToAgronomicContext(raw);

    try {
      const recommendation = await generateCropRecommendation(agronomicContext, raw.language || 'en');
      const eventId = `evt_${crypto.randomBytes(6).toString('hex')}`;
      const result: WebhookInboxItem = {
        eventId,
        receivedAt: new Date().toISOString(),
        payload: raw,
        agronomicContext,
        recommendation,
      };

      if (isExternalWebhook) {
        webhookInbox.unshift(result);
        if (webhookInbox.length > 50) {
          webhookInbox.pop();
        }
      }

      return res.status(200).json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to generate recommendation from AI engine.';
      return res.status(502).json({
        error: message,
        agronomicContext,
      });
    }
  });

  // Re-generate / translate recommendation into a different farmer language
  app.post('/api/recommendations/generate', async (req, res) => {
    const validation = validateSensorPayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const raw = validation.data;
    const agronomicContext = transformToAgronomicContext(raw);

    try {
      const recommendation = await generateCropRecommendation(agronomicContext, raw.language || 'en');
      return res.status(200).json({
        agronomicContext,
        recommendation,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to generate recommendation from AI engine.';
      return res.status(502).json({ error: message });
    }
  });

  // Crop Disease Photo Detection merged with Agronomic Context -> Multilingual Recommendation
  app.post('/api/disease/analyze', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const farmId = typeof body?.farmId === 'string' ? body.farmId.trim() : '';
    const cropType = typeof body?.cropType === 'string' ? body.cropType.trim() : '';
    const cropStage = (
      typeof body?.cropStage === 'string' ? body.cropStage.trim() : 'vegetative'
    ) as CropStage;
    const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const language: SupportedLanguage =
      body?.language === 'hi' || body?.language === 'mr' || body?.language === 'es'
        ? body.language
        : 'en';

    if (!farmId || !/^[a-zA-Z0-9_-]{1,128}$/.test(farmId)) {
      return res.status(400).json({ error: 'Invalid or missing farmId.' });
    }
    if (!cropType || cropType.length > 60) {
      return res.status(400).json({ error: 'Invalid or missing cropType.' });
    }
    if (!imageDataUrl) {
      return res.status(400).json({ error: 'Missing crop photo.' });
    }

    const snap = body?.latestSensorSnapshot as Record<string, unknown> | undefined;
    const mergedWithSensor = Boolean(snap && typeof snap.soilMoisture === 'number');

    const agronomicContext = transformToAgronomicContext({
      sensorId: 'merged_sensor',
      farmId,
      cropType,
      cropStage,
      soilMoisture: typeof snap?.soilMoisture === 'number' ? snap.soilMoisture : 48,
      temperature: typeof snap?.temperature === 'number' ? snap.temperature : 28,
      humidity: typeof snap?.humidity === 'number' ? snap.humidity : 58,
      nitrogen: typeof snap?.nitrogen === 'number' ? snap.nitrogen : 55,
      phosphorus: typeof snap?.phosphorus === 'number' ? snap.phosphorus : 38,
      potassium: typeof snap?.potassium === 'number' ? snap.potassium : 75,
      language,
    });

    try {
      const diseaseDetection = await detectCropDiseaseFromImage({
        imageDataUrl,
        cropType,
        cropStage,
        language,
        agronomicContext: mergedWithSensor ? agronomicContext : null,
      });

      const recommendation = await generateCropRecommendation(
        agronomicContext,
        language,
        diseaseDetection
      );

      return res.status(200).json({
        diseaseDetection,
        agronomicContext,
        recommendation,
        mergedWithSensor,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to analyze crop photo right now.';
      return res.status(502).json({ error: message });
    }
  });

  // Expose pending headless webhook deliveries so authenticated Admin/Farmer consoles can sync to Firestore
  app.get('/api/iot/inbox', (_req, res) => {
    res.json({ items: webhookInbox });
  });

  app.post('/api/iot/inbox/ack', (req, res) => {
    const eventId = typeof req.body?.eventId === 'string' ? req.body.eventId : '';
    const idx = webhookInbox.findIndex((item) => item.eventId === eventId);
    if (idx !== -1) {
      webhookInbox.splice(idx, 1);
    }
    res.json({ acknowledged: true, remaining: webhookInbox.length });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    logger.info(`AgriAdvisor server listening on port ${PORT}`, {
      mode: isProduction ? 'production' : 'development',
    });
  });
}

startServer().catch((err) => {
  logger.error('Fatal server startup failure', err);
  process.exit(1);
});
