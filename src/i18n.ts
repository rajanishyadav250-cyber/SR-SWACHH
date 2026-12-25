import type { LanguageCode } from './types.ts';

export const LANGUAGE_LABELS: { code: LanguageCode; short: string; name: string }[] = [
  { code: 'en', short: 'EN', name: 'English' },
  { code: 'te', short: 'TE', name: 'తెలుగు' },
  { code: 'hi', short: 'HI', name: 'हिन्दी' },
];

export interface AppStrings {
  brandTitle: string;
  brandSubtitle: string;
  slogan: string;
  navHome: string;
  navMap: string;
  navCharts: string;
  navReports: string;
  navProfile: string;
  navAdminHub: string;
  navLedger: string;
  reportGarbage: string;
  aiScanItem: string;
  cleanlinessScore: string;
  yourPoints: string;
  yourComplaints: string;
  openIssues: string;
  campusBins: string;
  segregationTitle: string;
  zonesTitle: string;
  recentReports: string;
  voiceComplaint: string;
  listening: string;
  submitReport: string;
  qrSmartReport: string;
  heatmapMode: string;
  binMapMode: string;
  cleanupRouteMode: string;
}

const DICT: Record<LanguageCode, AppStrings> = {
  en: {
    brandTitle: 'SR SWACHH',
    brandSubtitle: 'Smart College Cleanliness Management',
    slogan: 'Clean Campus · Healthy Campus · Green Campus',
    navHome: 'Home',
    navMap: 'Campus Map',
    navCharts: 'Charts',
    navReports: 'Reports',
    navProfile: 'Profile',
    navAdminHub: 'Admin Hub',
    navLedger: 'Daily Ledger',
    reportGarbage: 'Report Garbage',
    aiScanItem: 'AI Waste Scan',
    cleanlinessScore: 'Cleanliness Score',
    yourPoints: 'Green Points',
    yourComplaints: 'My Complaints',
    openIssues: 'Open Issues',
    campusBins: 'Campus Bins',
    segregationTitle: '4-Bin Segregation at SCITR',
    zonesTitle: 'SCITR Cleanliness Zones & Daily Schedule',
    recentReports: 'Recent SCITR Complaints',
    voiceComplaint: 'Speak & Report',
    listening: 'Listening...',
    submitReport: 'Submit Report',
    qrSmartReport: 'QR Smart Report',
    heatmapMode: 'Cleanliness Heatmap',
    binMapMode: 'Bin Map',
    cleanupRouteMode: 'Cleanup Route',
  },
  te: {
    brandTitle: 'SR SWACHH',
    brandSubtitle: 'స్మార్ట్ కళాశాల పరిశుభ్రత నిర్వహణ',
    slogan: 'పరిశుభ్ర క్యాంపస్ · ఆరోగ్య క్యాంపస్ · హరిత క్యాంపస్',
    navHome: 'హోమ్',
    navMap: 'క్యాంపస్ మ్యాప్',
    navCharts: 'చార్ట్‌లు',
    navReports: 'ఫిర్యాదులు',
    navProfile: 'ప్రొఫైల్',
    navAdminHub: 'అడ్మిన్ హబ్',
    navLedger: 'రోజువారీ లాగ్',
    reportGarbage: 'చెత్త రిపోర్ట్',
    aiScanItem: 'AI స్కాన్',
    cleanlinessScore: 'పరిశుభ్రత స్కోర్',
    yourPoints: 'గ్రీన్ పాయింట్లు',
    yourComplaints: 'నా ఫిర్యాదులు',
    openIssues: 'పెండింగ్ సమస్యలు',
    campusBins: 'డస్ట్‌బిన్లు',
    segregationTitle: 'SCITR 4-బిన్ వేరుచేత మార్గదర్శి',
    zonesTitle: 'SCITR క్యాంపస్ జోన్లు & శుభ్రపరిచే వేళలు',
    recentReports: 'తాజా SCITR ఫిర్యాదులు',
    voiceComplaint: 'మాట్లాడి రిపోర్ట్ చేయండి',
    listening: 'వింటోంది...',
    submitReport: 'రిపోర్ట్ పంపండి',
    qrSmartReport: 'QR స్మార్ట్ రిపోర్ట్',
    heatmapMode: 'హీట్‌మ్యాప్',
    binMapMode: 'బిన్ మ్యాప్',
    cleanupRouteMode: 'శుభ్రపరిచే రూట్',
  },
  hi: {
    brandTitle: 'SR SWACHH',
    brandSubtitle: 'स्मार्ट कॉलेज स्वच्छता प्रबंधन',
    slogan: 'स्वच्छ कैंपस · स्वस्थ कैंपस · हरित कैंपस',
    navHome: 'होम',
    navMap: 'कैंपस मैप',
    navCharts: 'चार्ट',
    navReports: 'शिकायतें',
    navProfile: 'प्रोफ़ाइल',
    navAdminHub: 'एडमिन हब',
    navLedger: 'दैनिक लॉग',
    reportGarbage: 'कचरा रिपोर्ट करें',
    aiScanItem: 'AI स्कैन',
    cleanlinessScore: 'स्वच्छता स्कोर',
    yourPoints: 'ग्रीन पॉइंट्स',
    yourComplaints: 'मेरी शिकायतें',
    openIssues: 'खुली शिकायतें',
    campusBins: 'कैंपस डस्टबिन',
    segregationTitle: 'SCITR 4-बिन कचरा वर्गीकरण',
    zonesTitle: 'SCITR स्वच्छता क्षेत्र और दैनिक समय',
    recentReports: 'हाल की SCITR शिकायतें',
    voiceComplaint: 'बोलकर रिपोर्ट करें',
    listening: 'सुन रहा है...',
    submitReport: 'रिपोर्ट भेजें',
    qrSmartReport: 'QR स्मार्ट रिपोर्ट',
    heatmapMode: 'हीटमैप',
    binMapMode: 'बिन मैप',
    cleanupRouteMode: 'सफाई रूट',
  },
};

export function getStrings(lang: LanguageCode): AppStrings {
  return DICT[lang] || DICT.en;
}
