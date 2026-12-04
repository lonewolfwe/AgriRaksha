export type CropStage = 'germination' | 'vegetative' | 'flowering' | 'fruiting' | 'harvest_ready';
export type MoistureStatus = 'low' | 'optimal' | 'high';
export type UrgencyLevel = 'normal' | 'watch' | 'critical';
export type NutrientLevel = 'low' | 'optimal' | 'high';
export type SupportedLanguage = 'en' | 'hi' | 'mr' | 'es';

export interface RawSensorPayload {
  sensorId: string;
  farmId: string;
  ownerUid?: string;
  region?: string;
  cropType: string;
  cropStage: CropStage;
  soilMoisture: number;
  temperature: number;
  humidity: number;
  nitrogen: number;
  phosphorus: number;
  potassium: number;
  language?: SupportedLanguage;
}

export interface AgronomicContext {
  cropType: string;
  cropStage: CropStage;
  moistureStatus: MoistureStatus;
  temperatureStress: 'cold' | 'optimal' | 'heat_stress';
  humidityRisk: 'dry' | 'optimal' | 'fungal_risk';
  npkBalance: {
    nitrogen: NutrientLevel;
    phosphorus: NutrientLevel;
    potassium: NutrientLevel;
  };
  riskFlags: string[];
  urgencyLevel: UrgencyLevel;
  summaryMetrics: {
    soilMoisture: number;
    temperature: number;
    humidity: number;
    nitrogen: number;
    phosphorus: number;
    potassium: number;
  };
}

const VALID_STAGES: CropStage[] = [
  'germination',
  'vegetative',
  'flowering',
  'fruiting',
  'harvest_ready',
];

export function validateSensorPayload(body: unknown): { ok: true; data: RawSensorPayload } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }
  const b = body as Record<string, unknown>;

  const sensorId = typeof b.sensorId === 'string' ? b.sensorId.trim() : '';
  const farmId = typeof b.farmId === 'string' ? b.farmId.trim() : '';
  const cropType = typeof b.cropType === 'string' ? b.cropType.trim() : '';
  const cropStage = typeof b.cropStage === 'string' ? (b.cropStage.trim() as CropStage) : 'vegetative';

  if (!sensorId || !/^[a-zA-Z0-9_-]{1,128}$/.test(sensorId)) {
    return { ok: false, error: 'Invalid or missing sensorId.' };
  }
  if (!farmId || !/^[a-zA-Z0-9_-]{1,128}$/.test(farmId)) {
    return { ok: false, error: 'Invalid or missing farmId.' };
  }
  if (!cropType || cropType.length > 60) {
    return { ok: false, error: 'Invalid or missing cropType.' };
  }
  if (!VALID_STAGES.includes(cropStage)) {
    return { ok: false, error: `Invalid cropStage. Must be one of: ${VALID_STAGES.join(', ')}` };
  }

  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const soilMoisture = num(b.soilMoisture);
  const temperature = num(b.temperature);
  const humidity = num(b.humidity);
  const nitrogen = num(b.nitrogen);
  const phosphorus = num(b.phosphorus);
  const potassium = num(b.potassium);

  if (Number.isNaN(soilMoisture) || soilMoisture < 0 || soilMoisture > 100) {
    return { ok: false, error: 'soilMoisture must be a number between 0 and 100.' };
  }
  if (Number.isNaN(temperature) || temperature < -40 || temperature > 70) {
    return { ok: false, error: 'temperature must be a number between -40 and 70 °C.' };
  }
  if (Number.isNaN(humidity) || humidity < 0 || humidity > 100) {
    return { ok: false, error: 'humidity must be a number between 0 and 100%.' };
  }
  if (Number.isNaN(nitrogen) || nitrogen < 0 || nitrogen > 1000) {
    return { ok: false, error: 'nitrogen must be a number between 0 and 1000 mg/kg.' };
  }
  if (Number.isNaN(phosphorus) || phosphorus < 0 || phosphorus > 1000) {
    return { ok: false, error: 'phosphorus must be a number between 0 and 1000 mg/kg.' };
  }
  if (Number.isNaN(potassium) || potassium < 0 || potassium > 1000) {
    return { ok: false, error: 'potassium must be a number between 0 and 1000 mg/kg.' };
  }

  const language: SupportedLanguage =
    b.language === 'hi' || b.language === 'mr' || b.language === 'es' ? b.language : 'en';

  return {
    ok: true,
    data: {
      sensorId,
      farmId,
      ownerUid: typeof b.ownerUid === 'string' ? b.ownerUid.trim() : undefined,
      region: typeof b.region === 'string' ? b.region.trim().slice(0, 80) : undefined,
      cropType,
      cropStage,
      soilMoisture,
      temperature,
      humidity,
      nitrogen,
      phosphorus,
      potassium,
      language,
    },
  };
}

function getMoistureThresholds(cropType: string, stage: CropStage): { min: number; max: number } {
  const crop = cropType.toLowerCase();
  let min = 35;
  let max = 65;

  if (crop.includes('rice') || crop.includes('paddy')) {
    min = 55;
    max = 85;
  } else if (crop.includes('wheat') || crop.includes('millet') || crop.includes('sorghum')) {
    min = 28;
    max = 58;
  } else if (crop.includes('tomato') || crop.includes('chili') || crop.includes('vegetable')) {
    min = 40;
    max = 68;
  }

  if (stage === 'flowering' || stage === 'fruiting') {
    min += 5;
  } else if (stage === 'harvest_ready') {
    min = Math.max(20, min - 10);
    max = Math.max(45, max - 12);
  }

  return { min, max };
}

export function transformToAgronomicContext(payload: RawSensorPayload): AgronomicContext {
  const { min: mMin, max: mMax } = getMoistureThresholds(payload.cropType, payload.cropStage);
  const moistureStatus: MoistureStatus =
    payload.soilMoisture < mMin ? 'low' : payload.soilMoisture > mMax ? 'high' : 'optimal';

  const temperatureStress: AgronomicContext['temperatureStress'] =
    payload.temperature < 12 ? 'cold' : payload.temperature > 36 ? 'heat_stress' : 'optimal';

  const humidityRisk: AgronomicContext['humidityRisk'] =
    payload.humidity < 30 ? 'dry' : payload.humidity > 82 ? 'fungal_risk' : 'optimal';

  const classifyN = (n: number): NutrientLevel => (n < 35 ? 'low' : n > 140 ? 'high' : 'optimal');
  const classifyP = (p: number): NutrientLevel => (p < 20 ? 'low' : p > 80 ? 'high' : 'optimal');
  const classifyK = (k: number): NutrientLevel => (k < 40 ? 'low' : k > 180 ? 'high' : 'optimal');

  const npkBalance = {
    nitrogen: classifyN(payload.nitrogen),
    phosphorus: classifyP(payload.phosphorus),
    potassium: classifyK(payload.potassium),
  };

  const riskFlags: string[] = [];

  if (moistureStatus === 'low') {
    riskFlags.push(payload.soilMoisture < mMin - 10 ? 'severe_moisture_deficit' : 'moisture_deficit');
  } else if (moistureStatus === 'high') {
    riskFlags.push('waterlogging_risk');
  }

  if (temperatureStress === 'heat_stress') {
    riskFlags.push('heat_stress');
  } else if (temperatureStress === 'cold') {
    riskFlags.push('cold_stress');
  }

  if (humidityRisk === 'fungal_risk') {
    riskFlags.push('fungal_disease_risk');
  }

  if (npkBalance.nitrogen === 'low') riskFlags.push('nitrogen_deficiency');
  if (npkBalance.phosphorus === 'low') riskFlags.push('phosphorus_deficiency');
  if (npkBalance.potassium === 'low') riskFlags.push('potassium_deficiency');

  let urgencyLevel: UrgencyLevel = 'normal';
  if (
    riskFlags.includes('severe_moisture_deficit') ||
    (moistureStatus === 'low' && temperatureStress === 'heat_stress') ||
    riskFlags.length >= 3
  ) {
    urgencyLevel = 'critical';
  } else if (riskFlags.length >= 1) {
    urgencyLevel = 'watch';
  }

  return {
    cropType: payload.cropType,
    cropStage: payload.cropStage,
    moistureStatus,
    temperatureStress,
    humidityRisk,
    npkBalance,
    riskFlags: riskFlags.slice(0, 8),
    urgencyLevel,
    summaryMetrics: {
      soilMoisture: payload.soilMoisture,
      temperature: payload.temperature,
      humidity: payload.humidity,
      nitrogen: payload.nitrogen,
      phosphorus: payload.phosphorus,
      potassium: payload.potassium,
    },
  };
}
