import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Droplets,
  Languages,
  Leaf,
  RefreshCw,
  Send,
  Sprout,
  Thermometer,
  WifiOff,
  Wind,
} from 'lucide-react';
import type { Dictionary } from '../i18n/translations.ts';
import { LANGUAGE_LABELS } from '../i18n/translations.ts';
import {
  acknowledgeRecommendation,
  createFarmRecord,
  createSensorNode,
  regenerateRecommendationInLanguage,
  resolveAlertRecord,
  resolveDiseaseReportRecord,
  seedDemoEnvironment,
  submitDiseasePhotoAnalysis,
  submitSensorTelemetry,
  updateFarmCropStage,
} from '../lib/agriService.ts';
import { compressImageSourceToDataUrl } from '../lib/offlineQueue.ts';
import type {
  CropStage,
  DiseaseReport,
  Farm,
  FarmAlert,
  Recommendation,
  Sensor,
  SensorReading,
  SupportedLanguage,
  UserProfile,
} from '../types/agri.ts';

interface FarmerDashboardProps {
  profile: UserProfile;
  farms: Farm[];
  sensors: Sensor[];
  readings: SensorReading[];
  recommendations: Recommendation[];
  diseaseReports: DiseaseReport[];
  alerts: FarmAlert[];
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  t: Dictionary;
  isOnline: boolean;
  onQueueUpdated: () => void;
}

const CROP_STAGES: CropStage[] = [
  'germination',
  'vegetative',
  'flowering',
  'fruiting',
  'harvest_ready',
];

const SAMPLE_LEAF_PHOTOS: Array<{ label: string; src: string }> = [
  { label: 'Wheat Leaf Spots', src: '/src/assets/images/leaf_rust_wheat_1796379688975.jpg' },
  { label: 'Tomato Leaf Blight', src: '/src/assets/images/early_blight_tomato_1796379689439.jpg' },
  { label: 'Rice Leaf Blast', src: '/src/assets/images/rice_blast_leaf_1796379687893.jpg' },
];

export const FarmerDashboard: React.FC<FarmerDashboardProps> = ({
  profile,
  farms,
  sensors,
  readings,
  recommendations,
  diseaseReports,
  alerts,
  language,
  onLanguageChange,
  t,
  isOnline,
  onQueueUpdated,
}) => {
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [seeding, setSeeding] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [sendingCheck, setSendingCheck] = useState(false);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [showCheckForm, setShowCheckForm] = useState(false);
  const [showNewFarmForm, setShowNewFarmForm] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'info' | 'error'; text: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Field check form inputs
  const [moistureInput, setMoistureInput] = useState<number>(27);
  const [tempInput, setTempInput] = useState<number>(33);
  const [humidityInput, setHumidityInput] = useState<number>(48);
  const [nInput, setNInput] = useState<number>(30);
  const [pInput, setPInput] = useState<number>(35);
  const [kInput, setKInput] = useState<number>(70);

  // New farm inputs
  const [newFarmName, setNewFarmName] = useState('');
  const [newCropType, setNewCropType] = useState('Wheat');
  const [newRegion, setNewRegion] = useState(profile.region || 'Nashik District');
  const [newArea, setNewArea] = useState('2.5');

  const activeFarm = useMemo(() => {
    if (farms.length === 0) return null;
    return farms.find((f) => f.farmId === selectedFarmId) || farms[0];
  }, [farms, selectedFarmId]);

  const farmSensors = useMemo(
    () => (activeFarm ? sensors.filter((s) => s.farmId === activeFarm.farmId) : []),
    [sensors, activeFarm]
  );

  const latestReading = useMemo(
    () => (activeFarm ? readings.find((r) => r.farmId === activeFarm.farmId) || null : null),
    [readings, activeFarm]
  );

  const farmRecommendations = useMemo(
    () => (activeFarm ? recommendations.filter((r) => r.farmId === activeFarm.farmId) : []),
    [recommendations, activeFarm]
  );

  const latestRec = useMemo(() => {
    const langMatch = farmRecommendations.find((r) => r.language === language);
    return langMatch || farmRecommendations[0] || null;
  }, [farmRecommendations, language]);

  const farmDiseaseReports = useMemo(
    () => (activeFarm ? diseaseReports.filter((d) => d.farmId === activeFarm.farmId) : []),
    [diseaseReports, activeFarm]
  );

  const openFarmAlerts = useMemo(
    () => (activeFarm ? alerts.filter((a) => a.farmId === activeFarm.farmId && !a.resolved) : []),
    [alerts, activeFarm]
  );

  async function handleSeed() {
    setSeeding(true);
    setFeedbackMessage(null);
    try {
      await seedDemoEnvironment(profile);
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.errorRetry,
      });
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreateFarm(e: React.FormEvent) {
    e.preventDefault();
    if (!newFarmName.trim() || !newCropType.trim()) return;
    setFeedbackMessage(null);
    try {
      const created = await createFarmRecord({
        name: newFarmName,
        ownerUid: profile.uid,
        ownerName: profile.displayName,
        region: newRegion,
        cropType: newCropType,
        cropStage: 'vegetative',
        areaHectares: Number(newArea) || 1,
      });
      await createSensorNode({
        farmId: created.farmId,
        ownerUid: profile.uid,
        label: `${created.name} Sensor 1`,
        region: created.region,
      });
      setSelectedFarmId(created.farmId);
      setShowNewFarmForm(false);
      setNewFarmName('');
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.errorRetry,
      });
    }
  }

  async function handleTranslateAdvice() {
    if (!activeFarm || !latestReading) return;
    setTranslating(true);
    setFeedbackMessage(null);
    try {
      await regenerateRecommendationInLanguage(activeFarm, latestReading, language);
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.errorRetry,
      });
    } finally {
      setTranslating(false);
    }
  }

  async function handleSendFieldCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!activeFarm) return;
    setSendingCheck(true);
    setFeedbackMessage(null);

    const sensorId = farmSensors[0]?.sensorId || `sns_${activeFarm.farmId.slice(0, 12)}`;

    try {
      const outcome = await submitSensorTelemetry(
        {
          farmId: activeFarm.farmId,
          sensorId,
          ownerUid: activeFarm.ownerUid,
          region: activeFarm.region,
          cropType: activeFarm.cropType,
          cropStage: activeFarm.cropStage,
          soilMoisture: moistureInput,
          temperature: tempInput,
          humidity: humidityInput,
          nitrogen: nInput,
          phosphorus: pInput,
          potassium: kInput,
          language,
        },
        activeFarm
      );

      if (outcome.status === 'queued') {
        onQueueUpdated();
        setFeedbackMessage({ type: 'info', text: t.queuedOfflineMessage });
      } else {
        setShowCheckForm(false);
      }
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.errorRetry,
      });
    } finally {
      setSendingCheck(false);
    }
  }

  async function analyzeCropImage(source: File | string) {
    if (!activeFarm) return;
    setAnalyzingPhoto(true);
    setFeedbackMessage(null);

    try {
      const imageDataUrl = await compressImageSourceToDataUrl(source);
      const outcome = await submitDiseasePhotoAnalysis(
        {
          farmId: activeFarm.farmId,
          ownerUid: activeFarm.ownerUid,
          region: activeFarm.region,
          cropType: activeFarm.cropType,
          cropStage: activeFarm.cropStage,
          imageDataUrl,
          language,
          latestSensorSnapshot: latestReading
            ? {
                readingId: latestReading.readingId,
                soilMoisture: latestReading.soilMoisture,
                temperature: latestReading.temperature,
                humidity: latestReading.humidity,
                nitrogen: latestReading.nitrogen,
                phosphorus: latestReading.phosphorus,
                potassium: latestReading.potassium,
              }
            : undefined,
        },
        activeFarm
      );

      if (outcome.status === 'queued') {
        onQueueUpdated();
        setFeedbackMessage({ type: 'info', text: t.queuedPhotoMessage });
      }
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.errorRetry,
      });
    } finally {
      setAnalyzingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  function nutrientStatusText(val: number, low: number, high: number): { label: string; tone: string } {
    if (val < low) return { label: 'Low', tone: 'text-amber-700' };
    if (val > high) return { label: 'High', tone: 'text-slate-700' };
    return { label: 'Good', tone: 'text-green-700' };
  }

  if (farms.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-green-700 mb-3">
            <Sprout className="w-6 h-6" />
            <h1 className="text-2xl font-semibold text-slate-900">{t.farmerDashboard}</h1>
          </div>
          <p className="text-slate-600 text-base leading-relaxed max-w-xl">
            Register your first field plot or load sample sensor and crop photo data to see live crop health and plain-language advice.
          </p>

          {feedbackMessage && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {feedbackMessage.text}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="min-h-[44px] px-5 py-2.5 bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {seeding ? t.seedingData : t.seedDemoData}
            </button>
            <button
              type="button"
              onClick={() => setShowNewFarmForm((v) => !v)}
              className="min-h-[44px] px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.createMyFarm}
            </button>
          </div>

          {showNewFarmForm && (
            <form
              onSubmit={handleCreateFarm}
              className="mt-6 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">{t.farmNameLabel}</label>
                <input
                  type="text"
                  required
                  value={newFarmName}
                  onChange={(e) => setNewFarmName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">{t.cropTypeLabel}</label>
                <input
                  type="text"
                  required
                  value={newCropType}
                  onChange={(e) => setNewCropType(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">{t.regionLabel}</label>
                <input
                  type="text"
                  required
                  value={newRegion}
                  onChange={(e) => setNewRegion(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">{t.areaLabel}</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={newArea}
                  onChange={(e) => setNewArea(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-700"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2.5 bg-green-700 hover:bg-green-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                >
                  {t.saveFarm}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Farm Selector & Language Toolbar */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span>{activeFarm?.region}</span>
            <span aria-hidden="true">·</span>
            <span>{activeFarm?.cropType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeFarm?.areaHectares} {t.hectaresUnit}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
              {activeFarm?.name}
            </h1>
            {farms.length > 1 && (
              <select
                aria-label={t.myFarms}
                value={activeFarm?.farmId || ''}
                onChange={(e) => setSelectedFarmId(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-green-700"
              >
                {farms.map((farm) => (
                  <option key={farm.farmId} value={farm.farmId}>
                    {farm.name} ({farm.cropType})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Language & Stage Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Language">
            <Languages className="w-4 h-4 text-slate-500 ml-2 mr-1" />
            {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLanguageChange(code)}
                className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === code
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {LANGUAGE_LABELS[code].nativeName}
              </button>
            ))}
          </div>

          {activeFarm && (
            <select
              aria-label="Growth stage"
              value={activeFarm.cropStage}
              onChange={(e) => updateFarmCropStage(activeFarm.farmId, e.target.value as CropStage)}
              className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-green-700"
            >
              {CROP_STAGES.map((st) => (
                <option key={st} value={st}>
                  {t.cropStageLabels[st]}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {feedbackMessage && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-start justify-between gap-4 ${
            feedbackMessage.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-3">
            {feedbackMessage.type === 'error' ? (
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <WifiOff className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <p className="leading-relaxed">{feedbackMessage.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-xs font-medium underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Primary Actionable Advice Card (Focal Anchor) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <p className="text-sm font-medium text-slate-500">{t.todayAdvice}</p>
            {latestRec && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>
                  {t.timingLabel}: <strong className="text-slate-800 font-medium">{latestRec.timingWindow}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>{LANGUAGE_LABELS[latestRec.language]?.nativeName || latestRec.language}</span>
                {latestRec.diseaseReportId && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t.mergedSensorBadge}</span>
                  </>
                )}
                {latestReading && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-medium ${
                        latestReading.urgencyLevel === 'critical'
                          ? 'text-red-700'
                          : latestReading.urgencyLevel === 'watch'
                          ? 'text-amber-700'
                          : 'text-green-700'
                      }`}
                    >
                      {t.urgencyLabels[latestReading.urgencyLevel]}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {latestReading && (
              <button
                type="button"
                onClick={handleTranslateAdvice}
                disabled={translating || !isOnline}
                className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${translating ? 'animate-spin' : ''}`} />
                {translating ? t.translating : t.translateAdvice}
              </button>
            )}
            {latestRec && (
              <button
                type="button"
                onClick={() => acknowledgeRecommendation(latestRec.recId, !latestRec.acknowledged)}
                className={`min-h-[44px] px-5 py-2 text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  latestRec.acknowledged
                    ? 'bg-slate-100 text-slate-700 border border-slate-300'
                    : 'bg-green-700 hover:bg-green-800 text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {latestRec.acknowledged ? t.doneLabel : t.markDone}
              </button>
            )}
          </div>
        </div>

        {latestRec ? (
          <div className="mt-6 space-y-6">
            <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 leading-snug text-balance">
              {latestRec.headline}
            </h2>

            <ol className="space-y-3">
              {latestRec.actionSteps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-3 text-base text-slate-800 leading-relaxed">
                  <span className="w-7 h-7 rounded-md bg-slate-100 text-slate-800 font-mono text-sm font-semibold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="pt-4 border-t border-slate-100 text-sm text-slate-600 leading-relaxed">
              <span className="font-medium text-slate-800">{t.whyItMattersLabel}: </span>
              {latestRec.whyItMatters}
            </div>
          </div>
        ) : (
          <div className="py-8 text-slate-600 text-base">{t.noAdviceYet}</div>
        )}
      </section>

      {/* Crop Health Metrics Grid */}
      <section aria-label={t.cropStatus}>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <h2 className="text-lg font-semibold text-slate-900">{t.cropStatus}</h2>
          <button
            type="button"
            onClick={() => setShowCheckForm((v) => !v)}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {t.sendFieldCheck}
          </button>
        </div>

        {showCheckForm && (
          <form
            onSubmit={handleSendFieldCheck}
            className="mb-6 bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-2 sm:grid-cols-3 gap-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.soilMoisture} (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={moistureInput}
                onChange={(e) => setMoistureInput(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.temperature} (°C)
              </label>
              <input
                type="number"
                min="-20"
                max="60"
                step="0.5"
                value={tempInput}
                onChange={(e) => setTempInput(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.airHumidity} (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={humidityInput}
                onChange={(e) => setHumidityInput(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.nitrogen}</label>
              <input
                type="number"
                min="0"
                max="500"
                value={nInput}
                onChange={(e) => setNInput(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.phosphorus}</label>
              <input
                type="number"
                min="0"
                max="500"
                value={pInput}
                onChange={(e) => setPInput(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.potassium}</label>
              <input
                type="number"
                min="0"
                max="500"
                value={kInput}
                onChange={(e) => setKInput(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
              />
            </div>
            <div className="col-span-2 sm:col-span-3 flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={sendingCheck}
                className="min-h-[44px] px-5 py-2.5 bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                {sendingCheck ? t.sendingReading : t.sendFieldCheck}
              </button>
              <button
                type="button"
                onClick={() => setShowCheckForm(false)}
                className="min-h-[44px] px-4 py-2 text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {latestReading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-500 text-sm">
                <span>{t.soilMoisture}</span>
                <Droplets className="w-4 h-4 text-slate-400" />
              </div>
              <div className="mt-3 text-3xl font-semibold font-mono tabular-nums text-slate-900">
                {latestReading.soilMoisture}%
              </div>
              <p
                className={`mt-2 text-sm font-medium ${
                  latestReading.moistureStatus === 'low'
                    ? 'text-red-700'
                    : latestReading.moistureStatus === 'high'
                    ? 'text-amber-700'
                    : 'text-green-700'
                }`}
              >
                {t.moistureLabels[latestReading.moistureStatus]}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-500 text-sm">
                <span>{t.temperature}</span>
                <Thermometer className="w-4 h-4 text-slate-400" />
              </div>
              <div className="mt-3 text-3xl font-semibold font-mono tabular-nums text-slate-900">
                {latestReading.temperature}°C
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {latestReading.temperature > 36 ? 'Warm heat stress' : 'Normal field warmth'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-500 text-sm">
                <span>{t.airHumidity}</span>
                <Wind className="w-4 h-4 text-slate-400" />
              </div>
              <div className="mt-3 text-3xl font-semibold font-mono tabular-nums text-slate-900">
                {latestReading.humidity}%
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {latestReading.humidity > 82 ? 'Damp air (watch leaves)' : 'Steady air'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-sm text-slate-500">{t.soilNutrients}</div>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">N</span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      nutrientStatusText(latestReading.nitrogen, 35, 140).tone
                    }`}
                  >
                    {latestReading.nitrogen} · {nutrientStatusText(latestReading.nitrogen, 35, 140).label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">P</span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      nutrientStatusText(latestReading.phosphorus, 20, 80).tone
                    }`}
                  >
                    {latestReading.phosphorus} · {nutrientStatusText(latestReading.phosphorus, 20, 80).label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">K</span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      nutrientStatusText(latestReading.potassium, 40, 180).tone
                    }`}
                  >
                    {latestReading.potassium} · {nutrientStatusText(latestReading.potassium, 40, 180).label}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
            No sensor readings received yet for this plot.
          </div>
        )}
      </section>

      {/* Crop Photo & Disease Detection Section */}
      <section aria-label={t.diseaseSectionTitle} className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{t.diseaseSectionTitle}</h2>
            <p className="mt-1 text-sm text-slate-600">{t.diseaseSectionSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) analyzeCropImage(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={analyzingPhoto}
              className="min-h-[44px] px-5 py-2.5 bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              {analyzingPhoto ? t.analyzingPhoto : t.uploadLeafPhoto}
            </button>
          </div>
        </div>

        {/* Quick Sample Leaf Buttons for Immediate Testing */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 mr-1">{t.useSampleLeaf}:</span>
          {SAMPLE_LEAF_PHOTOS.map((sample) => (
            <button
              key={sample.src}
              type="button"
              disabled={analyzingPhoto}
              onClick={() => analyzeCropImage(sample.src)}
              className="min-h-[38px] px-3 py-1.5 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {sample.label}
            </button>
          ))}
        </div>

        {farmDiseaseReports.length === 0 ? (
          <p className="text-sm text-slate-600">{t.noDiseaseReports}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {farmDiseaseReports.map((report) => (
              <div
                key={report.reportId}
                className="py-5 first:pt-0 last:pb-0 flex flex-col sm:flex-row gap-5 items-start"
              >
                <div className="w-full sm:w-44 aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                  <img
                    src={report.imageUrl}
                    alt={`${report.diseaseName} on ${report.cropType}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.currentTarget.style.display = 'none');
                    }}
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Leaf className="w-4 h-4 text-green-700 shrink-0" />
                      <h3 className="text-base font-semibold text-slate-900">{report.diseaseName}</h3>
                    </div>
                    {!report.resolved ? (
                      <button
                        type="button"
                        onClick={() => resolveDiseaseReportRecord(report.reportId)}
                        className="min-h-[36px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        {t.resolveAlert}
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-green-700">{t.doneLabel}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-medium ${
                        report.severity === 'high'
                          ? 'text-red-700'
                          : report.severity === 'medium'
                          ? 'text-amber-700'
                          : 'text-green-700'
                      }`}
                    >
                      {t.severityLabels[report.severity]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {t.confidenceLabel}: {report.confidence}%
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.affectedAreaLabel}: {report.affectedArea}
                    </span>
                    {report.mergedWithSensor && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{t.mergedSensorBadge}</span>
                      </>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{report.plainExplanation}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Alerts Section */}
      <section aria-label={t.activeAlerts} className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">{t.activeAlerts}</h2>
        {openFarmAlerts.length === 0 ? (
          <p className="text-sm text-slate-600">{t.noAlerts}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {openFarmAlerts.map((alert) => (
              <div
                key={alert.alertId}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        alert.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    />
                    <span className="font-medium text-slate-900 text-base">{alert.title}</span>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">{alert.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => resolveAlertRecord(alert.alertId)}
                  className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-lg shrink-0 cursor-pointer"
                >
                  {t.resolveAlert}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
