export type UserRole = 'farmer' | 'admin';
export type SupportedLanguage = 'en' | 'hi' | 'mr' | 'es';
export type CropStage = 'germination' | 'vegetative' | 'flowering' | 'fruiting' | 'harvest_ready';
export type MoistureStatus = 'low' | 'optimal' | 'high';
export type UrgencyLevel = 'normal' | 'watch' | 'critical';
export type SensorStatus = 'active' | 'maintenance' | 'offline';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  preferredLanguage: SupportedLanguage;
  region: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Farm {
  farmId: string;
  name: string;
  ownerUid: string;
  ownerName: string;
  region: string;
  cropType: string;
  cropStage: CropStage;
  areaHectares: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Sensor {
  sensorId: string;
  farmId: string;
  ownerUid: string;
  label: string;
  region: string;
  status: SensorStatus;
  batteryPct: number;
  lastReadingAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SensorReading {
  readingId: string;
  farmId: string;
  sensorId: string;
  ownerUid: string;
  region: string;
  cropType: string;
  cropStage: CropStage;
  soilMoisture: number;
  temperature: number;
  humidity: number;
  nitrogen: number;
  phosphorus: number;
  potassium: number;
  moistureStatus: MoistureStatus;
  urgencyLevel: UrgencyLevel;
  riskFlags: string[];
  recordedAt?: unknown;
}

export interface Recommendation {
  recId: string;
  farmId: string;
  readingId: string;
  diseaseReportId?: string;
  ownerUid: string;
  cropType: string;
  cropStage: CropStage;
  language: SupportedLanguage;
  severity: 'low' | 'medium' | 'high';
  headline: string;
  actionSteps: string[];
  timingWindow: string;
  whyItMatters: string;
  acknowledged: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiseaseReport {
  reportId: string;
  farmId: string;
  ownerUid: string;
  region: string;
  cropType: string;
  cropStage: CropStage;
  imageUrl: string;
  diseaseName: string;
  confidence: number;
  severity: 'low' | 'medium' | 'high';
  affectedArea: string;
  plainExplanation: string;
  language: SupportedLanguage;
  mergedWithSensor: boolean;
  resolved: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FarmAlert {
  alertId: string;
  farmId: string;
  sensorId: string;
  ownerUid: string;
  region: string;
  severity: 'warning' | 'critical';
  title: string;
  message: string;
  resolved: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QueuedSensorSubmission {
  queueId: string;
  queuedAt: string;
  farmId: string;
  sensorId: string;
  ownerUid: string;
  region: string;
  cropType: string;
  cropStage: CropStage;
  soilMoisture: number;
  temperature: number;
  humidity: number;
  nitrogen: number;
  phosphorus: number;
  potassium: number;
  language: SupportedLanguage;
}

export interface QueuedDiseaseUpload {
  queueId: string;
  queuedAt: string;
  farmId: string;
  ownerUid: string;
  region: string;
  cropType: string;
  cropStage: CropStage;
  imageDataUrl: string;
  language: SupportedLanguage;
  latestSensorSnapshot?: {
    readingId?: string;
    soilMoisture: number;
    temperature: number;
    humidity: number;
    nitrogen: number;
    phosphorus: number;
    potassium: number;
  };
}
