import type { Timestamp } from 'firebase/firestore';

export type WasteCategory = 'wet' | 'dry' | 'sanitary' | 'hazardous';
export type ReportSeverity = 'low' | 'medium' | 'high' | 'critical';
export type ReportStatus = 'reported' | 'assigned' | 'cleaned' | 'verified' | 'escalated';
export type BinStatus = 'normal' | 'nearly_full' | 'overflow' | 'maintenance';
export type OwcStatus = 'operational' | 'maintenance' | 'offline';
export type UserRole = 'student' | 'admin';

export type ResidenceType = 'Day Scholar' | 'Hosteller' | 'Faculty / Staff';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  studentId: string;
  department: string;
  yearOfStudy?: string;
  section?: string;
  phone?: string;
  residenceType?: ResidenceType;
  campusBlock?: string;
  role: UserRole;
  greenPoints: number;
  reportsCount: number;
  verifiedCount: number;
  completedModules: string[];
  googleLinked?: boolean;
  googleEmail?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  studentId: string;
  department: string;
  greenPoints: number;
  reportsCount: number;
  verifiedCount: number;
  badges: string[];
  updatedAt: Timestamp;
}

export const COLLEGE_INFO = {
  shortName: 'SCIT',
  abbreviation: 'SCITR',
  fullName: 'Sri Chaitanya Institute of Technology & Research',
  locationShort: 'Khammam, Telangana',
  address: 'Ponnekal, Khammam–Suryapet Road, Khammam Rural, Telangana – 507170',
  status: 'UGC Autonomous Institution (2024–2029)',
  accreditation: 'Accredited by NAAC',
  affiliation: 'Affiliated to JNTUH · Approved by AICTE',
  coordinatesLabel: '17.2347° N, 80.0550° E',
  dmsLabel: '17° 14′ 05″ N, 80° 03′ 18″ E',
  plusCode: '63M4+X59',
  lat: 17.2347,
  lng: 80.0550,
  phone: '+91 83676 77555',
  admissionsEmail: 'admissions@scitr.edu.in',
  principalEmail: 'principal.scitr@gmail.com',
  logoPath: '/assets/aistudio/images_49c0fb40.jpeg',
  ugPrograms: [
    'B.Tech CSE',
    'B.Tech CSE (AI & ML)',
    'B.Tech CSE (Data Science)',
    'B.Tech ECE',
    'B.Tech EEE',
    'B.Tech Mechanical',
    'B.Tech Civil',
    'BBA & BCA',
  ],
  pgAndDiplomaPrograms: [
    'MBA',
    'MCA',
    'M.Tech (CSE / Embedded Systems)',
    'Diploma (CSE, ECE, EEE, Mechanical, Civil)',
  ],
} as const;

export const SCIT_DEPARTMENTS = [
  'B.Tech CSE',
  'B.Tech CSE (AI & ML)',
  'B.Tech CSE (Data Science)',
  'B.Tech ECE',
  'B.Tech EEE',
  'B.Tech Mechanical',
  'B.Tech Civil',
  'MBA',
  'MCA',
  'M.Tech',
  'BBA / BCA',
  'Diploma Engineering',
  'Faculty & Staff',
];

export const SCIT_YEARS = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  'PG (MBA / MCA / M.Tech)',
  'Diploma',
  'Faculty / Staff',
];

export const SCIT_RESIDENCE_TYPES: ResidenceType[] = [
  'Day Scholar',
  'Hosteller',
  'Faculty / Staff',
];

export interface CaptureMeta {
  captureSource: 'live_camera' | 'device_camera_fallback';
  capturedAtIso: string;
  distanceMeters: number;
  geofenceStatus: 'inside_campus' | 'campus_demo';
}

export interface WasteReport {
  id: string;
  reporterUid: string;
  reporterName: string;
  zone: string;
  blockFloor?: string;
  isEmergency?: boolean;
  captureMeta?: CaptureMeta;
  studentVerifyNote?: string;
  title: string;
  description: string;
  wasteCategory: WasteCategory;
  severity: ReportSeverity;
  lat: number;
  lng: number;
  photoDataUrl: string;
  aiAnalysis: string;
  status: ReportStatus;
  resolutionNote: string;
  resolutionPhotoDataUrl: string;
  verifiedByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface BinStation {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  categories: WasteCategory[];
  fillLevel: number;
  status: BinStatus;
  lastEmptiedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ComplianceLog {
  id: string;
  dateStr: string;
  wetKg: number;
  dryKg: number;
  sanitaryKg: number;
  hazardousKg: number;
  compostedOnSiteKg: number;
  compostYieldKg: number;
  owcStatus: OwcStatus;
  segregationRate: number;
  loggedByUid: string;
  loggedByName: string;
  notes: string;
  verifiedForAudit: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RewardRedemption {
  id: string;
  userUid: string;
  userName: string;
  rewardId: string;
  rewardTitle: string;
  vendor: 'SCIT Campus Cafe' | 'SCIT Campus Bookshop';
  pointsCost: number;
  voucherCode: string;
  status: 'active' | 'redeemed';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WasteAnalysisResult {
  title: string;
  wasteCategory: WasteCategory;
  severity: ReportSeverity;
  confidence: number;
  detectedItems: string[];
  recommendedAction: string;
  detectedObject?: string;
  binInstruction?: string;
}

export const SCIT_CAMPUS_CENTER = {
  lat: 17.2347,
  lng: 80.0550,
};

export const CAMPUS_ZONES: {
  id: string;
  name: string;
  lat: number;
  lng: number;
}[] = [
  { id: 'academic-block', name: 'Main Academic Block & Admin Wing', lat: 17.2347, lng: 80.0550 },
  { id: 'hostel-a', name: 'Abdul Kalam Block · Labs & Computer Center', lat: 17.2351, lng: 80.0545 },
  { id: 'central-library', name: 'SCITR Central Library & Seminar Hall', lat: 17.2345, lng: 80.0556 },
  { id: 'central-cafeteria', name: 'SCITR Central Canteen & Dining Hall', lat: 17.2343, lng: 80.0553 },
  { id: 'hostel-b', name: 'Student Hostel & Mess Facility', lat: 17.2354, lng: 80.0555 },
  { id: 'sports-ground', name: 'SCITR Sports Grounds & Courts', lat: 17.2352, lng: 80.0540 },
  { id: 'main-gate-bus', name: 'Main Gate, Bus Bay & Parking Zone', lat: 17.2341, lng: 80.0547 },
  { id: 'owc-unit', name: 'RO Drinking Water & Composting Bay', lat: 17.2344, lng: 80.0544 },
];

export interface ScitrHygieneZoneInfo {
  id: string;
  zoneName: string;
  focusArea: string;
  hygieneStandard: string;
  binColors: string;
  cleaningTimes: string;
}

export const SCITR_HYGIENE_ZONES: ScitrHygieneZoneInfo[] = [
  {
    id: 'academic-block',
    zoneName: 'Main Academic Block & Admin Wing',
    focusArea: 'ICT classrooms, Principal office, H&S wing & corridors',
    hygieneStandard: 'Swept & mopped before 9:00 AM; dual Green/Blue bins at every floor landing.',
    binColors: 'Green + Blue Bins',
    cleaningTimes: '7:30 AM & 2:00 PM',
  },
  {
    id: 'hostel-a',
    zoneName: 'Abdul Kalam Block · Labs & Computer Center',
    focusArea: 'CSE, AIML, Data Science, ECE, EEE & AC computer labs',
    hygieneStandard: 'Old batteries, cables & toner placed in Yellow/Black E-Waste boxes; paper in Blue bins.',
    binColors: 'Blue + Yellow/Black E-Waste',
    cleaningTimes: '8:00 AM & 5:00 PM',
  },
  {
    id: 'central-library',
    zoneName: 'SCITR Central Library & Seminar Hall',
    focusArea: 'Reading halls, digital library, periodicals desk & auditorium',
    hygieneStandard: 'No open food inside reading rooms; paper recycling Blue bins near Xerox & issue counters.',
    binColors: 'Blue + Red Bins',
    cleaningTimes: '8:15 AM & 5:30 PM',
  },
  {
    id: 'central-cafeteria',
    zoneName: 'SCITR Central Canteen & Dining Hall',
    focusArea: 'Dining tables, food counter, handwash sinks & drains',
    hygieneStandard: '100% leftover food scraped into Green Wet Bins; zero plastic cups; grease traps washed daily.',
    binColors: 'Green + Blue Bins',
    cleaningTimes: '1:45 PM & 5:15 PM',
  },
  {
    id: 'hostel-b',
    zoneName: 'Student Hostel & Mess Facility',
    focusArea: 'Hostel rooms, washrooms, purified water coolers & mess bay',
    hygieneStandard: 'Covered Red sanitary bins in every washroom; daily disinfectant wash & mosquito-free drains.',
    binColors: 'Green + Blue + Red Bins',
    cleaningTimes: '7:00 AM & 6:00 PM',
  },
  {
    id: 'sports-ground',
    zoneName: 'SCITR Sports Grounds & Courts',
    focusArea: 'Cricket, football, volleyball, basketball, kabaddi & badminton courts',
    hygieneStandard: 'Zero litter across seating edges & courts; dry bottle Blue bins after evening play hours.',
    binColors: 'Green + Blue Bins',
    cleaningTimes: '6:30 AM & 6:30 PM',
  },
  {
    id: 'main-gate-bus',
    zoneName: 'Main Gate, Bus Bay & Parking Zone',
    focusArea: 'Khammam–Suryapet Highway gate, bus bays & visitor parking',
    hygieneStandard: 'Entry walkway swept before morning bus arrivals; dustbins positioned near security post.',
    binColors: 'Green + Blue Bins',
    cleaningTimes: '7:15 AM & 4:45 PM',
  },
  {
    id: 'owc-unit',
    zoneName: 'RO Drinking Water & Composting Bay',
    focusArea: 'Drinking water kiosks, garden pathways & OWC composter',
    hygieneStandard: 'RO water splash trays scrubbed daily to stay slip-free; wet garden & food waste composted on campus.',
    binColors: 'Green Compost Intake',
    cleaningTimes: '8:30 AM & 4:30 PM',
  },
];

export const SCITR_HYGIENE_TIPS: string[] = [
  'Keep classrooms & computer labs food-free; finish snacks in the SCITR Canteen.',
  'Empty tea cups and water bottles before dropping paper/plastic into Blue Bins.',
  'Always wrap sanitary pads or tissues before placing them inside Red washroom bins.',
  'Spot overflowing bins, clogged RO water drains, or uncleaned washrooms? Snap a photo in 10 seconds.',
];

export const REPORT_CLEANUP_SLA_MINUTES: Record<ReportSeverity, number> = {
  critical: 30,
  high: 45,
  medium: 120,
  low: 180,
};

export const CATEGORY_META: Record<
  WasteCategory,
  {
    label: string;
    binColor: string;
    badgeBg: string;
    badgeText: string;
    dotColor: string;
    handlingRule: string;
    examples: string;
  }
> = {
  wet: {
    label: 'Wet & Organic',
    binColor: 'Green Bin',
    badgeBg: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/60 dark:border-emerald-800',
    badgeText: 'text-emerald-800 dark:text-emerald-300',
    dotColor: '#16A34A',
    handlingRule: 'Processed on-site daily in the 500 kg/day Organic Waste Composter (OWC) per SWM 2026 BWG rules.',
    examples: 'Food scraps, fruit peels, tea grounds, coffee filters, garden trimmings.',
  },
  dry: {
    label: 'Dry Recyclables',
    binColor: 'Blue Bin',
    badgeBg: 'bg-sky-50 border-sky-200 dark:bg-sky-950/60 dark:border-sky-800',
    badgeText: 'text-sky-800 dark:text-sky-300',
    dotColor: '#0284C7',
    handlingRule: 'Sorted cleanly without food moisture and handed over to authorized MRF recyclers.',
    examples: 'Paper, cardboard, clean PET bottles, metal cans, tetra packs, dry wrappers.',
  },
  sanitary: {
    label: 'Sanitary Waste',
    binColor: 'Red Bin',
    badgeBg: 'bg-rose-50 border-rose-200 dark:bg-rose-950/60 dark:border-rose-800',
    badgeText: 'text-rose-800 dark:text-rose-300',
    dotColor: '#E11D48',
    handlingRule: 'Wrapped securely and routed to dedicated biomedical/sanitary incineration partners.',
    examples: 'Sanitary napkins, diapers, soiled dressings, face masks, used tissues.',
  },
  hazardous: {
    label: 'Domestic Hazardous & E-Waste',
    binColor: 'Black / Yellow Bin',
    badgeBg: 'bg-amber-50 border-amber-200 dark:bg-amber-950/60 dark:border-amber-800',
    badgeText: 'text-amber-900 dark:text-amber-300',
    dotColor: '#D97706',
    handlingRule: 'Stored in sealed hazardous containment and logged for authorized PRO/TSDF pickup.',
    examples: 'Batteries, CFL/LED tubes, chargers, e-waste, chemical bottles, toner cartridges.',
  },
};

export interface RewardCatalogItem {
  id: string;
  title: string;
  vendor: 'SCIT Campus Cafe' | 'SCIT Campus Bookshop';
  pointsCost: number;
  description: string;
  codePrefix: string;
}

export const REWARD_CATALOG: RewardCatalogItem[] = [
  {
    id: 'cafe-mint-tea',
    title: 'Mint Tea or Lemon Cooler',
    vendor: 'SCIT Campus Cafe',
    pointsCost: 15,
    description: 'Refreshing herbal tea or fresh lemon cooler redeemable at the SCIT Campus Canteen counter.',
    codePrefix: 'SCIT-TEA',
  },
  {
    id: 'bookshop-eco-pen',
    title: 'Refillable Eco Pen & Bookmark',
    vendor: 'SCIT Campus Bookshop',
    pointsCost: 25,
    description: 'Recycled-kraft ballpoint pen and campus bookmark redeemable at the SCIT Campus Bookshop.',
    codePrefix: 'SCIT-PEN',
  },
  {
    id: 'cafe-filter-coffee',
    title: 'Filter Coffee or Masala Chai',
    vendor: 'SCIT Campus Cafe',
    pointsCost: 50,
    description: 'Single beverage voucher redeemable at the SCIT Campus Canteen counter (bring your reusable cup for zero single-use plastic).',
    codePrefix: 'SCIT-CAFE',
  },
  {
    id: 'bookshop-eco-notebook',
    title: 'Recycled Lab Record & Pen Kit',
    vendor: 'SCIT Campus Bookshop',
    pointsCost: 80,
    description: 'Eco-friendly recycled paper notebook and refillable pen redeemable at the SCIT Campus Bookshop.',
    codePrefix: 'SCIT-BOOK',
  },
  {
    id: 'cafe-healthy-bowl',
    title: 'Fresh Fruit & Sprout Bowl',
    vendor: 'SCIT Campus Cafe',
    pointsCost: 120,
    description: 'Nutritious SCIT canteen snack bowl served in compostable leaf-ware.',
    codePrefix: 'SCIT-BOWL',
  },
  {
    id: 'cafe-canteen-meal',
    title: 'SCIT Canteen South Indian Lunch Pass',
    vendor: 'SCIT Campus Cafe',
    pointsCost: 150,
    description: 'Full campus canteen lunch meal voucher redeemable on any academic working day.',
    codePrefix: 'SCIT-MEAL',
  },
];

export interface AwarenessModule {
  id: string;
  title: string;
  duration: string;
  points: number;
  summary: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const AWARENESS_MODULES: AwarenessModule[] = [
  {
    id: 'swm-2026-bwg',
    title: 'SWM 2026: Colleges as Bulk Waste Generators',
    duration: '2 min',
    points: 20,
    summary:
      'Under SWM 2026 rules, higher-education campuses generating over 100 kg/day are legally classified as Bulk Waste Generators (BWGs). Campuses must segregate into 4 streams at source, process wet waste on-site, and maintain daily digital compliance logs.',
    question:
      'What is mandatory for on-site wet waste under SWM 2026 Bulk Waste Generator regulations?',
    options: [
      'Mixing it with dry recyclables for municipal pickup',
      'On-site composting or biomethanation with daily digital logging',
      'Storing it for weekly landfill disposal',
    ],
    correctIndex: 1,
    explanation:
      'BWGs must process biodegradable wet waste on-site (via OWC composting or biomethanation) and record daily quantities digitally.',
  },
  {
    id: 'four-stream-segregation',
    title: 'Mastering 4-Category Segregation',
    duration: '2 min',
    points: 20,
    summary:
      'One soiled tissue or half-filled coffee cup contaminates an entire Blue dry-waste bin, sending 40 kg of recyclable paper straight to landfill. Use Green (Wet), Blue (Dry), Red (Sanitary), and Black/Yellow (Hazardous & E-Waste) bins accurately.',
    question:
      'Where should a dead AA lithium battery and a broken USB charger be disposed on campus?',
    options: [
      'Blue Dry Recyclables Bin',
      'Green Wet Organic Bin',
      'Black/Yellow Domestic Hazardous & E-Waste Bin',
    ],
    correctIndex: 2,
    explanation:
      'Batteries and electronics leak heavy metals and pose fire hazards; they belong exclusively in the Black/Yellow Hazardous & E-Waste stream.',
  },
  {
    id: 'verified-resolution-loop',
    title: 'Why the Verified-Resolution Loop Matters',
    duration: '1 min',
    points: 20,
    summary:
      'One-day cleanliness drives fail when campuses lack continuous monitoring. SR Swachh closes the loop: a geotagged report is never complete until housekeeping uploads proof of clearance and an auditor verifies it closed.',
    question:
      'When are bonus Green Points (+25 pts) credited for a geotagged waste report?',
    options: [
      'Only after housekeeping resolves the issue and it is Verified Closed',
      'As soon as someone opens the camera screen',
      'Once a year during annual campus day',
    ],
    correctIndex: 0,
    explanation:
      'Students earn +10 pts on filing a valid report and +25 bonus pts when housekeeping completes and verifies the resolution loop.',
  },
];

export const BADGE_RULES: {
  id: string;
  label: string;
  thresholdPoints: number;
  requirementText: string;
}[] = [
  {
    id: 'first-spotter',
    label: 'Campus Spotter',
    thresholdPoints: 10,
    requirementText: 'Submit your first geotagged waste report',
  },
  {
    id: 'segregation-ally',
    label: 'SWM 2026 Ally',
    thresholdPoints: 60,
    requirementText: 'Reach 60 Green Points through reports & awareness',
  },
  {
    id: 'loop-guardian',
    label: 'Zero-Waste Guardian',
    thresholdPoints: 150,
    requirementText: 'Reach 150 Green Points supporting verified resolutions',
  },
  {
    id: 'campus-auditor',
    label: 'SCIT Sustainability Champion',
    thresholdPoints: 300,
    requirementText: 'Reach 300 Green Points on the campus leaderboard',
  },
];

export function computeBadges(points: number): string[] {
  return BADGE_RULES.filter((b) => points >= b.thresholdPoints).map((b) => b.label);
}

export interface AuthoritySession {
  authorityName: string;
  designation: string;
  verifiedAt: string;
  expiresAt: string;
}

export interface AuthorityWatchLogEntry {
  id: string;
  authorityName: string;
  designation: string;
  verifiedMode: 'env' | 'claimed';
  startedAt: string;
}

export interface StaffSession {
  staffName: string;
  roleTitle: string;
  verifiedAt: string;
  expiresAt: string;
}

export interface AdminRoleRecord {
  uid: string;
  grantedBy: string;
  createdAt: Timestamp;
}

export type NotificationTargetRole = 'staff' | 'authority';
export type NotificationType = 'new_report' | 'uncleaned_escalation';

export interface CampusNotification {
  id: string;
  targetRole: NotificationTargetRole;
  type: NotificationType;
  reportId: string;
  zone: string;
  title: string;
  message: string;
  severity: ReportSeverity;
  actorUid: string;
  actorName: string;
  read: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type LanguageCode = 'en' | 'te' | 'hi';

export const APP_BRAND = {
  name: 'SR SWACHH',
  displayName: 'SR Swachh',
  subtitle: 'Smart College Cleanliness Management',
  slogan: 'Clean Campus... Healthy Campus... Green Campus...',
  shortSlogan: 'Clean Today · Green Tomorrow',
  together: 'Together for a Cleaner SCIT',
} as const;

export function computeCleanlinessScore(
  reports: WasteReport[],
  bins: BinStation[]
): number {
  const totalReports = reports.length;
  const resolvedCount = reports.filter(
    (r) => r.status === 'verified' || r.status === 'cleaned'
  ).length;
  const escalatedCount = reports.filter((r) => r.status === 'escalated').length;
  const overflowBins = bins.filter((b) => b.status === 'overflow').length;

  if (totalReports === 0 && bins.length === 0) return 96;

  const resolutionBase =
    totalReports > 0 ? Math.round((resolvedCount / totalReports) * 100) : 95;
  const penalty = Math.min(35, escalatedCount * 6 + overflowBins * 4);
  return Math.max(40, Math.min(100, Math.max(resolutionBase, 75) - penalty));
}


