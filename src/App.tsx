import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { RefreshCw, Sprout, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminConsole } from './components/AdminConsole.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FarmerDashboard } from './components/FarmerDashboard.tsx';
import { LANGUAGE_LABELS, TRANSLATIONS } from './i18n/translations.ts';
import {
  ensureUserProfile,
  persistDiseaseResultToFirestore,
  persistIngestedResultToFirestore,
  subscribeAdminData,
  subscribeFarmerData,
  updateUserLanguage,
  type DiseaseAnalyzeApiResponse,
  type IngestApiResponse,
} from './lib/agriService.ts';
import { auth, googleProvider } from './lib/firebase.ts';
import {
  getDiseaseUploadQueue,
  getOfflineQueue,
  loadCachedSnapshot,
  postWithRetry,
  removeQueuedDiseaseUpload,
  removeQueuedSubmission,
  saveCachedSnapshot,
} from './lib/offlineQueue.ts';
import type {
  DiseaseReport,
  Farm,
  FarmAlert,
  QueuedDiseaseUpload,
  QueuedSensorSubmission,
  Recommendation,
  Sensor,
  SensorReading,
  SupportedLanguage,
  UserProfile,
} from './types/agri.ts';

function AgriAdvisorShell() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [viewMode, setViewMode] = useState<'farmer' | 'admin'>('farmer');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [diseaseReports, setDiseaseReports] = useState<DiseaseReport[]>([]);
  const [alerts, setAlerts] = useState<FarmAlert[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [queuedItems, setQueuedItems] = useState<QueuedSensorSubmission[]>(() => getOfflineQueue());
  const [queuedPhotos, setQueuedPhotos] = useState<QueuedDiseaseUpload[]>(() => getDiseaseUploadQueue());
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [heroImageFailed, setHeroImageFailed] = useState(false);

  const t = TRANSLATIONS[language];
  const totalQueued = queuedItems.length + queuedPhotos.length;

  const refreshQueueState = useCallback(() => {
    setQueuedItems(getOfflineQueue());
    setQueuedPhotos(getDiseaseUploadQueue());
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setFarms([]);
        setSensors([]);
        setReadings([]);
        setRecommendations([]);
        setDiseaseReports([]);
        setAlerts([]);
        setUsers([]);
        setAuthReady(true);
        return;
      }

      const cached = loadCachedSnapshot<{
        farms: Farm[];
        sensors: Sensor[];
        readings: SensorReading[];
        recommendations: Recommendation[];
        diseaseReports: DiseaseReport[];
        alerts: FarmAlert[];
      }>(`farmer_${user.uid}`);
      if (cached?.data) {
        setFarms(cached.data.farms || []);
        setSensors(cached.data.sensors || []);
        setReadings(cached.data.readings || []);
        setRecommendations(cached.data.recommendations || []);
        setDiseaseReports(cached.data.diseaseReports || []);
        setAlerts(cached.data.alerts || []);
      }

      try {
        const userProfile = await ensureUserProfile(user, language);
        setProfile(userProfile);
        setLanguage(userProfile.preferredLanguage || 'en');
        setViewMode(userProfile.role === 'admin' ? 'admin' : 'farmer');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!profile) return;

    if (profile.role === 'admin') {
      return subscribeAdminData({
        onUsers: setUsers,
        onFarms: setFarms,
        onSensors: setSensors,
        onReadings: setReadings,
        onRecommendations: setRecommendations,
        onDiseaseReports: setDiseaseReports,
        onAlerts: setAlerts,
        onError: (err) => setDataError(err.message),
      });
    }

    return subscribeFarmerData(profile.uid, {
      onFarms: setFarms,
      onSensors: setSensors,
      onReadings: setReadings,
      onRecommendations: setRecommendations,
      onDiseaseReports: setDiseaseReports,
      onAlerts: setAlerts,
      onError: (err) => setDataError(err.message),
    });
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    saveCachedSnapshot(`farmer_${profile.uid}`, {
      farms,
      sensors,
      readings,
      recommendations,
      diseaseReports,
      alerts,
    });
  }, [profile, farms, sensors, readings, recommendations, diseaseReports, alerts]);

  const flushOfflineQueue = useCallback(async () => {
    const sensorQueue = getOfflineQueue();
    const photoQueue = getDiseaseUploadQueue();
    if ((sensorQueue.length === 0 && photoQueue.length === 0) || !isOnline) return;
    setSyncingQueue(true);

    for (const item of sensorQueue) {
      const farm = farms.find((f) => f.farmId === item.farmId);
      if (!farm) continue;
      try {
        const res = await postWithRetry<IngestApiResponse>('/api/iot/ingest', item);
        await persistIngestedResultToFirestore(res, farm);
        removeQueuedSubmission(item.queueId);
      } catch {
        // Keep in queue for next connectivity window
      }
    }

    for (const item of photoQueue) {
      const farm = farms.find((f) => f.farmId === item.farmId);
      if (!farm) continue;
      try {
        const res = await postWithRetry<DiseaseAnalyzeApiResponse>('/api/disease/analyze', item);
        await persistDiseaseResultToFirestore(
          res,
          farm,
          item.imageDataUrl,
          item.latestSensorSnapshot?.readingId
        );
        removeQueuedDiseaseUpload(item.queueId);
      } catch {
        // Keep in queue for next connectivity window
      }
    }

    refreshQueueState();
    setSyncingQueue(false);
  }, [farms, isOnline, refreshQueueState]);

  useEffect(() => {
    if (isOnline && totalQueued > 0 && farms.length > 0) {
      flushOfflineQueue();
    }
  }, [isOnline, totalQueued, farms.length, flushOfflineQueue]);

  async function handleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
  }

  async function handleLanguageChange(nextLang: SupportedLanguage) {
    setLanguage(nextLang);
    if (profile) {
      try {
        await updateUserLanguage(profile.uid, nextLang);
      } catch {
        // Keep local preference even if offline
      }
    }
  }

  const farmerVisibleFarms = useMemo(() => {
    if (!profile) return [];
    if (profile.role === 'admin' && viewMode === 'farmer') {
      const own = farms.filter((f) => f.ownerUid === profile.uid);
      return own.length > 0 ? own : farms;
    }
    return farms.filter((f) => f.ownerUid === profile.uid);
  }, [farms, profile, viewMode]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600 font-medium">Loading AgriAdvisor...</div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {t.appName}
          </span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLanguage(code)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === code
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {LANGUAGE_LABELS[code].nativeName}
              </button>
            ))}
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-12 items-stretch">
          <div className="flex flex-col justify-center space-y-6">
            <h1 className="text-4xl sm:text-5xl font-semibold text-slate-900 tracking-tight leading-tight text-balance">
              {t.signInTitle}
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              {t.signInSubtitle}
            </p>

            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                {authError}
              </div>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="min-h-[48px] px-6 py-3 bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white text-base font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {signingIn ? t.signingIn : t.signInWithGoogle}
              </button>
            </div>

            <div className="pt-6 border-t border-slate-200 grid grid-cols-3 gap-4 text-sm">
              <div>
                <div className="font-semibold text-slate-900">Leaf Photo AI</div>
                <div className="text-slate-500 text-xs mt-0.5">Disease & sensor merge</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">4 Languages</div>
                <div className="text-slate-500 text-xs mt-0.5">English, हिन्दी, मराठी, Español</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">Offline Queue</div>
                <div className="text-slate-500 text-xs mt-0.5">Auto-retry on weak signal</div>
              </div>
            </div>
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[320px]">
            {!heroImageFailed ? (
              <img
                src="/src/assets/images/agri_hero_field_1796378402484.jpg"
                alt="Solar IoT soil moisture sensor installed in terraced green crop field"
                referrerPolicy="no-referrer"
                onError={() => setHeroImageFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 to-emerald-50">
                <Sprout className="w-12 h-12 text-green-700 mb-3" />
                <p className="text-base font-medium text-slate-800">Field IoT Crop Sensor Network</p>
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          {t.appName}
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => setViewMode('farmer')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'farmer' ? 'text-slate-900 underline underline-offset-4' : ''
            }`}
          >
            {t.farmerDashboard}
          </button>
          {profile.role === 'admin' && (
            <button
              type="button"
              onClick={() => setViewMode('admin')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'admin' ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              {t.adminConsole}
            </button>
          )}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {profile.role === 'admin' && (
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'admin' ? 'farmer' : 'admin')}
              className="md:hidden px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              {viewMode === 'admin' ? t.previewFarmerView : t.returnToAdmin}
            </button>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.signOut}
          </button>
        </div>
      </header>

      {(!isOnline || totalQueued > 0) && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              {!isOnline
                ? t.offlineBanner
                : `${totalQueued} ${t.queuedUpdatesCount}`}
            </span>
          </div>
          {isOnline && totalQueued > 0 && (
            <button
              type="button"
              onClick={flushOfflineQueue}
              disabled={syncingQueue}
              className="px-3 py-1 bg-amber-900 text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
              {syncingQueue ? t.retryingConnection : t.syncNow}
            </button>
          )}
        </div>
      )}

      {dataError && (
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center justify-between">
            <span>{dataError}</span>
            <button
              type="button"
              onClick={() => setDataError(null)}
              className="underline font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {profile.role === 'admin' && viewMode === 'admin' ? (
          <AdminConsole
            profile={profile}
            users={users}
            farms={farms}
            sensors={sensors}
            readings={readings}
            diseaseReports={diseaseReports}
            alerts={alerts}
            t={t}
          />
        ) : (
          <FarmerDashboard
            profile={profile}
            farms={farmerVisibleFarms}
            sensors={sensors}
            readings={readings}
            recommendations={recommendations}
            diseaseReports={diseaseReports}
            alerts={alerts}
            language={language}
            onLanguageChange={handleLanguageChange}
            t={t}
            isOnline={isOnline}
            onQueueUpdated={refreshQueueState}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AgriAdvisorShell />
    </ErrorBoundary>
  );
}
