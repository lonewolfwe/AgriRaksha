import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  enqueueDiseaseUpload,
  enqueueSensorSubmission,
  postWithRetry,
} from './offlineQueue.ts';
import type {
  CropStage,
  DiseaseReport,
  Farm,
  FarmAlert,
  QueuedDiseaseUpload,
  QueuedSensorSubmission,
  Recommendation,
  Sensor,
  SensorReading,
  SensorStatus,
  SupportedLanguage,
  UserProfile,
  UserRole,
} from '../types/agri.ts';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function ensureUserProfile(
  firebaseUser: User,
  preferredLanguage: SupportedLanguage = 'en'
): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
  }

  if (snap.exists()) {
    return snap.data() as UserProfile;
  }

  const isBootstrappedAdmin = firebaseUser.email === 'kaustubhd239@gmail.com';
  const profile: UserProfile = {
    uid: firebaseUser.uid,
    displayName: firebaseUser.displayName?.trim().slice(0, 100) || 'AgriAdvisor Grower',
    role: isBootstrappedAdmin ? 'admin' : 'farmer',
    preferredLanguage,
    region: isBootstrappedAdmin ? 'Central Valley' : 'Nashik District',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, profile);
    await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'contact'), {
      email: firebaseUser.email || '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}`);
  }

  return profile;
}

export async function updateUserLanguage(uid: string, preferredLanguage: SupportedLanguage): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredLanguage,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateUserRoleAndRegion(
  uid: string,
  role: UserRole,
  region: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      role,
      region: region.trim().slice(0, 80) || 'General Region',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createFarmRecord(input: {
  name: string;
  ownerUid: string;
  ownerName: string;
  region: string;
  cropType: string;
  cropStage: CropStage;
  areaHectares: number;
}): Promise<Farm> {
  const farmId = makeId('farm');
  const farm: Farm = {
    farmId,
    name: input.name.trim().slice(0, 120),
    ownerUid: input.ownerUid,
    ownerName: input.ownerName.trim().slice(0, 100),
    region: input.region.trim().slice(0, 80),
    cropType: input.cropType.trim().slice(0, 60),
    cropStage: input.cropStage,
    areaHectares: Number(input.areaHectares) || 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'farms', farmId), farm);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `farms/${farmId}`);
  }
  return farm;
}

export async function updateFarmCropStage(farmId: string, cropStage: CropStage): Promise<void> {
  try {
    await updateDoc(doc(db, 'farms', farmId), {
      cropStage,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `farms/${farmId}`);
  }
}

export async function createSensorNode(input: {
  sensorId?: string;
  farmId: string;
  ownerUid: string;
  label: string;
  region: string;
}): Promise<Sensor> {
  const sensorId = input.sensorId?.trim() || makeId('sns');
  const sensor: Sensor = {
    sensorId,
    farmId: input.farmId,
    ownerUid: input.ownerUid,
    label: input.label.trim().slice(0, 100),
    region: input.region.trim().slice(0, 80),
    status: 'active',
    batteryPct: 96,
    lastReadingAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'sensors', sensorId), sensor);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sensors/${sensorId}`);
  }
  return sensor;
}

export async function reassignSensorToFarm(
  sensorId: string,
  targetFarm: Farm,
  status?: SensorStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sensors', sensorId), {
      farmId: targetFarm.farmId,
      ownerUid: targetFarm.ownerUid,
      region: targetFarm.region,
      ...(status ? { status } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sensors/${sensorId}`);
  }
}

export async function toggleSensorStatus(sensorId: string, status: SensorStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'sensors', sensorId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sensors/${sensorId}`);
  }
}

export async function acknowledgeRecommendation(recId: string, acknowledged: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'recommendations', recId), {
      acknowledged,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `recommendations/${recId}`);
  }
}

export async function resolveAlertRecord(alertId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'alerts', alertId), {
      resolved: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `alerts/${alertId}`);
  }
}

export async function resolveDiseaseReportRecord(reportId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'diseaseReports', reportId), {
      resolved: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `diseaseReports/${reportId}`);
  }
}

export interface IngestApiResponse {
  eventId: string;
  receivedAt: string;
  payload: {
    sensorId: string;
    farmId: string;
    cropType: string;
    cropStage: CropStage;
    soilMoisture: number;
    temperature: number;
    humidity: number;
    nitrogen: number;
    phosphorus: number;
    potassium: number;
    language: SupportedLanguage;
  };
  agronomicContext: {
    moistureStatus: 'low' | 'optimal' | 'high';
    urgencyLevel: 'normal' | 'watch' | 'critical';
    riskFlags: string[];
  };
  recommendation: {
    headline: string;
    actionSteps: string[];
    timingWindow: string;
    whyItMatters: string;
    severity: 'low' | 'medium' | 'high';
    language: SupportedLanguage;
  };
}

export interface DiseaseAnalyzeApiResponse {
  diseaseDetection: {
    diseaseName: string;
    confidence: number;
    severity: 'low' | 'medium' | 'high';
    affectedArea: string;
    plainExplanation: string;
    language: SupportedLanguage;
  };
  recommendation: IngestApiResponse['recommendation'];
  mergedWithSensor: boolean;
}

export async function persistIngestedResultToFirestore(
  apiRes: IngestApiResponse,
  farm: Farm
): Promise<{ readingId: string; recId: string }> {
  const readingId = makeId('rdg');
  const recId = makeId('rec');

  const batch = writeBatch(db);

  batch.set(doc(db, 'sensorReadings', readingId), {
    readingId,
    farmId: farm.farmId,
    sensorId: apiRes.payload.sensorId,
    ownerUid: farm.ownerUid,
    region: farm.region,
    cropType: apiRes.payload.cropType,
    cropStage: apiRes.payload.cropStage,
    soilMoisture: apiRes.payload.soilMoisture,
    temperature: apiRes.payload.temperature,
    humidity: apiRes.payload.humidity,
    nitrogen: apiRes.payload.nitrogen,
    phosphorus: apiRes.payload.phosphorus,
    potassium: apiRes.payload.potassium,
    moistureStatus: apiRes.agronomicContext.moistureStatus,
    urgencyLevel: apiRes.agronomicContext.urgencyLevel,
    riskFlags: apiRes.agronomicContext.riskFlags.slice(0, 8),
    recordedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'recommendations', recId), {
    recId,
    farmId: farm.farmId,
    readingId,
    ownerUid: farm.ownerUid,
    cropType: apiRes.payload.cropType,
    cropStage: apiRes.payload.cropStage,
    language: apiRes.recommendation.language,
    severity: apiRes.recommendation.severity,
    headline: apiRes.recommendation.headline,
    actionSteps: apiRes.recommendation.actionSteps,
    timingWindow: apiRes.recommendation.timingWindow,
    whyItMatters: apiRes.recommendation.whyItMatters,
    acknowledged: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (apiRes.agronomicContext.urgencyLevel !== 'normal') {
    const alertId = makeId('alt');
    batch.set(doc(db, 'alerts', alertId), {
      alertId,
      farmId: farm.farmId,
      sensorId: apiRes.payload.sensorId,
      ownerUid: farm.ownerUid,
      region: farm.region,
      severity: apiRes.agronomicContext.urgencyLevel === 'critical' ? 'critical' : 'warning',
      title: apiRes.recommendation.headline.slice(0, 180),
      message: apiRes.recommendation.whyItMatters.slice(0, 500),
      resolved: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sensorReadings/${readingId}`);
  }

  try {
    await updateDoc(doc(db, 'sensors', apiRes.payload.sensorId), {
      lastReadingAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal for virtual sensor IDs
  }

  return { readingId, recId };
}

export async function persistDiseaseResultToFirestore(
  apiRes: DiseaseAnalyzeApiResponse,
  farm: Farm,
  imageDataUrl: string,
  latestReadingId?: string
): Promise<{ reportId: string; recId: string }> {
  const reportId = makeId('dis');
  const recId = makeId('rec');

  const batch = writeBatch(db);

  batch.set(doc(db, 'diseaseReports', reportId), {
    reportId,
    farmId: farm.farmId,
    ownerUid: farm.ownerUid,
    region: farm.region,
    cropType: farm.cropType,
    cropStage: farm.cropStage,
    imageUrl: imageDataUrl.slice(0, 179000),
    diseaseName: apiRes.diseaseDetection.diseaseName,
    confidence: apiRes.diseaseDetection.confidence,
    severity: apiRes.diseaseDetection.severity,
    affectedArea: apiRes.diseaseDetection.affectedArea,
    plainExplanation: apiRes.diseaseDetection.plainExplanation,
    language: apiRes.diseaseDetection.language,
    mergedWithSensor: apiRes.mergedWithSensor,
    resolved: apiRes.diseaseDetection.severity === 'low' && apiRes.diseaseDetection.diseaseName.toLowerCase().includes('healthy'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'recommendations', recId), {
    recId,
    farmId: farm.farmId,
    readingId: latestReadingId || 'photo_inspection',
    diseaseReportId: reportId,
    ownerUid: farm.ownerUid,
    cropType: farm.cropType,
    cropStage: farm.cropStage,
    language: apiRes.recommendation.language,
    severity: apiRes.recommendation.severity,
    headline: apiRes.recommendation.headline,
    actionSteps: apiRes.recommendation.actionSteps,
    timingWindow: apiRes.recommendation.timingWindow,
    whyItMatters: apiRes.recommendation.whyItMatters,
    acknowledged: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (apiRes.diseaseDetection.severity !== 'low') {
    const alertId = makeId('alt');
    batch.set(doc(db, 'alerts', alertId), {
      alertId,
      farmId: farm.farmId,
      sensorId: 'leaf_camera',
      ownerUid: farm.ownerUid,
      region: farm.region,
      severity: apiRes.diseaseDetection.severity === 'high' ? 'critical' : 'warning',
      title: `${apiRes.diseaseDetection.diseaseName} (${farm.cropType})`.slice(0, 180),
      message: apiRes.diseaseDetection.plainExplanation.slice(0, 500),
      resolved: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `diseaseReports/${reportId}`);
  }

  return { reportId, recId };
}

export async function submitSensorTelemetry(
  input: Omit<QueuedSensorSubmission, 'queueId' | 'queuedAt'>,
  farm: Farm
): Promise<{ status: 'synced'; result: IngestApiResponse } | { status: 'queued'; queueItem: QueuedSensorSubmission }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const queueItem: QueuedSensorSubmission = {
      ...input,
      queueId: makeId('q'),
      queuedAt: new Date().toISOString(),
    };
    enqueueSensorSubmission(queueItem);
    return { status: 'queued', queueItem };
  }

  try {
    const result = await postWithRetry<IngestApiResponse>('/api/iot/ingest', input);
    await persistIngestedResultToFirestore(result, farm);
    return { status: 'synced', result };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isNetworkIssue =
      msg.includes('Failed to fetch') ||
      msg.includes('AbortError') ||
      msg.includes('NetworkError') ||
      msg.includes('502') ||
      msg.includes('503');

    if (isNetworkIssue) {
      const queueItem: QueuedSensorSubmission = {
        ...input,
        queueId: makeId('q'),
        queuedAt: new Date().toISOString(),
      };
      enqueueSensorSubmission(queueItem);
      return { status: 'queued', queueItem };
    }
    throw err;
  }
}

export async function submitDiseasePhotoAnalysis(
  input: Omit<QueuedDiseaseUpload, 'queueId' | 'queuedAt'>,
  farm: Farm
): Promise<
  | { status: 'synced'; result: DiseaseAnalyzeApiResponse }
  | { status: 'queued'; queueItem: QueuedDiseaseUpload }
> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const queueItem: QueuedDiseaseUpload = {
      ...input,
      queueId: makeId('qd'),
      queuedAt: new Date().toISOString(),
    };
    enqueueDiseaseUpload(queueItem);
    return { status: 'queued', queueItem };
  }

  try {
    const result = await postWithRetry<DiseaseAnalyzeApiResponse>('/api/disease/analyze', input);
    await persistDiseaseResultToFirestore(
      result,
      farm,
      input.imageDataUrl,
      input.latestSensorSnapshot?.readingId
    );
    return { status: 'synced', result };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isNetworkIssue =
      msg.includes('Failed to fetch') ||
      msg.includes('AbortError') ||
      msg.includes('NetworkError') ||
      msg.includes('502') ||
      msg.includes('503');

    if (isNetworkIssue) {
      const queueItem: QueuedDiseaseUpload = {
        ...input,
        queueId: makeId('qd'),
        queuedAt: new Date().toISOString(),
      };
      enqueueDiseaseUpload(queueItem);
      return { status: 'queued', queueItem };
    }
    throw err;
  }
}

export async function regenerateRecommendationInLanguage(
  farm: Farm,
  reading: SensorReading,
  language: SupportedLanguage
): Promise<void> {
  const res = await postWithRetry<{
    recommendation: IngestApiResponse['recommendation'];
  }>('/api/recommendations/generate', {
    sensorId: reading.sensorId,
    farmId: farm.farmId,
    cropType: farm.cropType,
    cropStage: farm.cropStage,
    soilMoisture: reading.soilMoisture,
    temperature: reading.temperature,
    humidity: reading.humidity,
    nitrogen: reading.nitrogen,
    phosphorus: reading.phosphorus,
    potassium: reading.potassium,
    language,
  });

  const recId = makeId('rec');
  try {
    await setDoc(doc(db, 'recommendations', recId), {
      recId,
      farmId: farm.farmId,
      readingId: reading.readingId,
      ownerUid: farm.ownerUid,
      cropType: farm.cropType,
      cropStage: farm.cropStage,
      language,
      severity: res.recommendation.severity,
      headline: res.recommendation.headline,
      actionSteps: res.recommendation.actionSteps,
      timingWindow: res.recommendation.timingWindow,
      whyItMatters: res.recommendation.whyItMatters,
      acknowledged: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `recommendations/${recId}`);
  }
}

export function subscribeFarmerData(
  uid: string,
  callbacks: {
    onFarms: (items: Farm[]) => void;
    onSensors: (items: Sensor[]) => void;
    onReadings: (items: SensorReading[]) => void;
    onRecommendations: (items: Recommendation[]) => void;
    onDiseaseReports: (items: DiseaseReport[]) => void;
    onAlerts: (items: FarmAlert[]) => void;
    onError: (err: Error) => void;
  }
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      query(collection(db, 'farms'), where('ownerUid', '==', uid)),
      (snap) => callbacks.onFarms(snap.docs.map((d) => d.data() as Farm)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'farms');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'sensors'), where('ownerUid', '==', uid)),
      (snap) => callbacks.onSensors(snap.docs.map((d) => d.data() as Sensor)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'sensors');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'sensorReadings'), where('ownerUid', '==', uid), orderBy('recordedAt', 'desc')),
      (snap) => callbacks.onReadings(snap.docs.map((d) => d.data() as SensorReading)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'sensorReadings');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'recommendations'), where('ownerUid', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => callbacks.onRecommendations(snap.docs.map((d) => d.data() as Recommendation)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'recommendations');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'diseaseReports'), where('ownerUid', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => callbacks.onDiseaseReports(snap.docs.map((d) => d.data() as DiseaseReport)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'diseaseReports');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'alerts'), where('ownerUid', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => callbacks.onAlerts(snap.docs.map((d) => d.data() as FarmAlert)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'alerts');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function subscribeAdminData(callbacks: {
  onUsers: (items: UserProfile[]) => void;
  onFarms: (items: Farm[]) => void;
  onSensors: (items: Sensor[]) => void;
  onReadings: (items: SensorReading[]) => void;
  onRecommendations: (items: Recommendation[]) => void;
  onDiseaseReports: (items: DiseaseReport[]) => void;
  onAlerts: (items: FarmAlert[]) => void;
  onError: (err: Error) => void;
}): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      collection(db, 'users'),
      (snap) => callbacks.onUsers(snap.docs.map((d) => d.data() as UserProfile)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'users');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'farms'),
      (snap) => callbacks.onFarms(snap.docs.map((d) => d.data() as Farm)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'farms');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'sensors'),
      (snap) => callbacks.onSensors(snap.docs.map((d) => d.data() as Sensor)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'sensors');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'sensorReadings'), orderBy('recordedAt', 'desc')),
      (snap) => callbacks.onReadings(snap.docs.map((d) => d.data() as SensorReading)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'sensorReadings');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'recommendations'), orderBy('createdAt', 'desc')),
      (snap) => callbacks.onRecommendations(snap.docs.map((d) => d.data() as Recommendation)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'recommendations');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'diseaseReports'), orderBy('createdAt', 'desc')),
      (snap) => callbacks.onDiseaseReports(snap.docs.map((d) => d.data() as DiseaseReport)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'diseaseReports');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'alerts'), orderBy('createdAt', 'desc')),
      (snap) => callbacks.onAlerts(snap.docs.map((d) => d.data() as FarmAlert)),
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'alerts');
        } catch (e) {
          callbacks.onError(e as Error);
        }
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function seedDemoEnvironment(currentUser: UserProfile): Promise<void> {
  const now = serverTimestamp();

  const ownFarmId = `farm_primary_${currentUser.uid.slice(0, 10)}`;
  const ownSensorId = `sns_probe_${currentUser.uid.slice(0, 8)}`;
  const ownReadingId = `rdg_seed_${currentUser.uid.slice(0, 8)}`;
  const ownDiseaseId = `dis_seed_${currentUser.uid.slice(0, 8)}`;
  const ownRecId = `rec_seed_${currentUser.uid.slice(0, 8)}`;
  const ownAlertId = `alt_seed_${currentUser.uid.slice(0, 8)}`;

  // Safely read existing document IDs without touching missing documents via getDoc for non-admins
  const loadExistingIds = async (colName: string): Promise<Set<string>> => {
    const q =
      currentUser.role === 'admin'
        ? collection(db, colName)
        : query(collection(db, colName), where('ownerUid', '==', currentUser.uid));
    const snap = await getDocs(q);
    return new Set(snap.docs.map((d) => d.id));
  };

  let existingUsers = new Set<string>();
  let existingFarms = new Set<string>();
  let existingSensors = new Set<string>();
  let existingReadings = new Set<string>();
  let existingDiseases = new Set<string>();
  let existingRecs = new Set<string>();
  let existingAlerts = new Set<string>();

  try {
    const [uSet, fSet, sSet, rSet, dSet, recSet, aSet] = await Promise.all([
      currentUser.role === 'admin' ? loadExistingIds('users') : Promise.resolve(new Set<string>()),
      loadExistingIds('farms'),
      loadExistingIds('sensors'),
      loadExistingIds('sensorReadings'),
      loadExistingIds('diseaseReports'),
      loadExistingIds('recommendations'),
      loadExistingIds('alerts'),
    ]);
    existingUsers = uSet;
    existingFarms = fSet;
    existingSensors = sSet;
    existingReadings = rSet;
    existingDiseases = dSet;
    existingRecs = recSet;
    existingAlerts = aSet;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'seedDemoEnvironment');
  }

  const parentBatch = writeBatch(db);
  let parentWrites = 0;

  const childBatch = writeBatch(db);
  let childWrites = 0;

  if (!existingFarms.has(ownFarmId)) {
    parentBatch.set(doc(db, 'farms', ownFarmId), {
      farmId: ownFarmId,
      name: 'Sunrise North Plot',
      ownerUid: currentUser.uid,
      ownerName: currentUser.displayName,
      region: 'Nashik Valley',
      cropType: 'Wheat',
      cropStage: 'flowering',
      areaHectares: 3.4,
      createdAt: now,
      updatedAt: now,
    });
    parentWrites++;
  }

  if (!existingSensors.has(ownSensorId)) {
    childBatch.set(doc(db, 'sensors', ownSensorId), {
      sensorId: ownSensorId,
      farmId: ownFarmId,
      ownerUid: currentUser.uid,
      label: 'North Plot Soil Probe A1',
      region: 'Nashik Valley',
      status: 'active',
      batteryPct: 91,
      lastReadingAt: now,
      createdAt: now,
      updatedAt: now,
    });
    childWrites++;
  }

  if (!existingReadings.has(ownReadingId)) {
    childBatch.set(doc(db, 'sensorReadings', ownReadingId), {
      readingId: ownReadingId,
      farmId: ownFarmId,
      sensorId: ownSensorId,
      ownerUid: currentUser.uid,
      region: 'Nashik Valley',
      cropType: 'Wheat',
      cropStage: 'flowering',
      soilMoisture: 24,
      temperature: 34.5,
      humidity: 79,
      nitrogen: 28,
      phosphorus: 36,
      potassium: 74,
      moistureStatus: 'low',
      urgencyLevel: 'critical',
      riskFlags: ['moisture_deficit', 'nitrogen_deficiency'],
      recordedAt: now,
    });
    childWrites++;
  }

  if (!existingDiseases.has(ownDiseaseId)) {
    childBatch.set(doc(db, 'diseaseReports', ownDiseaseId), {
      reportId: ownDiseaseId,
      farmId: ownFarmId,
      ownerUid: currentUser.uid,
      region: 'Nashik Valley',
      cropType: 'Wheat',
      cropStage: 'flowering',
      imageUrl: '/src/assets/images/leaf_rust_wheat_1796379688975.jpg',
      diseaseName: 'Wheat Stripe Rust',
      confidence: 92,
      severity: 'high',
      affectedArea: 'Upper leaves (~30%)',
      plainExplanation:
        'Yellow-orange powder lines on wheat leaves spread faster in warm humid mornings.',
      language: currentUser.preferredLanguage || 'en',
      mergedWithSensor: true,
      resolved: false,
      createdAt: now,
      updatedAt: now,
    });
    childWrites++;
  }

  if (!existingRecs.has(ownRecId)) {
    childBatch.set(doc(db, 'recommendations', ownRecId), {
      recId: ownRecId,
      farmId: ownFarmId,
      readingId: ownReadingId,
      diseaseReportId: ownDiseaseId,
      ownerUid: currentUser.uid,
      cropType: 'Wheat',
      cropStage: 'flowering',
      language: currentUser.preferredLanguage || 'en',
      severity: 'high',
      headline: 'Treat wheat rust spots and water gently at the roots only',
      actionSteps: [
        'Spray recommended rust treatment on leaves early morning when wind is calm.',
        'Give light root irrigation only — avoid wetting the leaves so spots do not spread.',
        'Add a small urea top-dressing after treatment to support flowering heads.',
      ],
      timingWindow: 'Within 24 hours',
      whyItMatters:
        'Combined dry soil and early leaf rust can shrink grain size if leaves lose green strength.',
      acknowledged: false,
      createdAt: now,
      updatedAt: now,
    });
    childWrites++;
  }

  if (!existingAlerts.has(ownAlertId)) {
    childBatch.set(doc(db, 'alerts', ownAlertId), {
      alertId: ownAlertId,
      farmId: ownFarmId,
      sensorId: ownSensorId,
      ownerUid: currentUser.uid,
      region: 'Nashik Valley',
      severity: 'critical',
      title: 'Wheat Stripe Rust + dry soil (24%)',
      message: 'Leaf photo confirmed stripe rust alongside low soil moisture. Treat leaves and irrigate roots.',
      resolved: false,
      createdAt: now,
      updatedAt: now,
    });
    childWrites++;
  }

  if (currentUser.role === 'admin') {
    const demoFarmers = [
      {
        uid: 'demo_farmer_ravi',
        displayName: 'Ravi Deshmukh',
        preferredLanguage: 'mr' as SupportedLanguage,
        region: 'Pune Basin',
        farmId: 'farm_pune_paddy_01',
        farmName: 'Kaveri Terraced Paddy',
        cropType: 'Rice',
        cropStage: 'vegetative' as CropStage,
        areaHectares: 4.8,
        sensorId: 'sns_pune_01',
        sensorLabel: 'Terrace East Sensor',
        soilMoisture: 72,
        temperature: 29.2,
        humidity: 88,
        nitrogen: 68,
        phosphorus: 42,
        potassium: 88,
        moistureStatus: 'optimal' as const,
        urgencyLevel: 'watch' as const,
        riskFlags: ['fungal_disease_risk'] as string[],
        diseaseImage: '/src/assets/images/rice_blast_leaf_1796379687893.jpg',
        diseaseName: 'Rice Leaf Blast',
        diseaseConfidence: 89,
        diseaseSeverity: 'medium' as const,
        affectedArea: 'Mid-canopy leaves (~20%)',
        diseaseExplanation: 'भाताच्या पानांवर राखाडी करपा ठिपके दिसत आहेत; जास्त आर्द्रतेमुळे ते वाढू शकतात.',
        headline: 'करपा रोगासाठी फवारणी करा आणि अतिरिक्त युरिया टाळा',
        actionSteps: [
          'सध्या पाण्याची पातळी थोडी कमी करा जेणेकरून पानांवरील ओलावा सुकेल.',
          'पानांवर करपा नियंत्रण फवारणी सकाळी स्वच्छ वातावरणात करा.',
        ],
        timingWindow: 'पुढील ४८ तासांत',
        whyItMatters: 'हवेत ८८% आर्द्रता असल्याने करपा रोग लवकर पसरू शकतो.',
        severity: 'medium' as const,
      },
      {
        uid: 'demo_farmer_elena',
        displayName: 'Elena Morales',
        preferredLanguage: 'es' as SupportedLanguage,
        region: 'Sinaloa Valley',
        farmId: 'farm_sinaloa_tomato_02',
        farmName: 'Parcela Santa Rosa',
        cropType: 'Tomato',
        cropStage: 'fruiting' as CropStage,
        areaHectares: 2.6,
        sensorId: 'sns_sinaloa_02',
        sensorLabel: 'Invernadero Sur B2',
        soilMoisture: 62,
        temperature: 31.8,
        humidity: 86,
        nitrogen: 62,
        phosphorus: 48,
        potassium: 34,
        moistureStatus: 'optimal' as const,
        urgencyLevel: 'critical' as const,
        riskFlags: ['fungal_disease_risk', 'potassium_deficiency'],
        diseaseImage: '/src/assets/images/early_blight_tomato_1796379689439.jpg',
        diseaseName: 'Tomato Early Blight',
        diseaseConfidence: 94,
        diseaseSeverity: 'high' as const,
        affectedArea: 'Lower leaves (~35%)',
        diseaseExplanation: 'Manchas oscuras en anillos en las hojas bajas favorecidas por aire húmedo.',
        headline: 'Aplica fungicida seguro y suspende el riego por hoy',
        actionSteps: [
          'Retira con cuidado las hojas bajas con manchas oscuras.',
          'No riegues hoy para bajar la humedad alrededor de la planta.',
          'Aplica fungicida preventivo y mejora la ventilación entre surcos.',
        ],
        timingWindow: 'En las próximas 24 horas',
        whyItMatters: 'El aire al 86% de humedad acelera el tizón temprano sobre los frutos.',
        severity: 'high' as const,
      },
      {
        uid: 'demo_farmer_harpreet',
        displayName: 'Harpreet Singh',
        preferredLanguage: 'hi' as SupportedLanguage,
        region: 'Ludhiana Belt',
        farmId: 'farm_ludhiana_wheat_03',
        farmName: 'Satluj Wheat Field',
        cropType: 'Wheat',
        cropStage: 'flowering' as CropStage,
        areaHectares: 6.2,
        sensorId: 'sns_ludhiana_03',
        sensorLabel: 'Sector 4 Probe',
        soilMoisture: 25,
        temperature: 33.4,
        humidity: 74,
        nitrogen: 45,
        phosphorus: 30,
        potassium: 65,
        moistureStatus: 'low' as const,
        urgencyLevel: 'critical' as const,
        riskFlags: ['moisture_deficit'],
        diseaseImage: '/src/assets/images/leaf_rust_wheat_1796379688975.jpg',
        diseaseName: 'Wheat Stripe Rust',
        diseaseConfidence: 90,
        diseaseSeverity: 'high' as const,
        affectedArea: 'Flag leaves (~25%)',
        diseaseExplanation: 'गेहूं के पत्तों पर पीले-भूरे धब्बे हैं जो नमी और सुबह की ओस में फैलते हैं।',
        headline: 'पीला रतुआ के लिए छिड़काव करें और जड़ों में हल्की सिंचाई दें',
        actionSteps: [
          'सुबह शांत हवा में पत्तों पर अनुमोदित फफूंदनाशी का छिड़काव करें।',
          'शाम को सिर्फ जड़ों में हल्का पानी दें, पत्तों को गीला न करें।',
        ],
        timingWindow: '24 घंटे के भीतर',
        whyItMatters: 'फूल आने के समय रतुआ रोग रोकने से दाने पूरे भरते हैं।',
        severity: 'high' as const,
      },
    ];

    for (const f of demoFarmers) {
      if (!existingUsers.has(f.uid)) {
        parentBatch.set(doc(db, 'users', f.uid), {
          uid: f.uid,
          displayName: f.displayName,
          role: 'farmer',
          preferredLanguage: f.preferredLanguage,
          region: f.region,
          createdAt: now,
          updatedAt: now,
        });
        parentWrites++;
      }

      if (!existingFarms.has(f.farmId)) {
        parentBatch.set(doc(db, 'farms', f.farmId), {
          farmId: f.farmId,
          name: f.farmName,
          ownerUid: f.uid,
          ownerName: f.displayName,
          region: f.region,
          cropType: f.cropType,
          cropStage: f.cropStage,
          areaHectares: f.areaHectares,
          createdAt: now,
          updatedAt: now,
        });
        parentWrites++;
      }

      if (!existingSensors.has(f.sensorId)) {
        childBatch.set(doc(db, 'sensors', f.sensorId), {
          sensorId: f.sensorId,
          farmId: f.farmId,
          ownerUid: f.uid,
          label: f.sensorLabel,
          region: f.region,
          status: 'active',
          batteryPct: 87,
          lastReadingAt: now,
          createdAt: now,
          updatedAt: now,
        });
        childWrites++;
      }

      const readingId = `rdg_${f.farmId}`;
      const diseaseId = `dis_${f.farmId}`;
      const recId = `rec_${f.farmId}`;
      const alertId = `alt_${f.farmId}`;

      if (!existingReadings.has(readingId)) {
        childBatch.set(doc(db, 'sensorReadings', readingId), {
          readingId,
          farmId: f.farmId,
          sensorId: f.sensorId,
          ownerUid: f.uid,
          region: f.region,
          cropType: f.cropType,
          cropStage: f.cropStage,
          soilMoisture: f.soilMoisture,
          temperature: f.temperature,
          humidity: f.humidity,
          nitrogen: f.nitrogen,
          phosphorus: f.phosphorus,
          potassium: f.potassium,
          moistureStatus: f.moistureStatus,
          urgencyLevel: f.urgencyLevel,
          riskFlags: f.riskFlags,
          recordedAt: now,
        });
        childWrites++;
      }

      if (!existingDiseases.has(diseaseId)) {
        childBatch.set(doc(db, 'diseaseReports', diseaseId), {
          reportId: diseaseId,
          farmId: f.farmId,
          ownerUid: f.uid,
          region: f.region,
          cropType: f.cropType,
          cropStage: f.cropStage,
          imageUrl: f.diseaseImage,
          diseaseName: f.diseaseName,
          confidence: f.diseaseConfidence,
          severity: f.diseaseSeverity,
          affectedArea: f.affectedArea,
          plainExplanation: f.diseaseExplanation,
          language: f.preferredLanguage,
          mergedWithSensor: true,
          resolved: false,
          createdAt: now,
          updatedAt: now,
        });
        childWrites++;
      }

      if (!existingRecs.has(recId)) {
        childBatch.set(doc(db, 'recommendations', recId), {
          recId,
          farmId: f.farmId,
          readingId,
          diseaseReportId: diseaseId,
          ownerUid: f.uid,
          cropType: f.cropType,
          cropStage: f.cropStage,
          language: f.preferredLanguage,
          severity: f.severity,
          headline: f.headline,
          actionSteps: f.actionSteps,
          timingWindow: f.timingWindow,
          whyItMatters: f.whyItMatters,
          acknowledged: false,
          createdAt: now,
          updatedAt: now,
        });
        childWrites++;
      }

      if (!existingAlerts.has(alertId)) {
        childBatch.set(doc(db, 'alerts', alertId), {
          alertId,
          farmId: f.farmId,
          sensorId: f.sensorId,
          ownerUid: f.uid,
          region: f.region,
          severity: f.urgencyLevel === 'critical' ? 'critical' : 'warning',
          title: `${f.diseaseName} · ${f.farmName}`.slice(0, 180),
          message: f.whyItMatters.slice(0, 500),
          resolved: false,
          createdAt: now,
          updatedAt: now,
        });
        childWrites++;
      }
    }
  }

  try {
    if (parentWrites > 0) {
      await parentBatch.commit();
    }
    if (childWrites > 0) {
      await childBatch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedDemoEnvironment');
  }
}
