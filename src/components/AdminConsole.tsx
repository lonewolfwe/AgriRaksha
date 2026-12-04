import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Leaf,
  Plus,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';
import type { Dictionary } from '../i18n/translations.ts';
import {
  createFarmRecord,
  createSensorNode,
  persistIngestedResultToFirestore,
  reassignSensorToFarm,
  resolveAlertRecord,
  resolveDiseaseReportRecord,
  seedDemoEnvironment,
  submitSensorTelemetry,
  toggleSensorStatus,
  updateUserRoleAndRegion,
  type IngestApiResponse,
} from '../lib/agriService.ts';
import { postWithRetry } from '../lib/offlineQueue.ts';
import type {
  CropStage,
  DiseaseReport,
  Farm,
  FarmAlert,
  Sensor,
  SensorReading,
  SensorStatus,
  SupportedLanguage,
  UserProfile,
  UserRole,
} from '../types/agri.ts';

interface AdminConsoleProps {
  profile: UserProfile;
  users: UserProfile[];
  farms: Farm[];
  sensors: Sensor[];
  readings: SensorReading[];
  diseaseReports: DiseaseReport[];
  alerts: FarmAlert[];
  t: Dictionary;
}

type AdminTab = 'overview' | 'outbreaks' | 'farmers' | 'sensors' | 'pipeline';

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  profile,
  users,
  farms,
  sensors,
  readings,
  diseaseReports,
  alerts,
  t,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [seeding, setSeeding] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Add Farm state
  const [newFarmName, setNewFarmName] = useState('');
  const [newFarmOwnerUid, setNewFarmOwnerUid] = useState(profile.uid);
  const [newFarmRegion, setNewFarmRegion] = useState('Pune Basin');
  const [newFarmCrop, setNewFarmCrop] = useState('Rice');
  const [newFarmStage, setNewFarmStage] = useState<CropStage>('vegetative');
  const [newFarmArea, setNewFarmArea] = useState('4.0');

  // Add Sensor state
  const [newSensorLabel, setNewSensorLabel] = useState('');
  const [newSensorFarmId, setNewSensorFarmId] = useState('');

  // Webhook Pipeline tester state
  const [pipeFarmId, setPipeFarmId] = useState('');
  const [pipeMoisture, setPipeMoisture] = useState(22);
  const [pipeTemp, setPipeTemp] = useState(37);
  const [pipeHumidity, setPipeHumidity] = useState(40);
  const [pipeN, setPipeN] = useState(26);
  const [pipeP, setPipeP] = useState(34);
  const [pipeK, setPipeK] = useState(72);
  const [pipeLanguage, setPipeLanguage] = useState<SupportedLanguage>('hi');
  const [pipeRunning, setPipeRunning] = useState(false);
  const [pipeResult, setPipeResult] = useState<IngestApiResponse | null>(null);
  const [inboxItems, setInboxItems] = useState<IngestApiResponse[]>([]);

  const regions = useMemo(() => {
    const set = new Set(farms.map((f) => f.region));
    return ['all', ...Array.from(set)];
  }, [farms]);

  const filteredReadings = useMemo(() => {
    if (regionFilter === 'all') return readings;
    return readings.filter((r) => r.region === regionFilter);
  }, [readings, regionFilter]);

  const filteredDiseaseReports = useMemo(() => {
    if (regionFilter === 'all') return diseaseReports;
    return diseaseReports.filter((d) => d.region === regionFilter);
  }, [diseaseReports, regionFilter]);

  const outbreakClusters = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        diseaseName: string;
        region: string;
        cropType: string;
        totalCases: number;
        openCases: number;
        farmIds: Set<string>;
        maxSeverity: 'low' | 'medium' | 'high';
        avgConfidence: number;
      }
    >();

    const rank = { low: 1, medium: 2, high: 3 };

    for (const d of diseaseReports) {
      const key = `${d.region}__${d.diseaseName}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          diseaseName: d.diseaseName,
          region: d.region,
          cropType: d.cropType,
          totalCases: 1,
          openCases: d.resolved ? 0 : 1,
          farmIds: new Set([d.farmId]),
          maxSeverity: d.severity,
          avgConfidence: d.confidence,
        });
      } else {
        existing.avgConfidence = Math.round(
          (existing.avgConfidence * existing.totalCases + d.confidence) / (existing.totalCases + 1)
        );
        existing.totalCases += 1;
        if (!d.resolved) existing.openCases += 1;
        existing.farmIds.add(d.farmId);
        if (rank[d.severity] > rank[existing.maxSeverity]) {
          existing.maxSeverity = d.severity;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.openCases - a.openCases || b.totalCases - a.totalCases);
  }, [diseaseReports]);

  const openAlerts = useMemo(() => alerts.filter((a) => !a.resolved), [alerts]);

  const farmById = useMemo(() => {
    const map = new Map<string, Farm>();
    farms.forEach((f) => map.set(f.farmId, f));
    return map;
  }, [farms]);

  useEffect(() => {
    if (!newSensorFarmId && farms.length > 0) {
      setNewSensorFarmId(farms[0].farmId);
    }
    if (!pipeFarmId && farms.length > 0) {
      setPipeFarmId(farms[0].farmId);
    }
  }, [farms, newSensorFarmId, pipeFarmId]);

  async function refreshWebhookInbox() {
    try {
      const res = await fetch('/api/iot/inbox');
      if (res.ok) {
        const json = (await res.json()) as { items: IngestApiResponse[] };
        setInboxItems(json.items || []);
      }
    } catch {
      // ignore transient poll errors
    }
  }

  useEffect(() => {
    if (activeTab === 'pipeline') {
      refreshWebhookInbox();
    }
  }, [activeTab]);

  async function handleSeedAll() {
    setSeeding(true);
    setAdminError(null);
    try {
      await seedDemoEnvironment(profile);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to load sample regional data.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreateFarm(e: React.FormEvent) {
    e.preventDefault();
    if (!newFarmName.trim()) return;
    setAdminError(null);
    const owner = users.find((u) => u.uid === newFarmOwnerUid) || profile;
    try {
      await createFarmRecord({
        name: newFarmName,
        ownerUid: owner.uid,
        ownerName: owner.displayName,
        region: newFarmRegion,
        cropType: newFarmCrop,
        cropStage: newFarmStage,
        areaHectares: Number(newFarmArea) || 2,
      });
      setNewFarmName('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to register farm.');
    }
  }

  async function handleCreateSensor(e: React.FormEvent) {
    e.preventDefault();
    const targetFarm = farmById.get(newSensorFarmId);
    if (!targetFarm || !newSensorLabel.trim()) return;
    setAdminError(null);
    try {
      await createSensorNode({
        farmId: targetFarm.farmId,
        ownerUid: targetFarm.ownerUid,
        label: newSensorLabel,
        region: targetFarm.region,
      });
      setNewSensorLabel('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to create sensor.');
    }
  }

  async function handleRunPipeline(e: React.FormEvent) {
    e.preventDefault();
    const targetFarm = farmById.get(pipeFarmId);
    if (!targetFarm) return;
    setPipeRunning(true);
    setAdminError(null);

    const farmSensor = sensors.find((s) => s.farmId === targetFarm.farmId);
    const sensorId = farmSensor?.sensorId || `sns_${targetFarm.farmId.slice(0, 12)}`;

    try {
      const outcome = await submitSensorTelemetry(
        {
          farmId: targetFarm.farmId,
          sensorId,
          ownerUid: targetFarm.ownerUid,
          region: targetFarm.region,
          cropType: targetFarm.cropType,
          cropStage: targetFarm.cropStage,
          soilMoisture: pipeMoisture,
          temperature: pipeTemp,
          humidity: pipeHumidity,
          nitrogen: pipeN,
          phosphorus: pipeP,
          potassium: pipeK,
          language: pipeLanguage,
        },
        targetFarm
      );

      if (outcome.status === 'synced') {
        setPipeResult(outcome.result);
      }
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Pipeline execution failed.');
    } finally {
      setPipeRunning(false);
    }
  }

  async function handleClaimInboxItem(item: IngestApiResponse) {
    const farm = farmById.get(item.payload.farmId) || farms[0];
    if (!farm) return;
    try {
      await persistIngestedResultToFirestore(item, farm);
      await postWithRetry('/api/iot/inbox/ack', { eventId: item.eventId });
      await refreshWebhookInbox();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to sync webhook item.');
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header & Seed Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">{t.adminConsole}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Regional crop telemetry, disease outbreak tracking, farmer role governance, and sensor mapping.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSeedAll}
          disabled={seeding}
          className="min-h-[40px] px-4 py-2 bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${seeding ? 'animate-spin' : ''}`} />
          {seeding ? t.seedingData : t.seedDemoData}
        </button>
      </div>

      {adminError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center justify-between gap-4">
          <span>{adminError}</span>
          <button
            type="button"
            onClick={() => setAdminError(null)}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm text-slate-500">{t.totalFarms}</div>
          <div className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {farms.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm text-slate-500">{t.activeSensors}</div>
          <div className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {sensors.filter((s) => s.status === 'active').length}
            <span className="text-sm font-normal text-slate-400"> / {sensors.length}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm text-slate-500">{t.diseaseCases}</div>
          <div className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {diseaseReports.filter((d) => !d.resolved).length}
            <span className="text-sm font-normal text-slate-400"> / {diseaseReports.length}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm text-slate-500">{t.openAlerts}</div>
          <div
            className={`mt-2 text-3xl font-semibold font-mono tabular-nums ${
              openAlerts.length > 0 ? 'text-red-700' : 'text-green-700'
            }`}
          >
            {openAlerts.length}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            { id: 'overview', label: t.overviewTab, icon: Activity },
            { id: 'outbreaks', label: t.outbreaksTab, icon: Leaf },
            { id: 'farmers', label: t.farmersTab, icon: Users },
            { id: 'sensors', label: t.sensorsTab, icon: Cpu },
            { id: 'pipeline', label: t.pipelineTab, icon: Send },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Regional Telemetry & Alerts */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-base font-semibold text-slate-900">{t.overviewTab}</h2>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500">Region:</label>
                <select
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                  className="min-h-[36px] px-3 py-1 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {regions.map((r) => (
                    <option key={r} value={r}>
                      {r === 'all' ? 'All Regions' : r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredReadings.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                No telemetry readings yet. Use &ldquo;{t.seedDemoData}&rdquo; or test the IoT pipeline.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                      <th className="py-3 px-4">Region</th>
                      <th className="py-3 px-4">Farm</th>
                      <th className="py-3 px-4">Crop & Stage</th>
                      <th className="py-3 px-4 text-right">Moisture</th>
                      <th className="py-3 px-4 text-right">Temp</th>
                      <th className="py-3 px-4 text-right">N-P-K</th>
                      <th className="py-3 px-4">Risk Flags</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredReadings.slice(0, 25).map((r) => {
                      const farm = farmById.get(r.farmId);
                      return (
                        <tr key={r.readingId} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-4 text-slate-700">{r.region}</td>
                          <td className="py-3 px-4 font-medium text-slate-900">
                            {farm?.name || r.farmId}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {r.cropType} · {r.cropStage}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                            {r.soilMoisture}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                            {r.temperature}°C
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {r.nitrogen}/{r.phosphorus}/{r.potassium}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {r.riskFlags.length > 0 ? r.riskFlags.join(' · ') : 'None'}
                          </td>
                          <td className="py-3 px-4 text-xs font-medium">
                            <span
                              className={
                                r.urgencyLevel === 'critical'
                                  ? 'text-red-700'
                                  : r.urgencyLevel === 'watch'
                                  ? 'text-amber-700'
                                  : 'text-green-700'
                              }
                            >
                              {r.urgencyLevel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {openAlerts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900 mb-4">{t.openAlerts}</h3>
              <div className="divide-y divide-slate-100">
                {openAlerts.map((a) => (
                  <div key={a.alertId} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                        <AlertTriangle
                          className={`w-4 h-4 ${
                            a.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                          }`}
                        />
                        <span>{a.title}</span>
                        <span className="text-xs font-normal text-slate-500">· {a.region}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{a.message}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => resolveAlertRecord(a.alertId)}
                      className="min-h-[36px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      {t.resolveAlert}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Regional Disease Outbreak Patterns */}
      {activeTab === 'outbreaks' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-base font-semibold text-slate-900">{t.outbreakPatternsTitle}</h2>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="min-h-[36px] px-3 py-1 border border-slate-300 rounded-lg text-sm bg-white"
              >
                {regions.map((r) => (
                  <option key={r} value={r}>
                    {r === 'all' ? 'All Regions' : r}
                  </option>
                ))}
              </select>
            </div>

            {outbreakClusters.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                No crop disease reports recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                      <th className="py-3 px-4">Region</th>
                      <th className="py-3 px-4">Disease</th>
                      <th className="py-3 px-4">Crop</th>
                      <th className="py-3 px-4 text-right">Farms Affected</th>
                      <th className="py-3 px-4 text-right">Open Cases</th>
                      <th className="py-3 px-4 text-right">Avg Match</th>
                      <th className="py-3 px-4">Peak Severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {outbreakClusters.map((c) => (
                      <tr key={c.key} className="hover:bg-slate-50">
                        <td className="py-3 px-4 text-slate-700">{c.region}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">{c.diseaseName}</td>
                        <td className="py-3 px-4 text-slate-600">{c.cropType}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {c.farmIds.size}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {c.openCases} / {c.totalCases}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {c.avgConfidence}%
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          <span
                            className={
                              c.maxSeverity === 'high'
                                ? 'text-red-700'
                                : c.maxSeverity === 'medium'
                                ? 'text-amber-700'
                                : 'text-green-700'
                            }
                          >
                            {c.maxSeverity}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-4">
              Field Photo Reports ({filteredDiseaseReports.length})
            </h3>
            {filteredDiseaseReports.length === 0 ? (
              <p className="text-sm text-slate-500">No disease photo submissions in this region.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredDiseaseReports.map((report) => {
                  const farm = farmById.get(report.farmId);
                  return (
                    <div
                      key={report.reportId}
                      className="border border-slate-200 rounded-xl p-4 flex gap-4 items-start"
                    >
                      <div className="w-28 aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 shrink-0">
                        <img
                          src={report.imageUrl}
                          alt={report.diseaseName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {report.diseaseName}
                          </span>
                          {!report.resolved && (
                            <button
                              type="button"
                              onClick={() => resolveDiseaseReportRecord(report.reportId)}
                              className="text-xs font-medium text-slate-700 border border-slate-300 px-2.5 py-1 rounded-md hover:bg-slate-50 cursor-pointer shrink-0"
                            >
                              {t.resolveAlert}
                            </button>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {farm?.name || report.farmId} · {report.region} · {report.confidence}%
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">{report.plainExplanation}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Farmer Accounts & Farm Registration */}
      {activeTab === 'farmers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">{t.farmerAccounts}</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Region</th>
                    <th className="py-3 px-4">Language</th>
                    <th className="py-3 px-4">{t.changeRole}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900">{u.displayName}</td>
                      <td className="py-3 px-4 text-slate-600">{u.region}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {u.preferredLanguage}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Role for ${u.displayName}`}
                          value={u.role}
                          onChange={(e) =>
                            updateUserRoleAndRegion(u.uid, e.target.value as UserRole, u.region)
                          }
                          className="min-h-[34px] px-2.5 py-1 border border-slate-300 rounded-md text-xs bg-white"
                        >
                          <option value="farmer">farmer</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleCreateFarm}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
          >
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4" />
              Register Farm Plot
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Plot Name</label>
              <input
                type="text"
                required
                value={newFarmName}
                onChange={(e) => setNewFarmName(e.target.value)}
                placeholder="e.g., Green Terrace Plot"
                className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner Account</label>
              <select
                value={newFarmOwnerUid}
                onChange={(e) => setNewFarmOwnerUid(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
              >
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Region</label>
                <input
                  type="text"
                  required
                  value={newFarmRegion}
                  onChange={(e) => setNewFarmRegion(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Crop</label>
                <input
                  type="text"
                  required
                  value={newFarmCrop}
                  onChange={(e) => setNewFarmCrop(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stage</label>
                <select
                  value={newFarmStage}
                  onChange={(e) => setNewFarmStage(e.target.value as CropStage)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="germination">germination</option>
                  <option value="vegetative">vegetative</option>
                  <option value="flowering">flowering</option>
                  <option value="fruiting">fruiting</option>
                  <option value="harvest_ready">harvest_ready</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Hectares</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={newFarmArea}
                  onChange={(e) => setNewFarmArea(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] px-4 py-2 bg-green-700 hover:bg-green-800 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              {t.saveFarm}
            </button>
          </form>
        </div>
      )}

      {/* Tab 4: Sensor-to-Farm Mappings */}
      {activeTab === 'sensors' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">{t.sensorMappings}</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-3 px-4">Sensor</th>
                    <th className="py-3 px-4">Battery</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">{t.reassignFarm}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sensors.map((s) => (
                    <tr key={s.sensorId} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{s.label}</div>
                        <div className="font-mono text-xs text-slate-500">{s.sensorId}</div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {s.batteryPct}%
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Status for ${s.label}`}
                          value={s.status}
                          onChange={(e) =>
                            toggleSensorStatus(s.sensorId, e.target.value as SensorStatus)
                          }
                          className="min-h-[34px] px-2.5 py-1 border border-slate-300 rounded-md text-xs bg-white"
                        >
                          <option value="active">active</option>
                          <option value="maintenance">maintenance</option>
                          <option value="offline">offline</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Assigned farm for ${s.label}`}
                          value={s.farmId}
                          onChange={(e) => {
                            const target = farmById.get(e.target.value);
                            if (target) reassignSensorToFarm(s.sensorId, target);
                          }}
                          className="min-h-[34px] px-2.5 py-1 border border-slate-300 rounded-md text-xs bg-white max-w-[200px]"
                        >
                          {farms.map((f) => (
                            <option key={f.farmId} value={f.farmId}>
                              {f.name} ({f.region})
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleCreateSensor}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
          >
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4" />
              Add IoT Sensor Probe
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sensor Label</label>
              <input
                type="text"
                required
                value={newSensorLabel}
                onChange={(e) => setNewSensorLabel(e.target.value)}
                placeholder="e.g., South Drip Probe B4"
                className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Map to Farm</label>
              <select
                value={newSensorFarmId}
                onChange={(e) => setNewSensorFarmId(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
              >
                {farms.map((f) => (
                  <option key={f.farmId} value={f.farmId}>
                    {f.name} ({f.region})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={farms.length === 0}
              className="w-full min-h-[42px] px-4 py-2 bg-green-700 hover:bg-green-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              Register & Map Sensor
            </button>
          </form>
        </div>
      )}

      {/* Tab 5: IoT Ingestion Pipeline & Webhook Inspector */}
      {activeTab === 'pipeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleRunPipeline}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">{t.webhookSimulatorTitle}</h2>
            <p className="text-xs text-slate-500">
              Sends raw telemetry to <span className="font-mono">POST /api/iot/ingest</span>, transforms it into structured agronomic context, generates plain-language multilingual advice, and writes to Firestore.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Farm</label>
                <select
                  value={pipeFarmId}
                  onChange={(e) => setPipeFarmId(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {farms.map((f) => (
                    <option key={f.farmId} value={f.farmId}>
                      {f.name} ({f.cropType})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Output Language</label>
                <select
                  value={pipeLanguage}
                  onChange={(e) => setPipeLanguage(e.target.value as SupportedLanguage)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="en">English (en)</option>
                  <option value="hi">Hindi (hi)</option>
                  <option value="mr">Marathi (mr)</option>
                  <option value="es">Spanish (es)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Moisture (%)</label>
                <input
                  type="number"
                  value={pipeMoisture}
                  onChange={(e) => setPipeMoisture(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Temp (°C)</label>
                <input
                  type="number"
                  value={pipeTemp}
                  onChange={(e) => setPipeTemp(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Humidity (%)</label>
                <input
                  type="number"
                  value={pipeHumidity}
                  onChange={(e) => setPipeHumidity(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nitrogen</label>
                <input
                  type="number"
                  value={pipeN}
                  onChange={(e) => setPipeN(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phosphorus</label>
                <input
                  type="number"
                  value={pipeP}
                  onChange={(e) => setPipeP(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Potassium</label>
                <input
                  type="number"
                  value={pipeK}
                  onChange={(e) => setPipeK(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pipeRunning || farms.length === 0}
              className="min-h-[42px] px-5 py-2 bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              {pipeRunning ? 'Running pipeline...' : t.simulatePayload}
            </button>
          </form>

          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Transformed Agronomic Context & AI Output
              </h3>
              {pipeResult ? (
                <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-80">
                  {JSON.stringify(
                    {
                      agronomicContext: pipeResult.agronomicContext,
                      recommendation: pipeResult.recommendation,
                    },
                    null,
                    2
                  )}
                </pre>
              ) : (
                <p className="text-xs text-slate-500">
                  Run the pipeline on the left to inspect the structured agronomic transformation and LLM response.
                </p>
              )}
            </div>

            {inboxItems.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  External Webhook Inbox ({inboxItems.length})
                </h3>
                <div className="space-y-2">
                  {inboxItems.map((item) => (
                    <div
                      key={item.eventId}
                      className="p-3 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <span className="font-mono font-medium">{item.payload.sensorId}</span>
                        <span className="text-slate-500"> · {item.recommendation.headline}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleClaimInboxItem(item)}
                        className="px-3 py-1 bg-green-700 text-white rounded-md cursor-pointer shrink-0"
                      >
                        Save to Farm
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
