import type { CropStage, MoistureStatus, SupportedLanguage, UrgencyLevel } from '../types/agri.ts';

export const LANGUAGE_LABELS: Record<SupportedLanguage, { name: string; nativeName: string }> = {
  en: { name: 'English', nativeName: 'English' },
  hi: { name: 'Hindi', nativeName: 'हिन्दी' },
  mr: { name: 'Marathi', nativeName: 'मराठी' },
  es: { name: 'Spanish', nativeName: 'Español' },
};

export interface Dictionary {
  appName: string;
  signInTitle: string;
  signInSubtitle: string;
  signInWithGoogle: string;
  signingIn: string;
  signOut: string;
  farmerDashboard: string;
  adminConsole: string;
  previewFarmerView: string;
  returnToAdmin: string;
  offlineBanner: string;
  onlineSynced: string;
  queuedUpdatesCount: string;
  syncNow: string;
  retryingConnection: string;
  seedDemoData: string;
  seedingData: string;
  myFarms: string;
  cropStatus: string;
  soilMoisture: string;
  temperature: string;
  airHumidity: string;
  soilNutrients: string;
  nitrogen: string;
  phosphorus: string;
  potassium: string;
  todayAdvice: string;
  markDone: string;
  doneLabel: string;
  translateAdvice: string;
  translating: string;
  activeAlerts: string;
  resolveAlert: string;
  noAlerts: string;
  noAdviceYet: string;
  sendFieldCheck: string;
  sendingReading: string;
  queuedOfflineMessage: string;
  errorRetry: string;
  retryAction: string;
  hectaresUnit: string;
  timingLabel: string;
  whyItMattersLabel: string;
  moistureLabels: Record<MoistureStatus, string>;
  urgencyLabels: Record<UrgencyLevel, string>;
  cropStageLabels: Record<CropStage, string>;
  createMyFarm: string;
  farmNameLabel: string;
  cropTypeLabel: string;
  regionLabel: string;
  areaLabel: string;
  saveFarm: string;
  // Disease detection strings
  diseaseSectionTitle: string;
  diseaseSectionSubtitle: string;
  uploadLeafPhoto: string;
  analyzingPhoto: string;
  useSampleLeaf: string;
  confidenceLabel: string;
  affectedAreaLabel: string;
  mergedSensorBadge: string;
  noDiseaseReports: string;
  queuedPhotoMessage: string;
  severityLabels: Record<'low' | 'medium' | 'high', string>;
  // Admin strings
  overviewTab: string;
  farmersTab: string;
  sensorsTab: string;
  outbreaksTab: string;
  pipelineTab: string;
  totalFarms: string;
  activeSensors: string;
  openAlerts: string;
  totalReadings: string;
  diseaseCases: string;
  farmerAccounts: string;
  sensorMappings: string;
  reassignFarm: string;
  changeRole: string;
  webhookSimulatorTitle: string;
  simulatePayload: string;
  outbreakPatternsTitle: string;
}

export const TRANSLATIONS: Record<SupportedLanguage, Dictionary> = {
  en: {
    appName: 'AgriAdvisor',
    signInTitle: 'Practical crop care from your field sensors and leaf photos',
    signInSubtitle:
      'See soil moisture, nutrients, crop disease checks, and simple daily actions in your own language — even on slow rural connections.',
    signInWithGoogle: 'Sign in with Google',
    signingIn: 'Signing in...',
    signOut: 'Sign out',
    farmerDashboard: 'Farmer Dashboard',
    adminConsole: 'Admin Console',
    previewFarmerView: 'Farmer View',
    returnToAdmin: 'Admin View',
    offlineBanner: 'You are offline. Saved advice is shown below and queued checks or photos will sync automatically.',
    onlineSynced: 'Connected',
    queuedUpdatesCount: 'pending updates waiting to sync',
    syncNow: 'Sync now',
    retryingConnection: 'Retrying...',
    seedDemoData: 'Load Sample Farms, Sensors & Leaf Reports',
    seedingData: 'Loading sample data...',
    myFarms: 'My Fields',
    cropStatus: 'Current Field Health',
    soilMoisture: 'Soil Water',
    temperature: 'Field Heat',
    airHumidity: 'Air Dampness',
    soilNutrients: 'Soil Food (NPK)',
    nitrogen: 'Nitrogen (Leaf Growth)',
    phosphorus: 'Phosphorus (Roots)',
    potassium: 'Potassium (Grain/Fruit)',
    todayAdvice: 'What To Do Next',
    markDone: 'Mark as Done',
    doneLabel: 'Completed',
    translateAdvice: 'Refresh Advice in English',
    translating: 'Updating advice...',
    activeAlerts: 'Urgent Warnings',
    resolveAlert: 'Resolve',
    noAlerts: 'No urgent warnings right now. Your field looks steady.',
    noAdviceYet: 'No advice generated yet. Run a sensor check or upload a leaf photo to get plain-language steps.',
    sendFieldCheck: 'Check Field Now (Send Sensor Reading)',
    sendingReading: 'Checking field & preparing advice...',
    queuedOfflineMessage: 'Connection failed. Your submission was saved offline and will auto-send when signal returns.',
    errorRetry: 'Could not reach the advisory server.',
    retryAction: 'Try again',
    hectaresUnit: 'ha',
    timingLabel: 'When to act',
    whyItMattersLabel: 'Why this helps',
    moistureLabels: {
      low: 'Needs Water (Dry)',
      optimal: 'Good Moisture',
      high: 'Too Wet',
    },
    urgencyLabels: {
      normal: 'Healthy',
      watch: 'Needs Attention',
      critical: 'Act Soon',
    },
    cropStageLabels: {
      germination: 'Sprouting',
      vegetative: 'Leaf Growth',
      flowering: 'Flowering',
      fruiting: 'Pod / Grain Filling',
      harvest_ready: 'Ready for Harvest',
    },
    createMyFarm: 'Register My Field',
    farmNameLabel: 'Field Name',
    cropTypeLabel: 'Crop (e.g., Wheat, Rice, Tomato)',
    regionLabel: 'Village / District',
    areaLabel: 'Field Size (Hectares)',
    saveFarm: 'Save Field',
    diseaseSectionTitle: 'Leaf & Crop Photo Check',
    diseaseSectionSubtitle: 'Take or upload a clear photo of spots on a leaf. We combine it with your soil sensors.',
    uploadLeafPhoto: 'Upload or Take Leaf Photo',
    analyzingPhoto: 'Inspecting photo & soil sensors...',
    useSampleLeaf: 'Try Sample Leaf Photo',
    confidenceLabel: 'Match',
    affectedAreaLabel: 'Affected area',
    mergedSensorBadge: 'Combined with soil & humidity sensors',
    noDiseaseReports: 'No crop photo checks yet. Upload a leaf photo if you see spots, yellowing, or curl.',
    queuedPhotoMessage: 'Weak signal: photo compressed and saved offline. It will upload and analyze automatically when online.',
    severityLabels: {
      low: 'Mild',
      medium: 'Moderate',
      high: 'Severe',
    },
    overviewTab: 'Regional Telemetry',
    farmersTab: 'Farmer Accounts',
    sensorsTab: 'Sensor Mappings',
    outbreaksTab: 'Disease Outbreaks',
    pipelineTab: 'IoT Webhook Pipeline',
    totalFarms: 'Registered Farms',
    activeSensors: 'Active Sensors',
    openAlerts: 'Open Alerts',
    totalReadings: 'Telemetry Readings',
    diseaseCases: 'Disease Reports',
    farmerAccounts: 'Farmers & Roles',
    sensorMappings: 'Sensor-to-Farm Mapping',
    reassignFarm: 'Assign Farm',
    changeRole: 'Role',
    webhookSimulatorTitle: 'IoT Ingestion & Agronomic Pipeline Tester',
    simulatePayload: 'Run Ingestion Pipeline',
    outbreakPatternsTitle: 'Regional Crop Disease Outbreak Patterns',
  },
  hi: {
    appName: 'AgriAdvisor',
    signInTitle: 'खेत के सेंसर और पत्ते की फोटो से आसान खेती सलाह',
    signInSubtitle:
      'मिट्टी की नमी, खाद, फसल रोग की जाँच और आज करने वाले आसान काम अपनी भाषा में देखें — कम नेटवर्क में भी।',
    signInWithGoogle: 'Google से लॉग इन करें',
    signingIn: 'लॉग इन हो रहा है...',
    signOut: 'लॉग आउट',
    farmerDashboard: 'किसान डैशबोर्ड',
    adminConsole: 'एडमिन कंसोल',
    previewFarmerView: 'किसान दृश्य',
    returnToAdmin: 'एडमिन दृश्य',
    offlineBanner: 'अभी इंटरनेट नहीं है। पुरानी सलाह दिख रही है और कतार में रखे डेटा व फोटो अपने आप सिंक होंगे।',
    onlineSynced: 'ऑनलाइन',
    queuedUpdatesCount: 'अपडेट सिंक होने के लिए कतार में हैं',
    syncNow: 'अभी सिंक करें',
    retryingConnection: 'कोशिश जारी...',
    seedDemoData: 'नमूना खेत, सेंसर और रोग रिपोर्ट लोड करें',
    seedingData: 'डेटा लोड हो रहा है...',
    myFarms: 'मेरे खेत',
    cropStatus: 'खेत की ताज़ा स्थिति',
    soilMoisture: 'मिट्टी की नमी',
    temperature: 'खेत की गर्मी',
    airHumidity: 'हवा में नमी',
    soilNutrients: 'मिट्टी के पोषक तत्व (NPK)',
    nitrogen: 'नाइट्रोजन (पत्तों के लिए)',
    phosphorus: 'फॉस्फोरस (जड़ों के लिए)',
    potassium: 'पोटाश (दाने/फल के लिए)',
    todayAdvice: 'आज क्या करें',
    markDone: 'काम पूरा हुआ',
    doneLabel: 'पूरा हो गया',
    translateAdvice: 'हिन्दी में नई सलाह पाएं',
    translating: 'सलाह तैयार हो रही है...',
    activeAlerts: 'ज़रूरी चेतावनी',
    resolveAlert: 'ठीक हो गया',
    noAlerts: 'अभी कोई ज़रूरी चेतावनी नहीं है। फसल ठीक है।',
    noAdviceYet: 'अभी कोई सलाह नहीं बनी है। सेंसर जाँच भेजें या पत्ते की फोटो अपलोड करें।',
    sendFieldCheck: 'खेत की जाँच भेजें (सेंसर रीडिंग)',
    sendingReading: 'सेंसर जाँच और सलाह बन रही है...',
    queuedOfflineMessage: 'नेटवर्क कमजोर है। डेटा ऑफलाइन सुरक्षित कर लिया गया है और सिग्नल आते ही भेजा जाएगा।',
    errorRetry: 'सलाह सर्वर से संपर्क नहीं हो पाया।',
    retryAction: 'फिर कोशिश करें',
    hectaresUnit: 'हेक्टेयर',
    timingLabel: 'कब करें',
    whyItMattersLabel: 'यह क्यों ज़रूरी है',
    moistureLabels: {
      low: 'पानी की कमी (सूखा)',
      optimal: 'सही नमी',
      high: 'अधिक पानी',
    },
    urgencyLabels: {
      normal: 'फसल स्वस्थ',
      watch: 'ध्यान दें',
      critical: 'तुरंत ध्यान दें',
    },
    cropStageLabels: {
      germination: 'अंकुरण अवस्था',
      vegetative: 'बढ़वार अवस्था',
      flowering: 'फूल आने की अवस्था',
      fruiting: 'दाने/फल भरने की अवस्था',
      harvest_ready: 'कटाई के लिए तैयार',
    },
    createMyFarm: 'अपना खेत जोड़ें',
    farmNameLabel: 'खेत का नाम',
    cropTypeLabel: 'फसल (जैसे गेहूँ, धान, टमाटर)',
    regionLabel: 'गाँव / जिला',
    areaLabel: 'खेत का क्षेत्रफल (हेक्टेयर)',
    saveFarm: 'खेत सहेजें',
    diseaseSectionTitle: 'पत्ते की फोटो से रोग जाँच',
    diseaseSectionSubtitle: 'पत्ते के दाग या कीट की साफ फोटो डालें। हम इसे मिट्टी के सेंसर के साथ मिलाकर सलाह देंगे।',
    uploadLeafPhoto: 'पत्ते की फोटो खींचें या चुनें',
    analyzingPhoto: 'फोटो और सेंसर की जाँच हो रही है...',
    useSampleLeaf: 'नमूना पत्ते की फोटो आज़माएं',
    confidenceLabel: 'पहचान',
    affectedAreaLabel: 'प्रभावित भाग',
    mergedSensorBadge: 'मिट्टी और नमी सेंसर से मिलाकर जाँच',
    noDiseaseReports: 'अभी कोई रोग फोटो जाँच नहीं हुई है। पत्ते पर दाग दिखें तो फोटो अपलोड करें।',
    queuedPhotoMessage: 'नेटवर्क कमजोर है: फोटो छोटा करके ऑफलाइन सहेज ली गई है। सिग्नल आते ही जाँच हो जाएगी।',
    severityLabels: {
      low: 'हल्का',
      medium: 'मध्यम',
      high: 'गंभीर',
    },
    overviewTab: 'क्षेत्रीय डेटा',
    farmersTab: 'किसान खाते',
    sensorsTab: 'सेंसर मैपिंग',
    outbreaksTab: 'रोग प्रकोप',
    pipelineTab: 'IoT पाइपलाइन',
    totalFarms: 'कुल खेत',
    activeSensors: 'सक्रिय सेंसर',
    openAlerts: 'खुली चेतावनियाँ',
    totalReadings: 'कुल रीडिंग',
    diseaseCases: 'रोग रिपोर्ट',
    farmerAccounts: 'किसान और भूमिकाएँ',
    sensorMappings: 'सेंसर से खेत मैपिंग',
    reassignFarm: 'खेत चुनें',
    changeRole: 'भूमिका',
    webhookSimulatorTitle: 'IoT सेंसर पाइपलाइन परीक्षण',
    simulatePayload: 'पाइपलाइन चलाएं',
    outbreakPatternsTitle: 'क्षेत्रीय फसल रोग प्रकोप पैटर्न',
  },
  mr: {
    appName: 'AgriAdvisor',
    signInTitle: 'शेतातील सेन्सर आणि पानांच्या फोटोवरून सोपा शेती सल्ला',
    signInSubtitle:
      'मातीतील ओलावा, खते, पीक रोग तपासणी आणि आज करायची सोपी कामे तुमच्या भाषेत पहा — कमी नेटवर्कमध्येही.',
    signInWithGoogle: 'Google ने साइन इन करा',
    signingIn: 'साइन इन होत आहे...',
    signOut: 'बाहेर पडा',
    farmerDashboard: 'शेतकरी डॅशबोर्ड',
    adminConsole: 'अॅडमिन कन्सोल',
    previewFarmerView: 'शेतकरी दृश्य',
    returnToAdmin: 'अॅडमिन दृश्य',
    offlineBanner: 'इंटरनेट बंद आहे. जतन केलेला सल्ला दाखवला आहे आणि रांगेतील नोंदी व फोटो सिग्नल आल्यावर पाठवले जातील.',
    onlineSynced: 'ऑनलाइन',
    queuedUpdatesCount: 'नोंदी सिंक होण्याच्या प्रतीक्षेत आहेत',
    syncNow: 'आता सिंक करा',
    retryingConnection: 'प्रयत्न सुरू आहे...',
    seedDemoData: 'नमुना शेते, सेन्सर आणि रोग अहवाल लोड करा',
    seedingData: 'माहिती लोड होत आहे...',
    myFarms: 'माझी शेते',
    cropStatus: 'शेताची सद्यस्थिती',
    soilMoisture: 'मातीतील ओलावा',
    temperature: 'शेतातील उष्णता',
    airHumidity: 'हवेतील आर्द्रता',
    soilNutrients: 'मातीतील अन्नद्रव्ये (NPK)',
    nitrogen: 'नत्र (पानांसाठी)',
    phosphorus: 'स्फुरद (मुळांसाठी)',
    potassium: 'पालाश (दाणे/फळांसाठी)',
    todayAdvice: 'पुढे काय करावे',
    markDone: 'काम पूर्ण झाले',
    doneLabel: 'पूर्ण केले',
    translateAdvice: 'मराठीत नवीन सल्ला घ्या',
    translating: 'सल्ला तयार होत आहे...',
    activeAlerts: 'तातडीच्या सूचना',
    resolveAlert: 'निराकरण झाले',
    noAlerts: 'सध्या कोणतीही तातडीची सूचना नाही. पीक सुरक्षित आहे.',
    noAdviceYet: 'अद्याप सल्ला तयार झालेला नाही. सेन्सर तपासणी पाठवा किंवा पानाचा फोटो अपलोड करा.',
    sendFieldCheck: 'शेत तपासणी पाठवा (सेन्सर नोंद)',
    sendingReading: 'माहिती तपासली जात आहे...',
    queuedOfflineMessage: 'नेटवर्क उपलब्ध नाही. तुमची नोंद ऑफलाइन जतन केली आहे.',
    errorRetry: 'सल्ला सर्व्हरशी संपर्क होऊ शकला नाही.',
    retryAction: 'पुन्हा प्रयत्न करा',
    hectaresUnit: 'हेक्टर',
    timingLabel: 'केव्हा करावे',
    whyItMattersLabel: 'हे का महत्त्वाचे आहे',
    moistureLabels: {
      low: 'पाण्याची गरज (कोरडे)',
      optimal: 'योग्य ओलावा',
      high: 'जास्त पाणी',
    },
    urgencyLabels: {
      normal: 'पीक निरोगी',
      watch: 'लक्ष द्या',
      critical: 'लवकर उपाय करा',
    },
    cropStageLabels: {
      germination: 'उगवण अवस्था',
      vegetative: 'वाढीची अवस्था',
      flowering: 'फुलोरा अवस्था',
      fruiting: 'दाणे/फळे भरणे',
      harvest_ready: 'काढणीसाठी तयार',
    },
    createMyFarm: 'माझे शेत जोडा',
    farmNameLabel: 'शेताचे नाव',
    cropTypeLabel: 'पीक (उदा. गहू, भात, टोमॅटो)',
    regionLabel: 'गाव / जिल्हा',
    areaLabel: 'क्षेत्रफळ (हेक्टर)',
    saveFarm: 'शेत जतन करा',
    diseaseSectionTitle: 'पानाच्या फोटोवरून रोग तपासणी',
    diseaseSectionSubtitle: 'पानावरील डागांचा स्पष्ट फोटो काढा किंवा अपलोड करा. मातीच्या सेन्सरसोबत एकत्रित सल्ला मिळवा.',
    uploadLeafPhoto: 'पानाचा फोटो काढा किंवा निवडा',
    analyzingPhoto: 'फोटो आणि सेन्सर तपासले जात आहेत...',
    useSampleLeaf: 'नमुना पानाचा फोटो तपासा',
    confidenceLabel: 'अंदाज',
    affectedAreaLabel: 'बाधित भाग',
    mergedSensorBadge: 'माती आणि आर्द्रता सेन्सरसह एकत्रित तपासणी',
    noDiseaseReports: 'अद्याप कोणताही फोटो अहवाल नाही. पानांवर डाग दिसल्यास फोटो अपलोड करा.',
    queuedPhotoMessage: 'कमी सिग्नल: फोटो जतन केला आहे. नेटवर्क येताच तपासणी आपोआप होईल.',
    severityLabels: {
      low: 'सौम्य',
      medium: 'मध्यम',
      high: 'गंभीर',
    },
    overviewTab: 'प्रादेशिक माहिती',
    farmersTab: 'शेतकरी खाती',
    sensorsTab: 'सेन्सर जोडणी',
    outbreaksTab: 'रोग प्रादुर्भाव',
    pipelineTab: 'IoT पाइपलाइन',
    totalFarms: 'नोंदणीकृत शेते',
    activeSensors: 'सक्रिय सेन्सर',
    openAlerts: 'सक्रिय सूचना',
    totalReadings: 'एकूण नोंदी',
    diseaseCases: 'रोग अहवाल',
    farmerAccounts: 'शेतकरी आणि भूमिका',
    sensorMappings: 'सेन्सर ते शेत जोडणी',
    reassignFarm: 'शेत निवडा',
    changeRole: 'भूमिका',
    webhookSimulatorTitle: 'IoT डेटा पाइपलाइन चाचणी',
    simulatePayload: 'पाइपलाइन चालवा',
    outbreakPatternsTitle: 'प्रादेशिक पीक रोग प्रादुर्भाव नमुने',
  },
  es: {
    appName: 'AgriAdvisor',
    signInTitle: 'Consejos claros de cultivo desde tus sensores y fotos de hojas',
    signInSubtitle:
      'Consulta humedad, nutrientes, detección de enfermedades y pasos sencillos en tu idioma — incluso con señal rural débil.',
    signInWithGoogle: 'Iniciar sesión con Google',
    signingIn: 'Iniciando sesión...',
    signOut: 'Cerrar sesión',
    farmerDashboard: 'Panel del Agricultor',
    adminConsole: 'Consola de Administración',
    previewFarmerView: 'Vista Agricultor',
    returnToAdmin: 'Vista Admin',
    offlineBanner: 'Sin conexión. Mostrando consejos guardados; las lecturas y fotos pendientes se enviarán al volver la señal.',
    onlineSynced: 'En línea',
    queuedUpdatesCount: 'envíos pendientes por sincronizar',
    syncNow: 'Sincronizar',
    retryingConnection: 'Reintentando...',
    seedDemoData: 'Cargar Fincas, Sensores y Fotos de Ejemplo',
    seedingData: 'Cargando datos de ejemplo...',
    myFarms: 'Mis Parcelas',
    cropStatus: 'Estado Actual del Cultivo',
    soilMoisture: 'Agua en el Suelo',
    temperature: 'Temperatura',
    airHumidity: 'Humedad del Aire',
    soilNutrients: 'Nutrientes (NPK)',
    nitrogen: 'Nitrógeno (Hojas)',
    phosphorus: 'Fósforo (Raíces)',
    potassium: 'Potasio (Fruto/Grano)',
    todayAdvice: 'Qué Hacer Ahora',
    markDone: 'Marcar como Hecho',
    doneLabel: 'Completado',
    translateAdvice: 'Actualizar Consejo en Español',
    translating: 'Generando consejo...',
    activeAlerts: 'Avisos Importantes',
    resolveAlert: 'Resolver',
    noAlerts: 'No hay avisos urgentes en este momento.',
    noAdviceYet: 'Aún no hay consejos. Envía una lectura o sube una foto de hoja para recibir pasos claros.',
    sendFieldCheck: 'Revisar Campo Ahora (Enviar Lectura)',
    sendingReading: 'Analizando datos y creando consejo...',
    queuedOfflineMessage: 'Sin señal. El envío se guardó localmente y se enviará cuando vuelva la conexión.',
    errorRetry: 'No se pudo conectar con el servidor de consejos.',
    retryAction: 'Reintentar',
    hectaresUnit: 'ha',
    timingLabel: 'Cuándo actuar',
    whyItMattersLabel: 'Por qué importa',
    moistureLabels: {
      low: 'Necesita Agua (Seco)',
      optimal: 'Humedad Adecuada',
      high: 'Exceso de Agua',
    },
    urgencyLabels: {
      normal: 'Saludable',
      watch: 'Vigilar',
      critical: 'Actuar Pronto',
    },
    cropStageLabels: {
      germination: 'Germinación',
      vegetative: 'Crecimiento de Hojas',
      flowering: 'Floración',
      fruiting: 'Llenado de Fruto/Grano',
      harvest_ready: 'Listo para Cosecha',
    },
    createMyFarm: 'Registrar Mi Parcela',
    farmNameLabel: 'Nombre de la Parcela',
    cropTypeLabel: 'Cultivo (ej. Trigo, Arroz, Tomate)',
    regionLabel: 'Pueblo / Región',
    areaLabel: 'Superficie (Hectáreas)',
    saveFarm: 'Guardar Parcela',
    diseaseSectionTitle: 'Revisión por Foto de Hoja',
    diseaseSectionSubtitle: 'Toma o sube una foto clara de manchas en la hoja. La combinamos con tus sensores de suelo.',
    uploadLeafPhoto: 'Subir o Tomar Foto de Hoja',
    analyzingPhoto: 'Analizando foto y sensores...',
    useSampleLeaf: 'Probar Foto de Ejemplo',
    confidenceLabel: 'Confianza',
    affectedAreaLabel: 'Área afectada',
    mergedSensorBadge: 'Combinado con sensores de suelo y humedad',
    noDiseaseReports: 'Aún no hay reportes con foto. Sube una foto si notas manchas o amarilleo.',
    queuedPhotoMessage: 'Señal débil: foto comprimida y guardada sin conexión. Se analizará automáticamente al reconectar.',
    severityLabels: {
      low: 'Leve',
      medium: 'Moderado',
      high: 'Grave',
    },
    overviewTab: 'Telemetría Regional',
    farmersTab: 'Cuentas de Agricultores',
    sensorsTab: 'Asignación de Sensores',
    outbreaksTab: 'Brotes de Enfermedades',
    pipelineTab: 'Pipeline IoT Webhook',
    totalFarms: 'Fincas Registradas',
    activeSensors: 'Sensores Activos',
    openAlerts: 'Alertas Abiertas',
    totalReadings: 'Lecturas Recibidas',
    diseaseCases: 'Reportes de Enfermedad',
    farmerAccounts: 'Agricultores y Roles',
    sensorMappings: 'Mapa Sensor a Finca',
    reassignFarm: 'Asignar Finca',
    changeRole: 'Rol',
    webhookSimulatorTitle: 'Probador de Pipeline IoT y Agronomía',
    simulatePayload: 'Ejecutar Pipeline',
    outbreakPatternsTitle: 'Patrones Regionales de Brotes Agrícolas',
  },
};
