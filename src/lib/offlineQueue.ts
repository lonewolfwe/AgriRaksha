import type { QueuedDiseaseUpload, QueuedSensorSubmission } from '../types/agri.ts';

const QUEUE_KEY = 'agriadvisor_offline_queue_v1';
const DISEASE_QUEUE_KEY = 'agriadvisor_disease_queue_v1';
const SNAPSHOT_KEY = 'agriadvisor_cached_snapshot_v1';

export function getOfflineQueue(): QueuedSensorSubmission[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueSensorSubmission(item: QueuedSensorSubmission): QueuedSensorSubmission[] {
  const current = getOfflineQueue();
  const next = [...current, item].slice(-25);
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return next;
}

export function removeQueuedSubmission(queueId: string): QueuedSensorSubmission[] {
  const current = getOfflineQueue();
  const next = current.filter((item) => item.queueId !== queueId);
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function getDiseaseUploadQueue(): QueuedDiseaseUpload[] {
  try {
    const raw = localStorage.getItem(DISEASE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueDiseaseUpload(item: QueuedDiseaseUpload): QueuedDiseaseUpload[] {
  const current = getDiseaseUploadQueue();
  const next = [...current, item].slice(-8);
  try {
    localStorage.setItem(DISEASE_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return next;
}

export function removeQueuedDiseaseUpload(queueId: string): QueuedDiseaseUpload[] {
  const current = getDiseaseUploadQueue();
  const next = current.filter((item) => item.queueId !== queueId);
  try {
    localStorage.setItem(DISEASE_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export async function compressImageSourceToDataUrl(source: File | string): Promise<string> {
  const imgSrc =
    typeof source === 'string'
      ? source
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Could not read selected photo.'));
          reader.readAsDataURL(source);
        });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to decode crop image.'));
    el.src = imgSrc;
  });

  const maxEdge = 640;
  const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  if (dataUrl.length > 160_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.5);
  }
  return dataUrl;
}

export function saveCachedSnapshot(key: string, data: unknown): void {
  try {
    const existingRaw = localStorage.getItem(SNAPSHOT_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as Record<string, unknown>) : {};
    existing[key] = { updatedAt: new Date().toISOString(), data };
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(existing));
  } catch {
    // Ignore
  }
}

export function loadCachedSnapshot<T>(key: string): { updatedAt: string; data: T } | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, { updatedAt: string; data: T }>;
    return parsed[key] ?? null;
  } catch {
    return null;
  }
}

export async function postWithRetry<T>(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
  maxAttempts = 3
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      const json = (await response.json()) as T & { error?: string };
      if (!response.ok) {
        if (response.status >= 400 && response.status < 500) {
          throw new Error(json.error || `Request rejected (${response.status})`);
        }
        throw new Error(json.error || `Server error (${response.status})`);
      }

      return json;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxAttempts) {
        const delayMs = 450 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError || new Error('Network request failed after retries.');
}
