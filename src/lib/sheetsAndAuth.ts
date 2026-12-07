import { TASKS_54 } from '@/src/data/tasks54';
import { ExerciseFormGuide } from '@/src/data/formFieldSpecs';
import {
  GitHubBranchInfo,
  GitHubConfig,
  GitHubPullRequest,
  getFileContent,
} from '@/src/lib/githubClient';

export interface StudentRecord {
  email: string;
  regNo: string;
  name: string;
  department: string;
  rollNo: number;
  exerciseTitle: string;
  moduleBranch: string;
  branchName: string;
  filePath: string;
  customSummary?: string;
  customValidationHint?: string;
  customJsonStore?: string;
  customJsonKeys?: string[];
  customStarterCode?: string;
  fieldSpecs?: ExerciseFormGuide[];
}

export interface RubricCriterion {
  id: string;
  label: string;
  maxMarks: number;
}

export const DEFAULT_RUBRIC_CRITERIA: RubricCriterion[] = [
  { id: 'repoAndGitignore', label: '1. Git Repository Initialization & .gitignore', maxMarks: 5 },
  { id: 'conventionalCommits', label: '2. Meaningful Conventional Commits (feat/fix/style)', maxMarks: 10 },
  { id: 'branchingAndConflicts', label: '3. Module Branching & Conflict Resolution', maxMarks: 10 },
  { id: 'prsAndCodeReview', label: '4. Pull Request & Peer Code Review', maxMarks: 10 },
  { id: 'ciPipeline', label: '5. GitHub Actions CI/CD Validation', maxMarks: 5 },
  { id: 'workingPageAndViva', label: '6. Working HTML5/CSS3/JS Output & Viva', maxMarks: 10 },
];

export interface RubricBreakdown {
  repoAndGitignore: number; // max 5
  conventionalCommits: number; // max 10
  branchingAndConflicts: number; // max 10
  prsAndCodeReview: number; // max 10
  ciPipeline: number; // max 5
  workingPageAndViva: number; // max 10
}

export interface SubmissionRecord {
  id: string;
  timestamp: string;
  officialEmail: string;
  regNo: string;
  studentName: string;
  department: string;
  exerciseTitle: string;
  branchName: string;
  filePath: string;
  repoUrl: string;
  status: 'Submitted' | 'Evaluated' | 'Needs Revision';
  sourceCode: string;
  rubric: RubricBreakdown;
  rubricScores?: Record<string, number>;
  rubricCriteriaSnapshot?: RubricCriterion[];
  maxMarks?: number;
  totalMarks: number;
  facultyRemarks: string;
}

export interface FacultyAuthConfig {
  username: string;
  passwordHash: string;
  officialEmail: string;
}

export interface LabSettings {
  repoUrl: string;
  appsScriptUrl: string;
  programRepos?: Record<string, string>;
  prefixBranchWithProgram?: boolean;
  rubricCriteria?: RubricCriterion[];
  portalOpenAt?: string;
  portalCloseAt?: string;
  sebEnabled?: boolean;
  sebWindowMode?: 'kiosk' | 'fullscreen';
  sebQuitPasswordHash?: string;
  sebConfigUrl?: string;
  sebPortalUrl?: string;
}

export interface PortalWindowStatus {
  hasSchedule: boolean;
  state: 'open' | 'before_open' | 'closed';
  openAtIso: string;
  closeAtIso: string;
  openLabel: string;
  closeLabel: string;
  message: string;
}

export interface PortalSheetConfig {
  repoUrl: string;
  programRepos: Record<string, string>;
  prefixBranchWithProgram: boolean;
  portalOpenAt: string;
  portalCloseAt: string;
  sebEnabled: boolean;
  sebWindowMode: 'kiosk' | 'fullscreen';
  sebQuitPasswordHash: string;
  sebConfigUrl: string;
  sebPortalUrl: string;
}

export const DEFAULT_PLACEHOLDER_REPO_URL = 'https://github.com/faculty/PatientTracker-MCA';

export const ENV_APPS_SCRIPT_URL: string = (
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_APPS_SCRIPT_URL) ||
  ''
).trim();

const FACULTY_AUTH_KEY = 'pt_mca_faculty_auth_v1';
const LAB_SETTINGS_KEY = 'pt_mca_lab_settings_v1';
const STUDENTS_ROSTER_KEY = 'pt_mca_students_roster_v1';
const SUBMISSIONS_KEY = 'pt_mca_submissions_v1';
const RUBRIC_CRITERIA_KEY = 'pt_mca_rubric_criteria_v1';

export function getRubricMaxTotal(criteria: RubricCriterion[]): number {
  return criteria.reduce((sum, c) => sum + Math.max(0, Number(c.maxMarks) || 0), 0);
}

export function loadRubricCriteria(): RubricCriterion[] {
  try {
    const raw = localStorage.getItem(RUBRIC_CRITERIA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RubricCriterion[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((c, idx) => ({
          id: String(c.id || `criterion_${idx + 1}`),
          label: String(c.label || `Criterion ${idx + 1}`),
          maxMarks: Math.max(1, Number(c.maxMarks) || 1),
        }));
      }
    }
    const settings = loadLabSettings();
    if (Array.isArray(settings.rubricCriteria) && settings.rubricCriteria.length > 0) {
      return settings.rubricCriteria;
    }
  } catch {
    // ignore
  }
  return DEFAULT_RUBRIC_CRITERIA.map((c) => ({ ...c }));
}

export function saveRubricCriteria(criteria: RubricCriterion[]): void {
  const cleaned = criteria
    .map((c, idx) => ({
      id: String(c.id || `criterion_${idx + 1}`).trim() || `criterion_${idx + 1}`,
      label: String(c.label || `Criterion ${idx + 1}`).trim() || `Criterion ${idx + 1}`,
      maxMarks: Math.max(1, Math.round(Number(c.maxMarks) || 1)),
    }))
    .filter((c) => c.label.length > 0);
  const finalCriteria = cleaned.length > 0 ? cleaned : DEFAULT_RUBRIC_CRITERIA.map((c) => ({ ...c }));
  localStorage.setItem(RUBRIC_CRITERIA_KEY, JSON.stringify(finalCriteria));
  const settings = loadLabSettings();
  saveLabSettings({ ...settings, rubricCriteria: finalCriteria });
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getFacultyAuth(): Promise<FacultyAuthConfig> {
  try {
    const raw = localStorage.getItem(FACULTY_AUTH_KEY);
    if (raw) {
      return JSON.parse(raw) as FacultyAuthConfig;
    }
  } catch {
    // ignore
  }
  const defaultHash = await sha256Hex('Admin@123');
  const initial: FacultyAuthConfig = {
    username: 'faculty',
    passwordHash: defaultHash,
    officialEmail: 'faculty@college.edu',
  };
  localStorage.setItem(FACULTY_AUTH_KEY, JSON.stringify(initial));
  return initial;
}

export async function updateFacultyPassword(newPassword: string, officialEmail?: string): Promise<void> {
  const current = await getFacultyAuth();
  const nextHash = await sha256Hex(newPassword);
  const updated: FacultyAuthConfig = {
    ...current,
    passwordHash: nextHash,
    officialEmail: officialEmail?.trim() || current.officialEmail,
  };
  localStorage.setItem(FACULTY_AUTH_KEY, JSON.stringify(updated));
}

export async function updateFacultyEmail(officialEmail: string): Promise<void> {
  const current = await getFacultyAuth();
  localStorage.setItem(
    FACULTY_AUTH_KEY,
    JSON.stringify({ ...current, officialEmail: officialEmail.trim() })
  );
}

export function loadLabSettings(): LabSettings {
  try {
    const raw = localStorage.getItem(LAB_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LabSettings;
      return {
        ...parsed,
        repoUrl: parsed.repoUrl || DEFAULT_PLACEHOLDER_REPO_URL,
        appsScriptUrl: ENV_APPS_SCRIPT_URL || (parsed.appsScriptUrl || '').trim(),
      };
    }
  } catch {
    // ignore
  }
  return {
    repoUrl: DEFAULT_PLACEHOLDER_REPO_URL,
    appsScriptUrl: ENV_APPS_SCRIPT_URL,
  };
}

export function saveLabSettings(settings: LabSettings): void {
  localStorage.setItem(
    LAB_SETTINGS_KEY,
    JSON.stringify({
      ...settings,
      appsScriptUrl: ENV_APPS_SCRIPT_URL || (settings.appsScriptUrl || '').trim(),
    })
  );
}

export function formatScheduleDateTime(iso?: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (isNaN(ms)) return '';
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDateTimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDateTimeLocalValue(val: string): string {
  const clean = val.trim();
  if (!clean) return '';
  const d = new Date(clean);
  if (isNaN(d.getTime())) return '';
  return d.toISOString();
}

export function evaluatePortalWindow(
  settings?: Pick<LabSettings, 'portalOpenAt' | 'portalCloseAt'>,
  nowMs = Date.now()
): PortalWindowStatus {
  const s = settings || loadLabSettings();
  const openAtIso = (s.portalOpenAt || '').trim();
  const closeAtIso = (s.portalCloseAt || '').trim();
  const openMs = openAtIso ? Date.parse(openAtIso) : NaN;
  const closeMs = closeAtIso ? Date.parse(closeAtIso) : NaN;
  const hasOpen = !isNaN(openMs);
  const hasClose = !isNaN(closeMs);
  const hasSchedule = hasOpen || hasClose;
  const openLabel = hasOpen ? formatScheduleDateTime(openAtIso) : 'Immediate';
  const closeLabel = hasClose ? formatScheduleDateTime(closeAtIso) : 'No deadline';

  if (!hasSchedule) {
    return {
      hasSchedule: false,
      state: 'open',
      openAtIso: '',
      closeAtIso: '',
      openLabel: 'Always Open',
      closeLabel: 'No Time Limit',
      message: 'Student portal is open (no time restriction configured).',
    };
  }

  if (hasOpen && nowMs < openMs) {
    return {
      hasSchedule: true,
      state: 'before_open',
      openAtIso,
      closeAtIso: hasClose ? closeAtIso : '',
      openLabel,
      closeLabel,
      message: `Student portal opens on ${openLabel}${hasClose ? ` and closes on ${closeLabel}` : ''}. Coding and submission are locked until the opening time.`,
    };
  }

  if (hasClose && nowMs > closeMs) {
    return {
      hasSchedule: true,
      state: 'closed',
      openAtIso: hasOpen ? openAtIso : '',
      closeAtIso,
      openLabel,
      closeLabel,
      message: `Student portal closed on ${closeLabel}. Code editing, GitHub submission, and saving to the Google Sheet are now locked.`,
    };
  }

  return {
    hasSchedule: true,
    state: 'open',
    openAtIso: hasOpen ? openAtIso : '',
    closeAtIso: hasClose ? closeAtIso : '',
    openLabel,
    closeLabel,
    message: hasClose
      ? `Submission window is open until ${closeLabel}.`
      : `Submission window opened on ${openLabel}.`,
  };
}

export function parseGitHubRepoUrl(url: string): { owner: string; repo: string } | null {
  const clean = url.trim().replace(/\.git$/, '');
  const match = clean.match(/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i);
  if (match) {
    return { owner: match[1], repo: match[2] };
  }
  const shortMatch = clean.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }
  return null;
}

export function toProgramSlug(program: string): string {
  const cleaned = program
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (cleaned || 'mca').slice(0, 28).replace(/-+$/, '');
}

export function resolveRepoForProgram(program: string, settings?: LabSettings): string {
  const s = settings || loadLabSettings();
  const cleanProg = program.trim().toLowerCase();
  if (cleanProg && s.programRepos) {
    for (const [key, val] of Object.entries(s.programRepos)) {
      if (key.trim().toLowerCase() === cleanProg && val?.trim()) {
        const parsed = parseGitHubRepoUrl(val);
        return parsed ? `https://github.com/${parsed.owner}/${parsed.repo}` : val.trim();
      }
    }
  }
  const parsedDefault = parseGitHubRepoUrl(s.repoUrl || '');
  return parsedDefault
    ? `https://github.com/${parsedDefault.owner}/${parsedDefault.repo}`
    : s.repoUrl || 'https://github.com/faculty/PatientTracker-MCA';
}

export function resolveStudentBranchName(
  baseBranch: string,
  program: string,
  settings?: LabSettings
): string {
  const s = settings || loadLabSettings();
  const clean = baseBranch.trim();
  const progPrefix = program.trim() ? `${toProgramSlug(program)}/` : '';
  const stripped =
    progPrefix && clean.toLowerCase().startsWith(progPrefix.toLowerCase())
      ? clean.slice(progPrefix.length)
      : clean;
  if (s.prefixBranchWithProgram && progPrefix) {
    return `${progPrefix}${stripped}`;
  }
  return stripped;
}

export function buildDefaultStudentRoster(): StudentRecord[] {
  const t1 = TASKS_54[0];
  const t2 = TASKS_54[20];
  const t3 = TASKS_54[36];
  return [
    {
      email: 'ananya.mca@college.edu',
      regNo: '24MCA001',
      name: 'Ananya Sharma',
      department: 'MCA',
      rollNo: t1.rollNo,
      exerciseTitle: `Ex ${t1.rollLabel}: ${t1.summary}`,
      moduleBranch: t1.moduleBranch,
      branchName: t1.branchName,
      filePath: t1.filePath,
    },
    {
      email: 'karthik.mca@college.edu',
      regNo: '24MCA021',
      name: 'Karthik Verma',
      department: 'MCA',
      rollNo: t2.rollNo,
      exerciseTitle: `Ex ${t2.rollLabel}: ${t2.summary}`,
      moduleBranch: t2.moduleBranch,
      branchName: t2.branchName,
      filePath: t2.filePath,
    },
    {
      email: 'priya.mca@college.edu',
      regNo: '24MCA037',
      name: 'Priya Nair',
      department: 'MCA',
      rollNo: t3.rollNo,
      exerciseTitle: `Ex ${t3.rollLabel}: ${t3.summary}`,
      moduleBranch: t3.moduleBranch,
      branchName: t3.branchName,
      filePath: t3.filePath,
    },
  ];
}

export function loadStudentRoster(): StudentRecord[] {
  try {
    const raw = localStorage.getItem(STUDENTS_ROSTER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudentRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  const defaults = buildDefaultStudentRoster();
  localStorage.setItem(STUDENTS_ROSTER_KEY, JSON.stringify(defaults));
  return defaults;
}

export function saveStudentRoster(roster: StudentRecord[]): void {
  localStorage.setItem(STUDENTS_ROSTER_KEY, JSON.stringify(roster));
}

export function loadSubmissions(): SubmissionRecord[] {
  try {
    const raw = localStorage.getItem(SUBMISSIONS_KEY);
    if (raw) return JSON.parse(raw) as SubmissionRecord[];
  } catch {
    // ignore
  }
  return [];
}

export function saveSubmissions(list: SubmissionRecord[]): void {
  localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(list));
}

function parseFieldSpecsJson(raw: unknown): ExerciseFormGuide[] | undefined {
  if (!raw) return undefined;
  if (Array.isArray(raw)) {
    return raw.length > 0 ? (raw as ExerciseFormGuide[]) : undefined;
  }
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((g, gi) => ({
        id: String(g?.id || `form_${gi + 1}`),
        sectionTitle: String(g?.sectionTitle || `Form ${gi + 1}`),
        screenFiles: String(g?.screenFiles || ''),
        jsonStore: String(g?.jsonStore || 'records'),
        fields: Array.isArray(g?.fields)
          ? g.fields.map((f: Record<string, unknown>) => ({
              fieldLabel: String(f?.fieldLabel || ''),
              jsonKeyOrId: String(f?.jsonKeyOrId || ''),
              htmlElement: String(f?.htmlElement || '<input type="text">'),
              validationRule: String(f?.validationRule || ''),
            }))
          : [],
      }));
    }
  } catch {
    // ignore malformed field specs JSON
  }
  return undefined;
}

interface ParsedSummaryHint {
  summary?: string;
  validationHint?: string;
  jsonStore?: string;
  jsonKeys?: string[];
}

function parseSummaryHint(raw: unknown): ParsedSummaryHint {
  if (!raw || typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      return {
        summary: typeof obj.summary === 'string' ? obj.summary : undefined,
        validationHint: typeof obj.validationHint === 'string' ? obj.validationHint : undefined,
        jsonStore: typeof obj.jsonStore === 'string' ? obj.jsonStore : undefined,
        jsonKeys: Array.isArray(obj.jsonKeys)
          ? obj.jsonKeys.map((k) => String(k)).filter(Boolean)
          : undefined,
      };
    } catch {
      // treat as plain summary text
    }
  }
  return { summary: trimmed };
}

function serializeSummaryHint(stu: StudentRecord): string {
  if (
    !stu.customSummary &&
    !stu.customValidationHint &&
    !stu.customJsonStore &&
    (!stu.customJsonKeys || stu.customJsonKeys.length === 0)
  ) {
    return '';
  }
  return JSON.stringify({
    summary: stu.customSummary || '',
    validationHint: stu.customValidationHint || '',
    jsonStore: stu.customJsonStore || '',
    jsonKeys: stu.customJsonKeys || [],
  });
}

export function resolveStudentRollNo(
  rawRoll: unknown,
  filePath: string,
  exerciseTitle: string,
  fallbackRoll: number
): number {
  const numRoll = Number(rawRoll);
  const validRawRoll = !isNaN(numRoll) && numRoll >= 1 ? numRoll : NaN;
  const exMatch = String(exerciseTitle || '').match(/\bEx\s+(\d+)\s*:/i);
  const titleRoll = exMatch ? Number(exMatch[1]) : NaN;
  const cleanFile = String(filePath || '').trim().toLowerCase();
  const fileMatches = cleanFile
    ? TASKS_54.filter((t) => t.filePath.toLowerCase() === cleanFile)
    : [];

  if (fileMatches.length > 0) {
    if (!isNaN(validRawRoll) && fileMatches.some((t) => t.rollNo === validRawRoll)) {
      return validRawRoll;
    }
    if (!isNaN(titleRoll) && fileMatches.some((t) => t.rollNo === titleRoll)) {
      return titleRoll;
    }
    return fileMatches[0].rollNo;
  }

  if (!isNaN(titleRoll) && TASKS_54.some((t) => t.rollNo === titleRoll)) {
    return titleRoll;
  }
  if (!isNaN(validRawRoll)) {
    return validRawRoll;
  }
  return fallbackRoll;
}

export function normalizeStudentRecord(stu: StudentRecord): StudentRecord {
  const fixedRoll = resolveStudentRollNo(
    stu.rollNo,
    stu.filePath,
    stu.exerciseTitle,
    stu.rollNo || 1
  );
  if (fixedRoll === stu.rollNo) return stu;
  return { ...stu, rollNo: fixedRoll };
}

export async function verifyStudentWithSheetOrLocal(
  email: string,
  regNo: string,
  appsScriptUrl: string
): Promise<StudentRecord | null> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanReg = regNo.trim().toUpperCase();
  const localRoster = loadStudentRoster();

  if (appsScriptUrl.trim()) {
    try {
      const cleanUrl = appsScriptUrl.trim();
      const sep = cleanUrl.includes('?') ? '&' : '?';
      const url = `${cleanUrl}${sep}action=verifyStudent&email=${encodeURIComponent(cleanEmail)}&regNo=${encodeURIComponent(cleanReg)}&_ts=${Date.now()}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          found?: boolean;
          student?: {
            Email?: string;
            RegNo?: string;
            Name?: string;
            Department?: string;
            RollNo?: number;
            ExerciseTitle?: string;
            FilePath?: string;
            ModuleBranch?: string;
            BranchName?: string;
            StarterCode?: string;
            SummaryHint?: string;
            FieldSpecsJson?: string;
          };
        };
        if (!data.found || !data.student) {
          return null;
        }
        // Merge with faculty's mapped exercise/branch if present in Sheet or local roster
        const mapped = localRoster.find(
          (s) =>
            s.email.toLowerCase() === cleanEmail ||
            s.regNo.toUpperCase() === cleanReg
        );
        const sheetExerciseTitle = String(data.student.ExerciseTitle || '').trim();
        const sheetFilePath = String(data.student.FilePath || '').trim();
        const resolvedRoll = resolveStudentRollNo(
          data.student.RollNo,
          sheetFilePath || mapped?.filePath || '',
          sheetExerciseTitle || mapped?.exerciseTitle || '',
          mapped?.rollNo || 1
        );
        const fallbackTask =
          TASKS_54.find((t) => t.rollNo === resolvedRoll) ||
          TASKS_54[(resolvedRoll - 1) % TASKS_54.length] ||
          TASKS_54[0];
        const resolvedDepartment =
          data.student.Department || mapped?.department || 'MCA';
        const settings = loadLabSettings();
        const sheetModuleBranch = String(data.student.ModuleBranch || '').trim();
        const sheetBranchName = String(data.student.BranchName || '').trim();
        const sheetStarterCode = String(data.student.StarterCode || '');
        const sheetSummary = parseSummaryHint(data.student.SummaryHint);
        const sheetSpecs = parseFieldSpecsJson(data.student.FieldSpecsJson);

        const baseBranch = sheetBranchName || mapped?.branchName || fallbackTask.branchName;
        return {
          email: data.student.Email || cleanEmail,
          regNo: data.student.RegNo || cleanReg,
          name: data.student.Name || mapped?.name || 'Student',
          department: resolvedDepartment,
          rollNo: resolvedRoll,
          exerciseTitle:
            sheetExerciseTitle ||
            mapped?.exerciseTitle ||
            `Ex ${fallbackTask.rollLabel}: ${fallbackTask.summary}`,
          moduleBranch:
            sheetModuleBranch || mapped?.moduleBranch || fallbackTask.moduleBranch,
          branchName: resolveStudentBranchName(baseBranch, resolvedDepartment, settings),
          filePath: sheetFilePath || mapped?.filePath || fallbackTask.filePath,
          customSummary: sheetSummary.summary ?? mapped?.customSummary,
          customValidationHint: sheetSummary.validationHint ?? mapped?.customValidationHint,
          customJsonStore: sheetSummary.jsonStore ?? mapped?.customJsonStore,
          customJsonKeys: sheetSummary.jsonKeys ?? mapped?.customJsonKeys,
          customStarterCode: sheetStarterCode || mapped?.customStarterCode,
          fieldSpecs: sheetSpecs || mapped?.fieldSpecs,
        };
      }
    } catch {
      // Fall back to local roster if network call fails
    }
  }

  const localMatch =
    localRoster.find(
      (s) =>
        s.email.toLowerCase() === cleanEmail &&
        s.regNo.toUpperCase() === cleanReg
    ) || null;
  if (!localMatch) return null;
  const settings = loadLabSettings();
  return {
    ...localMatch,
    branchName: resolveStudentBranchName(localMatch.branchName, localMatch.department, settings),
  };
}

export interface SheetRosterSyncResult {
  synced: boolean;
  count: number;
  roster: StudentRecord[];
  needsScriptUpdate?: boolean;
  message: string;
}

export async function syncRosterFromGoogleSheet(
  appsScriptUrl: string
): Promise<SheetRosterSyncResult> {
  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) {
    return {
      synced: false,
      count: 0,
      roster: loadStudentRoster(),
      message: 'Enter a Google Apps Script Web App URL to sync students.',
    };
  }

  const sep = cleanUrl.includes('?') ? '&' : '?';
  const res = await fetch(`${cleanUrl}${sep}action=listStudents&_ts=${Date.now()}`);
  if (!res.ok) {
    throw new Error(`Google Sheet request failed (${res.status}).`);
  }

  const data = (await res.json()) as {
    ok?: boolean;
    students?: Array<{
      rowIndex?: number;
      Email?: string;
      RegNo?: string;
      Name?: string;
      Department?: string;
      RollNo?: number;
      ExerciseTitle?: string;
      FilePath?: string;
      ModuleBranch?: string;
      BranchName?: string;
      StarterCode?: string;
      SummaryHint?: string;
      FieldSpecsJson?: string;
    }>;
  };

  if (!Array.isArray(data.students)) {
    return {
      synced: false,
      count: 0,
      roster: loadStudentRoster(),
      needsScriptUpdate: true,
      message:
        'Connected to Google Apps Script, but it does not yet include the listStudents endpoint. Update your Apps Script from the code below, deploy a New Version, and click Sync from Google Sheet.',
    };
  }

  const existingRoster = loadStudentRoster();
  const mapped: StudentRecord[] = [];

  const settings = loadLabSettings();
  data.students.forEach((row, idx) => {
    const email = String(row.Email || '').trim().toLowerCase();
    const regNo = String(row.RegNo || '').trim().toUpperCase();
    if (!email && !regNo) return;

    const prev = existingRoster.find(
      (s) =>
        (email && s.email.toLowerCase() === email) ||
        (regNo && s.regNo.toUpperCase() === regNo)
    );

    const sheetTitle = String(row.ExerciseTitle || '').trim();
    const sheetFile = String(row.FilePath || '').trim();
    const targetRoll = resolveStudentRollNo(
      row.RollNo || row.rowIndex,
      sheetFile || prev?.filePath || '',
      sheetTitle || prev?.exerciseTitle || '',
      prev?.rollNo || idx + 1
    );
    const task =
      TASKS_54.find((t) => t.rollNo === targetRoll) ||
      TASKS_54[(targetRoll - 1) % TASKS_54.length] ||
      TASKS_54[idx % TASKS_54.length];
    const department = String(row.Department || prev?.department || 'MCA').trim();

    const sheetModBranch = String(row.ModuleBranch || '').trim();
    const sheetBranch = String(row.BranchName || '').trim();
    const sheetStarter = String(row.StarterCode || '');
    const sheetSummary = parseSummaryHint(row.SummaryHint);
    const sheetSpecs = parseFieldSpecsJson(row.FieldSpecsJson);

    const baseBranch = sheetBranch || prev?.branchName || task.branchName;

    mapped.push({
      email,
      regNo,
      name: String(row.Name || prev?.name || `Student ${idx + 1}`).trim(),
      department,
      rollNo: targetRoll,
      exerciseTitle: sheetTitle || prev?.exerciseTitle || `Ex ${task.rollLabel}: ${task.summary}`,
      moduleBranch: sheetModBranch || prev?.moduleBranch || task.moduleBranch,
      branchName: resolveStudentBranchName(baseBranch, department, settings),
      filePath: sheetFile || prev?.filePath || task.filePath,
      customSummary: sheetSummary.summary ?? prev?.customSummary,
      customValidationHint: sheetSummary.validationHint ?? prev?.customValidationHint,
      customJsonStore: sheetSummary.jsonStore ?? prev?.customJsonStore,
      customJsonKeys: sheetSummary.jsonKeys ?? prev?.customJsonKeys,
      customStarterCode: sheetStarter || prev?.customStarterCode,
      fieldSpecs: sheetSpecs || prev?.fieldSpecs,
    });
  });

  if (mapped.length === 0) {
    return {
      synced: false,
      count: 0,
      roster: existingRoster,
      message: 'The students tab in your Google Sheet appears empty.',
    };
  }

  saveStudentRoster(mapped);
  return {
    synced: true,
    count: mapped.length,
    roster: mapped,
    message: `Synced ${mapped.length} student(s) and mapped exercises from Google Sheet.`,
  };
}

export interface ExportRosterResult {
  syncedToSheet: boolean;
  count: number;
  reason?: 'no_url' | 'network_error' | 'needs_script_update' | 'script_error';
  message?: string;
}

export async function exportRosterToGoogleSheet(
  roster: StudentRecord[],
  appsScriptUrl: string
): Promise<ExportRosterResult> {
  const normalized = roster.map(normalizeStudentRecord);
  saveStudentRoster(normalized);
  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) {
    return {
      syncedToSheet: false,
      count: normalized.length,
      reason: 'no_url',
      message:
        'Configure your Google Apps Script Web App URL (or VITE_APPS_SCRIPT_URL secret) first to export exercises & field specs to Google Sheets.',
    };
  }

  const payloadRows = normalized.map((s) => ({
    Email: s.email,
    RegNo: s.regNo,
    Name: s.name,
    Department: s.department,
    RollNo: s.rollNo,
    ExerciseTitle: s.exerciseTitle,
    FilePath: s.filePath,
    ModuleBranch: s.moduleBranch,
    BranchName: s.branchName,
    StarterCode: s.customStarterCode || '',
    SummaryHint: serializeSummaryHint(s),
    FieldSpecsJson: s.fieldSpecs && s.fieldSpecs.length > 0 ? JSON.stringify(s.fieldSpecs) : '',
  }));

  const bodyStr = JSON.stringify({
    action: 'saveStudents',
    students: payloadRows,
  });

  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: bodyStr,
    });
    if (!res.ok) {
      return {
        syncedToSheet: false,
        count: normalized.length,
        reason: 'network_error',
        message: `Google Apps Script returned HTTP ${res.status}. Verify the Web App is deployed with access set to "Anyone".`,
      };
    }
    const text = await res.text();
    let json: { ok?: boolean; action?: string; savedCount?: number; error?: string } | null = null;
    try {
      json = JSON.parse(text) as {
        ok?: boolean;
        action?: string;
        savedCount?: number;
        error?: string;
      };
    } catch {
      return {
        syncedToSheet: false,
        count: normalized.length,
        reason: 'script_error',
        message:
          'Google Apps Script returned an HTML/error page instead of JSON. Re-check your code.js deployment and permissions ("Execute as: Me", "Who has access: Anyone").',
      };
    }
    if (json && json.ok === false) {
      return {
        syncedToSheet: false,
        count: normalized.length,
        reason: 'script_error',
        message: json.error || 'Google Apps Script reported an error while saving students.',
      };
    }
    if (!json || json.action !== 'saveStudents') {
      return {
        syncedToSheet: false,
        count: normalized.length,
        reason: 'needs_script_update',
        message:
          'Your deployed Google Apps Script web app is still running an older version without the "saveStudents" handler. Copy the updated code.js from Tab 1 and click Deploy → Manage deployments → Edit → New version in Google Apps Script.',
      };
    }
    return {
      syncedToSheet: true,
      count: typeof json.savedCount === 'number' ? json.savedCount : normalized.length,
    };
  } catch {
    // Fallback to no-cors POST followed by read-back verification via GET listStudents
    try {
      await fetch(cleanUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyStr,
      });
      await new Promise((r) => setTimeout(r, 700));
      const sep = cleanUrl.includes('?') ? '&' : '?';
      const verifyRes = await fetch(`${cleanUrl}${sep}action=listStudents&_ts=${Date.now()}`);
      if (verifyRes.ok) {
        const verifyData = (await verifyRes.json()) as {
          scriptVersion?: string;
          students?: Array<{ RegNo?: string; FieldSpecsJson?: string; ExerciseTitle?: string }>;
        };
        if (verifyData.scriptVersion) {
          return { syncedToSheet: true, count: normalized.length };
        }
        return {
          syncedToSheet: false,
          count: normalized.length,
          reason: 'needs_script_update',
          message:
            'Your deployed Google Apps Script web app is still running an older version. Copy the updated code.js from Tab 1 and click Deploy → Manage deployments → Edit → New version in Google Apps Script.',
        };
      }
      return {
        syncedToSheet: false,
        count: normalized.length,
        reason: 'network_error',
        message: 'Unable to verify Google Sheet update. Check your Apps Script Web App URL.',
      };
    } catch {
      return {
        syncedToSheet: false,
        count: normalized.length,
        reason: 'network_error',
        message: 'Network error while exporting to Google Sheet. Check your Apps Script URL.',
      };
    }
  }
}

export function distributeRubricFallback(totalMarks: number): RubricBreakdown {
  const maxes: Array<{ key: keyof RubricBreakdown; max: number }> = [
    { key: 'repoAndGitignore', max: 5 },
    { key: 'conventionalCommits', max: 10 },
    { key: 'branchingAndConflicts', max: 10 },
    { key: 'prsAndCodeReview', max: 10 },
    { key: 'ciPipeline', max: 5 },
    { key: 'workingPageAndViva', max: 10 },
  ];
  const clamped = Math.max(0, Math.min(50, Math.round(totalMarks)));
  if (clamped >= 50) {
    return {
      repoAndGitignore: 5,
      conventionalCommits: 10,
      branchingAndConflicts: 10,
      prsAndCodeReview: 10,
      ciPipeline: 5,
      workingPageAndViva: 10,
    };
  }
  const out: RubricBreakdown = {
    repoAndGitignore: 0,
    conventionalCommits: 0,
    branchingAndConflicts: 0,
    prsAndCodeReview: 0,
    ciPipeline: 0,
    workingPageAndViva: 0,
  };
  let remaining = clamped;
  for (let i = 0; i < maxes.length; i++) {
    const { key, max } = maxes[i];
    const share = i === maxes.length - 1 ? remaining : Math.min(max, Math.round((clamped * max) / 50));
    const bounded = Math.max(0, Math.min(max, Math.min(remaining, share)));
    out[key] = bounded;
    remaining -= bounded;
  }
  for (const { key, max } of maxes) {
    if (remaining <= 0) break;
    const room = max - out[key];
    if (room > 0) {
      const add = Math.min(room, remaining);
      out[key] += add;
      remaining -= add;
    }
  }
  return out;
}

interface ParsedRubricPayload {
  rubric: RubricBreakdown;
  rubricScores?: Record<string, number>;
  rubricCriteriaSnapshot?: RubricCriterion[];
  maxMarks?: number;
}

function toLegacyRubric(scores: Record<string, number>): RubricBreakdown {
  return {
    repoAndGitignore: Number(scores.repoAndGitignore) || 0,
    conventionalCommits: Number(scores.conventionalCommits) || 0,
    branchingAndConflicts: Number(scores.branchingAndConflicts) || 0,
    prsAndCodeReview: Number(scores.prsAndCodeReview) || 0,
    ciPipeline: Number(scores.ciPipeline) || 0,
    workingPageAndViva: Number(scores.workingPageAndViva) || 0,
  };
}

function parseRubricJson(raw: unknown): ParsedRubricPayload | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== 'object' || parsed === null) return null;
    if (parsed.scores && typeof parsed.scores === 'object') {
      const scoresObj = parsed.scores as Record<string, unknown>;
      const scores: Record<string, number> = {};
      for (const [k, v] of Object.entries(scoresObj)) {
        scores[k] = Number(v) || 0;
      }
      const criteria = Array.isArray(parsed.criteria)
        ? (parsed.criteria as RubricCriterion[]).map((c, idx) => ({
            id: String(c.id || `criterion_${idx + 1}`),
            label: String(c.label || `Criterion ${idx + 1}`),
            maxMarks: Math.max(1, Number(c.maxMarks) || 1),
          }))
        : undefined;
      const maxMarks =
        typeof parsed.maxMarks === 'number'
          ? parsed.maxMarks
          : criteria
            ? getRubricMaxTotal(criteria)
            : undefined;
      return {
        rubric: toLegacyRubric(scores),
        rubricScores: scores,
        rubricCriteriaSnapshot: criteria,
        maxMarks,
      };
    }
    const flatScores: Record<string, number> = {
      repoAndGitignore: Number(parsed.repoAndGitignore) || 0,
      conventionalCommits: Number(parsed.conventionalCommits) || 0,
      branchingAndConflicts: Number(parsed.branchingAndConflicts) || 0,
      prsAndCodeReview: Number(parsed.prsAndCodeReview) || 0,
      ciPipeline: Number(parsed.ciPipeline) || 0,
      workingPageAndViva: Number(parsed.workingPageAndViva) || 0,
    };
    return {
      rubric: toLegacyRubric(flatScores),
      rubricScores: flatScores,
    };
  } catch {
    return null;
  }
}

function hasAnyRubricMarks(r: RubricBreakdown, scores?: Record<string, number>): boolean {
  if (scores && Object.values(scores).some((v) => Number(v) > 0)) return true;
  return (
    r.repoAndGitignore +
      r.conventionalCommits +
      r.branchingAndConflicts +
      r.prsAndCodeReview +
      r.ciPipeline +
      r.workingPageAndViva >
    0
  );
}

export async function syncRubricFromGoogleSheet(
  appsScriptUrl: string
): Promise<RubricCriterion[] | null> {
  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) return null;
  try {
    const sep = cleanUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${cleanUrl}${sep}action=listRubric&_ts=${Date.now()}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      rubric?: Array<{ id?: string; label?: string; maxMarks?: number | string }>;
    };
    if (!Array.isArray(data.rubric) || data.rubric.length === 0) {
      return null;
    }
    const normalized: RubricCriterion[] = data.rubric
      .map((item, idx) => ({
        id: String(item.id || `criterion_${idx + 1}`).trim() || `criterion_${idx + 1}`,
        label: String(item.label || `Criterion ${idx + 1}`).trim(),
        maxMarks: Math.max(1, Math.round(Number(item.maxMarks) || 1)),
      }))
      .filter((c) => c.label.length > 0);
    if (normalized.length === 0) return null;
    saveRubricCriteria(normalized);
    return loadRubricCriteria();
  } catch {
    return null;
  }
}

export async function saveRubricToSheetAndLocal(
  criteria: RubricCriterion[],
  appsScriptUrl: string
): Promise<{ syncedToSheet: boolean; reason?: 'no_url' | 'network_error' }> {
  saveRubricCriteria(criteria);
  const saved = loadRubricCriteria();
  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) {
    return { syncedToSheet: false, reason: 'no_url' };
  }
  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveRubric',
        criteria: saved,
      }),
    });
    return { syncedToSheet: true };
  } catch {
    return { syncedToSheet: false, reason: 'network_error' };
  }
}

export async function syncPortalConfigFromGoogleSheet(
  appsScriptUrl: string
): Promise<PortalSheetConfig | null> {
  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) return null;
  try {
    const sep = cleanUrl.includes('?') ? '&' : '?';
    let res = await fetch(`${cleanUrl}${sep}action=getPortalConfig&_ts=${Date.now()}`);
    if (!res.ok) return null;
    let data = (await res.json()) as {
      ok?: boolean;
      found?: boolean;
      repoUrl?: string;
      programRepos?: string | Record<string, string>;
      prefixBranchWithProgram?: string | boolean;
      portalOpenAt?: string;
      portalCloseAt?: string;
      sebEnabled?: string | boolean;
      sebWindowMode?: string;
      sebQuitPasswordHash?: string;
      sebConfigUrl?: string;
      sebPortalUrl?: string;
    };
    if (data.found === undefined) {
      res = await fetch(`${cleanUrl}${sep}action=getPortalSchedule&_ts=${Date.now()}`);
      if (!res.ok) return null;
      data = await res.json();
    }
    if (!data.ok || !data.found) return null;

    const cur = loadLabSettings();
    const rawRepo = String(data.repoUrl || '').trim();
    const parsedRepo = rawRepo ? parseGitHubRepoUrl(rawRepo) : null;
    const normalizedRepo = parsedRepo
      ? `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}`
      : rawRepo || cur.repoUrl;

    let parsedProgramRepos: Record<string, string> = cur.programRepos || {};
    if (typeof data.programRepos === 'string') {
      if (data.programRepos.trim()) {
        try {
          const obj = JSON.parse(data.programRepos);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            parsedProgramRepos = obj as Record<string, string>;
          }
        } catch {
          // ignore malformed programRepos JSON
        }
      } else {
        parsedProgramRepos = {};
      }
    } else if (data.programRepos && typeof data.programRepos === 'object') {
      parsedProgramRepos = data.programRepos;
    }

    const rawPrefix = data.prefixBranchWithProgram;
    const nextPrefix =
      rawPrefix === true || rawPrefix === '1' || rawPrefix === 'true'
        ? true
        : rawPrefix === false || rawPrefix === '0' || rawPrefix === 'false'
          ? false
          : Boolean(cur.prefixBranchWithProgram);

    const portalOpenAt = String(data.portalOpenAt || '').trim();
    const portalCloseAt = String(data.portalCloseAt || '').trim();

    const rawSeb = data.sebEnabled;
    const sebEnabled =
      rawSeb === true || rawSeb === '1' || rawSeb === 'true'
        ? true
        : rawSeb === false || rawSeb === '0' || rawSeb === 'false'
          ? false
          : Boolean(cur.sebEnabled);

    const sebWindowMode: 'kiosk' | 'fullscreen' =
      data.sebWindowMode === 'fullscreen' ? 'fullscreen' : data.sebWindowMode === 'kiosk' ? 'kiosk' : cur.sebWindowMode || 'kiosk';
    const sebQuitPasswordHash =
      data.sebQuitPasswordHash !== undefined
        ? String(data.sebQuitPasswordHash || '').trim().toUpperCase()
        : (cur.sebQuitPasswordHash || '');
    const sebConfigUrl =
      data.sebConfigUrl !== undefined
        ? String(data.sebConfigUrl || '').trim()
        : (cur.sebConfigUrl || '');
    const sebPortalUrl =
      data.sebPortalUrl !== undefined
        ? String(data.sebPortalUrl || '').trim()
        : (cur.sebPortalUrl || '');

    saveLabSettings({
      ...cur,
      repoUrl: normalizedRepo,
      programRepos: parsedProgramRepos,
      prefixBranchWithProgram: nextPrefix,
      portalOpenAt,
      portalCloseAt,
      sebEnabled,
      sebWindowMode,
      sebQuitPasswordHash,
      sebConfigUrl,
      sebPortalUrl,
    });

    return {
      repoUrl: normalizedRepo,
      programRepos: parsedProgramRepos,
      prefixBranchWithProgram: nextPrefix,
      portalOpenAt,
      portalCloseAt,
      sebEnabled,
      sebWindowMode,
      sebQuitPasswordHash,
      sebConfigUrl,
      sebPortalUrl,
    };
  } catch {
    return null;
  }
}

export async function savePortalConfigToSheetAndLocal(
  config: Partial<PortalSheetConfig>,
  appsScriptUrl: string
): Promise<{ syncedToSheet: boolean; reason?: 'no_url' | 'network_error' }> {
  const cur = loadLabSettings();
  const nextRepoUrl =
    config.repoUrl !== undefined ? config.repoUrl.trim() : cur.repoUrl;
  const nextProgramRepos =
    config.programRepos !== undefined ? config.programRepos : cur.programRepos || {};
  const nextPrefix =
    config.prefixBranchWithProgram !== undefined
      ? Boolean(config.prefixBranchWithProgram)
      : Boolean(cur.prefixBranchWithProgram);
  const nextOpenAt =
    config.portalOpenAt !== undefined ? config.portalOpenAt.trim() : cur.portalOpenAt || '';
  const nextCloseAt =
    config.portalCloseAt !== undefined ? config.portalCloseAt.trim() : cur.portalCloseAt || '';
  const nextSebEnabled =
    config.sebEnabled !== undefined ? Boolean(config.sebEnabled) : Boolean(cur.sebEnabled);
  const nextSebMode: 'kiosk' | 'fullscreen' =
    config.sebWindowMode !== undefined ? config.sebWindowMode : cur.sebWindowMode || 'kiosk';
  const nextSebQuitHash =
    config.sebQuitPasswordHash !== undefined
      ? config.sebQuitPasswordHash.trim().toUpperCase()
      : cur.sebQuitPasswordHash || '';
  const nextSebConfigUrl =
    config.sebConfigUrl !== undefined ? config.sebConfigUrl.trim() : cur.sebConfigUrl || '';
  const nextSebPortalUrl =
    config.sebPortalUrl !== undefined ? config.sebPortalUrl.trim() : cur.sebPortalUrl || '';

  saveLabSettings({
    ...cur,
    appsScriptUrl: appsScriptUrl.trim() || cur.appsScriptUrl,
    repoUrl: nextRepoUrl,
    programRepos: nextProgramRepos,
    prefixBranchWithProgram: nextPrefix,
    portalOpenAt: nextOpenAt,
    portalCloseAt: nextCloseAt,
    sebEnabled: nextSebEnabled,
    sebWindowMode: nextSebMode,
    sebQuitPasswordHash: nextSebQuitHash,
    sebConfigUrl: nextSebConfigUrl,
    sebPortalUrl: nextSebPortalUrl,
  });

  const cleanUrl = (appsScriptUrl || cur.appsScriptUrl || '').trim();
  if (!cleanUrl) {
    return { syncedToSheet: false, reason: 'no_url' };
  }
  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'savePortalConfig',
        repoUrl: nextRepoUrl,
        programRepos: JSON.stringify(nextProgramRepos),
        prefixBranchWithProgram: nextPrefix ? '1' : '0',
        portalOpenAt: nextOpenAt,
        portalCloseAt: nextCloseAt,
        sebEnabled: nextSebEnabled ? '1' : '0',
        sebWindowMode: nextSebMode,
        sebQuitPasswordHash: nextSebQuitHash,
        sebConfigUrl: nextSebConfigUrl,
        sebPortalUrl: nextSebPortalUrl,
      }),
    });
    return { syncedToSheet: true };
  } catch {
    return { syncedToSheet: false, reason: 'network_error' };
  }
}

export async function syncPortalScheduleFromGoogleSheet(
  appsScriptUrl: string
): Promise<{ portalOpenAt: string; portalCloseAt: string } | null> {
  const cfg = await syncPortalConfigFromGoogleSheet(appsScriptUrl);
  if (!cfg) return null;
  return { portalOpenAt: cfg.portalOpenAt, portalCloseAt: cfg.portalCloseAt };
}

export async function savePortalScheduleToSheetAndLocal(
  portalOpenAt: string,
  portalCloseAt: string,
  appsScriptUrl: string
): Promise<{ syncedToSheet: boolean; reason?: 'no_url' | 'network_error' }> {
  return savePortalConfigToSheetAndLocal({ portalOpenAt, portalCloseAt }, appsScriptUrl);
}

export async function syncSubmissionsFromGoogleSheet(
  appsScriptUrl: string
): Promise<SubmissionRecord[]> {
  const cleanUrl = appsScriptUrl.trim();
  const localSubs = loadSubmissions();
  if (!cleanUrl) return localSubs;

  try {
    const sep = cleanUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${cleanUrl}${sep}action=listSubmissions&_ts=${Date.now()}`);
    if (!res.ok) return localSubs;
    const data = (await res.json()) as {
      ok?: boolean;
      submissions?: Array<{
        Timestamp?: string;
        OfficialEmail?: string;
        RegNo?: string;
        StudentName?: string;
        ExerciseTitle?: string;
        Status?: string;
        SourceCode?: string;
        TotalMarks?: number | string;
        FacultyRemarks?: string;
        Branch?: string;
        FilePath?: string;
        RubricJson?: string;
      }>;
    };
    if (!Array.isArray(data.submissions)) return localSubs;

    const roster = loadStudentRoster();
    const repoUrl = loadLabSettings().repoUrl;
    const syncedList: SubmissionRecord[] = [];

    for (const row of data.submissions) {
      const email = String(row.OfficialEmail || '').trim().toLowerCase();
      const regNo = String(row.RegNo || '').trim().toUpperCase();
      if (!email && !regNo) continue;

      const rowExTitle = String(row.ExerciseTitle || '');
      const rowFilePath = String(row.FilePath || '');
      const rowStatus: SubmissionRecord['status'] =
        row.Status === 'Evaluated' || row.Status === 'Needs Revision'
          ? row.Status
          : 'Submitted';
      const parsedMarks = Number(row.TotalMarks);
      const hasMarks = !isNaN(parsedMarks) && row.TotalMarks !== '' && row.TotalMarks !== undefined;
      const rowRemarks = String(row.FacultyRemarks || '');
      const rowSource = String(row.SourceCode || '');
      const parsedRubricPayload = parseRubricJson(row.RubricJson);

      const studentMatch = roster.find(
        (s) =>
          (email && s.email.toLowerCase() === email) ||
          (regNo && s.regNo.toUpperCase() === regNo)
      );

      const prevLocal = localSubs.find(
        (s) =>
          (regNo &&
            s.regNo.toUpperCase() === regNo &&
            ((rowFilePath && s.filePath === rowFilePath) ||
              (rowExTitle && s.exerciseTitle === rowExTitle))) ||
          (s.officialEmail.toLowerCase() === email &&
            s.regNo.toUpperCase() === regNo &&
            s.exerciseTitle === rowExTitle)
      );

      const resolvedTotal = hasMarks ? parsedMarks : 0;
      const resolvedRubric =
        parsedRubricPayload?.rubric ||
        (rowStatus === 'Evaluated' && resolvedTotal > 0
          ? distributeRubricFallback(resolvedTotal)
          : {
              repoAndGitignore: 0,
              conventionalCommits: 0,
              branchingAndConflicts: 0,
              prsAndCodeReview: 0,
              ciPipeline: 0,
              workingPageAndViva: 0,
            });

      syncedList.push({
        id:
          prevLocal?.id ||
          `sheet_${regNo}_${Date.parse(String(row.Timestamp || '')) || syncedList.length}`,
        timestamp: String(row.Timestamp || new Date().toISOString()),
        officialEmail: email,
        regNo,
        studentName: String(row.StudentName || studentMatch?.name || prevLocal?.studentName || 'Student'),
        department: studentMatch?.department || prevLocal?.department || 'MCA',
        exerciseTitle: rowExTitle || studentMatch?.exerciseTitle || prevLocal?.exerciseTitle || '',
        branchName: String(
          row.Branch || studentMatch?.branchName || prevLocal?.branchName || 'main'
        ),
        filePath: rowFilePath || studentMatch?.filePath || prevLocal?.filePath || 'login/index.html',
        repoUrl,
        status: rowStatus,
        sourceCode: rowSource,
        rubric: resolvedRubric,
        rubricScores: parsedRubricPayload?.rubricScores,
        rubricCriteriaSnapshot: parsedRubricPayload?.rubricCriteriaSnapshot,
        maxMarks: parsedRubricPayload?.maxMarks,
        totalMarks: resolvedTotal,
        facultyRemarks: rowRemarks,
      });
    }

    saveSubmissions(syncedList);
    return syncedList;
  } catch {
    return localSubs;
  }
}

export async function syncSubmissionsFromGitHub(
  cfg: GitHubConfig,
  roster: StudentRecord[],
  branches: GitHubBranchInfo[],
  prs: GitHubPullRequest[]
): Promise<{ submissions: SubmissionRecord[]; syncedCount: number }> {
  const localSubs = loadSubmissions();
  if (!cfg.owner || !cfg.repo) {
    return { submissions: localSubs, syncedCount: 0 };
  }

  const branchSet = new Set(branches.map((b) => b.name));
  const prByBranch = new Map<string, GitHubPullRequest>();
  for (const pr of prs) {
    if (!prByBranch.has(pr.head.ref)) {
      prByBranch.set(pr.head.ref, pr);
    }
  }

  interface CandidateTarget {
    branchName: string;
    filePath: string;
    exerciseTitle: string;
    starterCode: string;
    student?: StudentRecord;
  }

  const candidateMap = new Map<string, CandidateTarget>();

  for (const stu of roster) {
    if (branchSet.has(stu.branchName) || prByBranch.has(stu.branchName)) {
      const task =
        TASKS_54.find((t) => t.branchName === stu.branchName || t.filePath === stu.filePath) ||
        TASKS_54[0];
      candidateMap.set(stu.branchName, {
        branchName: stu.branchName,
        filePath: stu.filePath,
        exerciseTitle: stu.exerciseTitle,
        starterCode: task.starterCode,
        student: stu,
      });
    }
  }

  for (const task of TASKS_54) {
    if (
      !candidateMap.has(task.branchName) &&
      (branchSet.has(task.branchName) || prByBranch.has(task.branchName))
    ) {
      candidateMap.set(task.branchName, {
        branchName: task.branchName,
        filePath: task.filePath,
        exerciseTitle: `Ex ${task.rollLabel}: ${task.summary}`,
        starterCode: task.starterCode,
      });
    }
  }

  const candidates = Array.from(candidateMap.values());
  if (candidates.length === 0) {
    return { submissions: localSubs, syncedCount: 0 };
  }

  const merged = [...localSubs];
  let syncedCount = 0;
  const repoUrl = `https://github.com/${cfg.owner}/${cfg.repo}`;

  const BATCH_SIZE = 6;
  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const batch = candidates.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (item) => {
        const pr = prByBranch.get(item.branchName);
        let remote: { content: string; sha: string } | null = null;
        if (branchSet.has(item.branchName)) {
          try {
            remote = await getFileContent(cfg, item.filePath, item.branchName);
          } catch {
            remote = null;
          }
        }
        if (!remote && pr?.head?.repo?.owner?.login && pr.head.repo.name) {
          try {
            const forkCfg: GitHubConfig = {
              owner: pr.head.repo.owner.login,
              repo: pr.head.repo.name,
              token: cfg.token,
            };
            remote = await getFileContent(forkCfg, item.filePath, pr.head.ref);
          } catch {
            remote = null;
          }
        }
        return { item, remote };
      })
    );

    for (const { item, remote } of results) {
      if (!remote) continue;
      const pr = prByBranch.get(item.branchName);
      const changedFromStarter = remote.content.trim() !== item.starterCode.trim();
      if (!changedFromStarter && !pr) continue;

      syncedCount++;
      const stu = item.student;
      const regNo = stu?.regNo || pr?.user?.login?.toUpperCase() || item.branchName.toUpperCase();
      const email = stu?.email || '';
      const studentName = stu?.name || pr?.user?.login || item.branchName;

      const existingIdx = merged.findIndex(
        (s) =>
          (stu &&
            s.regNo.toUpperCase() === stu.regNo.toUpperCase() &&
            s.filePath === item.filePath) ||
          s.branchName === item.branchName
      );

      if (existingIdx !== -1) {
        const cur = merged[existingIdx];
        merged[existingIdx] = {
          ...cur,
          officialEmail: cur.officialEmail || email,
          regNo: stu?.regNo || cur.regNo,
          studentName: stu?.name || cur.studentName,
          department: stu?.department || cur.department,
          exerciseTitle: stu?.exerciseTitle || cur.exerciseTitle || item.exerciseTitle,
          repoUrl,
          sourceCode:
            cur.status === 'Submitted' || !cur.sourceCode ? remote.content : cur.sourceCode,
        };
      } else {
        merged.unshift({
          id: `gh_${item.branchName}_${Date.now()}_${syncedCount}`,
          timestamp: pr?.created_at || new Date().toISOString(),
          officialEmail: email,
          regNo,
          studentName,
          department: stu?.department || 'MCA',
          exerciseTitle: item.exerciseTitle,
          branchName: item.branchName,
          filePath: item.filePath,
          repoUrl,
          status: 'Submitted',
          sourceCode: remote.content,
          rubric: {
            repoAndGitignore: 0,
            conventionalCommits: 0,
            branchingAndConflicts: 0,
            prsAndCodeReview: 0,
            ciPipeline: 0,
            workingPageAndViva: 0,
          },
          totalMarks: 0,
          facultyRemarks: '',
        });
      }
    }
  }

  if (syncedCount > 0) {
    saveSubmissions(merged);
  }
  return { submissions: merged, syncedCount };
}

export async function recordSubmissionToSheetAndLocal(
  record: SubmissionRecord,
  appsScriptUrl: string
): Promise<{ syncedToSheet: boolean; reason?: 'no_url' | 'network_error' | 'window_closed' }> {
  if (record.status === 'Submitted') {
    const win = evaluatePortalWindow(loadLabSettings());
    if (win.state !== 'open') {
      return { syncedToSheet: false, reason: 'window_closed' };
    }
  }
  const existing = loadSubmissions();
  const idx = existing.findIndex(
    (s) =>
      s.officialEmail.toLowerCase() === record.officialEmail.toLowerCase() &&
      s.regNo.toUpperCase() === record.regNo.toUpperCase() &&
      s.filePath === record.filePath
  );
  if (idx !== -1) {
    existing[idx] = record;
  } else {
    existing.unshift(record);
  }
  saveSubmissions(existing);

  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) {
    return { syncedToSheet: false, reason: 'no_url' };
  }

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveSubmission',
        Timestamp: record.timestamp,
        'Official Email': record.officialEmail,
        'Reg No': record.regNo,
        'Student Name': record.studentName,
        'Exercise Title': record.exerciseTitle,
        Branch: record.branchName,
        'File Path': record.filePath,
        Status: record.status,
        'Source Code': record.sourceCode,
        'Total Marks': record.totalMarks,
        'Faculty Remarks': record.facultyRemarks,
        'Rubric Json': JSON.stringify({
          scores: record.rubricScores || record.rubric,
          criteria: record.rubricCriteriaSnapshot,
          maxMarks: record.maxMarks,
        }),
      }),
    });
    return { syncedToSheet: true };
  } catch {
    return { syncedToSheet: false, reason: 'network_error' };
  }
}

export async function sendFacultyOtp(
  officialEmail: string,
  otpCode: string,
  appsScriptUrl: string
): Promise<{ sentViaEmail: boolean }> {
  if (!appsScriptUrl.trim()) {
    return { sentViaEmail: false };
  }
  try {
    const res = await fetch(appsScriptUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'sendOtp',
        email: officialEmail,
        otp: otpCode,
      }),
    });
    return { sentViaEmail: res.ok };
  } catch {
    return { sentViaEmail: false };
  }
}

export const APPS_SCRIPT_TEMPLATE = `function getSheetCaseInsensitive_(ss, names) {
  for (var i = 0; i < names.length; i++) {
    var exact = ss.getSheetByName(names[i]);
    if (exact) return exact;
  }
  var all = ss.getSheets();
  var lower = names.map(function(n) { return n.toLowerCase(); });
  for (var j = 0; j < all.length; j++) {
    if (lower.indexOf(all[j].getName().toLowerCase()) !== -1) return all[j];
  }
  return null;
}

function getOrCreateSubmissionSheet_(ss) {
  var sheet = getSheetCaseInsensitive_(ss, ["submission", "submissions"]);
  if (!sheet) {
    sheet = ss.insertSheet("submission");
    sheet.appendRow([
      "Timestamp", "Official Email", "Reg No", "Student Name",
      "Exercise Title", "Status", "Source Code", "Total Marks",
      "Faculty Remarks", "Branch", "File Path", "Rubric Json"
    ]);
  } else {
    var lastCol = sheet.getLastColumn();
    if (lastCol < 12 || String(sheet.getRange(1, 12).getValue() || "").trim() === "") {
      sheet.getRange(1, 12).setValue("Rubric Json");
    }
  }
  return sheet;
}

function getOrCreateRubricSheet_(ss) {
  var sheet = getSheetCaseInsensitive_(ss, ["rubric", "rubrics"]);
  if (!sheet) {
    sheet = ss.insertSheet("rubric");
    sheet.appendRow(["Criterion ID", "Criterion Title", "Max Marks", "Order"]);
  }
  return sheet;
}

function getOrCreatePortalSettingsSheet_(ss) {
  var sheet = getSheetCaseInsensitive_(ss, ["portal_settings", "settings"]);
  if (!sheet) {
    sheet = ss.insertSheet("portal_settings");
    sheet.appendRow(["Setting Key", "Value", "Updated At"]);
  }
  return sheet;
}

function readPortalSchedule_(ss) {
  var sheet = getSheetCaseInsensitive_(ss, ["portal_settings", "settings"]);
  var cfg = {
    found: false,
    repoUrl: "",
    programRepos: "",
    prefixBranchWithProgram: "",
    portalOpenAt: "",
    portalCloseAt: "",
    sebEnabled: "",
    sebWindowMode: "",
    sebQuitPasswordHash: "",
    sebConfigUrl: "",
    sebPortalUrl: ""
  };
  if (!sheet) return cfg;
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    var k = String(rows[i][0] || "").trim();
    var v = String(rows[i][1] || "").trim();
    if (
      k === "repoUrl" ||
      k === "programRepos" ||
      k === "prefixBranchWithProgram" ||
      k === "portalOpenAt" ||
      k === "portalCloseAt" ||
      k === "sebEnabled" ||
      k === "sebWindowMode" ||
      k === "sebQuitPasswordHash" ||
      k === "sebConfigUrl" ||
      k === "sebPortalUrl"
    ) {
      cfg[k] = v;
      cfg.found = true;
    }
  }
  return cfg;
}

function writePortalConfig_(ss, updates) {
  var cur = readPortalSchedule_(ss);
  var merged = {
    repoUrl: updates.repoUrl !== undefined ? String(updates.repoUrl || "").trim() : cur.repoUrl,
    programRepos: updates.programRepos !== undefined ? String(updates.programRepos || "").trim() : cur.programRepos,
    prefixBranchWithProgram: updates.prefixBranchWithProgram !== undefined ? String(updates.prefixBranchWithProgram || "").trim() : cur.prefixBranchWithProgram,
    portalOpenAt: updates.portalOpenAt !== undefined ? String(updates.portalOpenAt || "").trim() : cur.portalOpenAt,
    portalCloseAt: updates.portalCloseAt !== undefined ? String(updates.portalCloseAt || "").trim() : cur.portalCloseAt,
    sebEnabled: updates.sebEnabled !== undefined ? String(updates.sebEnabled || "").trim() : cur.sebEnabled,
    sebWindowMode: updates.sebWindowMode !== undefined ? String(updates.sebWindowMode || "").trim() : cur.sebWindowMode,
    sebQuitPasswordHash: updates.sebQuitPasswordHash !== undefined ? String(updates.sebQuitPasswordHash || "").trim() : cur.sebQuitPasswordHash,
    sebConfigUrl: updates.sebConfigUrl !== undefined ? String(updates.sebConfigUrl || "").trim() : cur.sebConfigUrl,
    sebPortalUrl: updates.sebPortalUrl !== undefined ? String(updates.sebPortalUrl || "").trim() : cur.sebPortalUrl
  };
  var schedSheet = getOrCreatePortalSettingsSheet_(ss);
  var lastSchedRow = schedSheet.getLastRow();
  if (lastSchedRow > 1) {
    schedSheet.getRange(2, 1, lastSchedRow - 1, 3).clearContent();
  }
  schedSheet.getRange(1, 1, 1, 3).setValues([["Setting Key", "Value", "Updated At"]]);
  var nowIso = new Date().toISOString();
  schedSheet.getRange(2, 1, 10, 3).setValues([
    ["repoUrl", merged.repoUrl, nowIso],
    ["programRepos", merged.programRepos, nowIso],
    ["prefixBranchWithProgram", merged.prefixBranchWithProgram, nowIso],
    ["portalOpenAt", merged.portalOpenAt, nowIso],
    ["portalCloseAt", merged.portalCloseAt, nowIso],
    ["sebEnabled", merged.sebEnabled, nowIso],
    ["sebWindowMode", merged.sebWindowMode, nowIso],
    ["sebQuitPasswordHash", merged.sebQuitPasswordHash, nowIso],
    ["sebConfigUrl", merged.sebConfigUrl, nowIso],
    ["sebPortalUrl", merged.sebPortalUrl, nowIso]
  ]);
}

function getOrCreateStudentsSheet_(ss) {
  var sheet = getSheetCaseInsensitive_(ss, ["students", "student"]);
  if (!sheet) {
    sheet = ss.insertSheet("students");
    sheet.appendRow([
      "Email", "RegNo", "Name", "Department", "RollNo",
      "Exercise Title", "File Path", "Module Branch", "Assigned Branch",
      "Starter Code", "Summary & Validation", "Field Spec Json"
    ]);
  } else {
    var headers = [
      "Email", "RegNo", "Name", "Department", "RollNo",
      "Exercise Title", "File Path", "Module Branch", "Assigned Branch",
      "Starter Code", "Summary & Validation", "Field Spec Json"
    ];
    for (var h = 0; h < headers.length; h++) {
      if (String(sheet.getRange(1, h + 1).getValue() || "").trim() === "") {
        sheet.getRange(1, h + 1).setValue(headers[h]);
      }
    }
  }
  return sheet;
}

function doGet(e) {
  var action = e && e.parameter ? e.parameter.action : "";
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (action === "verifyStudent") {
    var sheet = getSheetCaseInsensitive_(ss, ["students", "student"]);
    var rows = sheet ? sheet.getDataRange().getValues() : [];
    var email = (e.parameter.email || "").toLowerCase().trim();
    var regNo = (e.parameter.regNo || "").toUpperCase().trim();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toLowerCase().trim() === email &&
          String(rows[i][1]).toUpperCase().trim() === regNo) {
        return ContentService.createTextOutput(JSON.stringify({
          found: true,
          student: {
            Email: rows[i][0],
            RegNo: rows[i][1],
            Name: rows[i][2],
            Department: rows[i][3],
            RollNo: rows[i][4] ? Number(rows[i][4]) : i,
            ExerciseTitle: String(rows[i][5] || "").trim(),
            FilePath: String(rows[i][6] || "").trim(),
            ModuleBranch: String(rows[i][7] || "").trim(),
            BranchName: String(rows[i][8] || "").trim(),
            StarterCode: String(rows[i][9] || ""),
            SummaryHint: String(rows[i][10] || ""),
            FieldSpecsJson: String(rows[i][11] || "")
          }
        })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ found: false }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === "listStudents") {
    var sheet = getSheetCaseInsensitive_(ss, ["students", "student"]);
    var rows = sheet ? sheet.getDataRange().getValues() : [];
    var students = [];
    for (var i = 1; i < rows.length; i++) {
      if (!rows[i][0] && !rows[i][1]) continue;
      students.push({
        rowIndex: i,
        Email: String(rows[i][0] || "").trim(),
        RegNo: String(rows[i][1] || "").trim(),
        Name: String(rows[i][2] || "").trim(),
        Department: String(rows[i][3] || "MCA").trim(),
        RollNo: rows[i][4] ? Number(rows[i][4]) : i,
        ExerciseTitle: String(rows[i][5] || "").trim(),
        FilePath: String(rows[i][6] || "").trim(),
        ModuleBranch: String(rows[i][7] || "").trim(),
        BranchName: String(rows[i][8] || "").trim(),
        StarterCode: String(rows[i][9] || ""),
        SummaryHint: String(rows[i][10] || ""),
        FieldSpecsJson: String(rows[i][11] || "")
      });
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true, scriptVersion: "2026-12-04-v2", students: students }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === "listSubmissions") {
    var subSheet = getSheetCaseInsensitive_(ss, ["submission", "submissions"]);
    var subRows = subSheet ? subSheet.getDataRange().getValues() : [];
    var submissions = [];
    for (var j = 1; j < subRows.length; j++) {
      if (!subRows[j][1] && !subRows[j][2]) continue;
      submissions.push({
        Timestamp: String(subRows[j][0] || ""),
        OfficialEmail: String(subRows[j][1] || ""),
        RegNo: String(subRows[j][2] || ""),
        StudentName: String(subRows[j][3] || ""),
        ExerciseTitle: String(subRows[j][4] || ""),
        Status: String(subRows[j][5] || "Submitted"),
        SourceCode: String(subRows[j][6] || ""),
        TotalMarks: subRows[j][7] !== undefined && subRows[j][7] !== "" ? Number(subRows[j][7]) : "",
        FacultyRemarks: String(subRows[j][8] || ""),
        Branch: String(subRows[j][9] || ""),
        FilePath: String(subRows[j][10] || ""),
        RubricJson: String(subRows[j][11] || "")
      });
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true, submissions: submissions }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === "listRubric") {
    var rubSheet = getSheetCaseInsensitive_(ss, ["rubric", "rubrics"]);
    var rubRows = rubSheet ? rubSheet.getDataRange().getValues() : [];
    var rubric = [];
    for (var k = 1; k < rubRows.length; k++) {
      var critId = String(rubRows[k][0] || "").trim();
      var critLabel = String(rubRows[k][1] || "").trim();
      var critMax = Number(rubRows[k][2]);
      if (!critLabel) continue;
      rubric.push({
        id: critId || ("criterion_" + k),
        label: critLabel,
        maxMarks: (!isNaN(critMax) && critMax > 0) ? critMax : 10
      });
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true, rubric: rubric }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === "getPortalConfig" || action === "getPortalSchedule") {
    var sched = readPortalSchedule_(ss);
    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      scriptVersion: "2026-12-06-v3",
      found: sched.found,
      repoUrl: sched.repoUrl,
      programRepos: sched.programRepos,
      prefixBranchWithProgram: sched.prefixBranchWithProgram,
      portalOpenAt: sched.portalOpenAt,
      portalCloseAt: sched.portalCloseAt,
      sebEnabled: sched.sebEnabled,
      sebWindowMode: sched.sebWindowMode,
      sebQuitPasswordHash: sched.sebQuitPasswordHash,
      sebConfigUrl: sched.sebConfigUrl,
      sebPortalUrl: sched.sebPortalUrl
    })).setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (data.action === "saveSubmission") {
    var incomingStatus = String(data.Status || "Submitted");
    if (incomingStatus !== "Evaluated" && incomingStatus !== "Needs Revision") {
      var sched = readPortalSchedule_(ss);
      var nowMs = new Date().getTime();
      if (sched.portalOpenAt) {
        var openMs = new Date(sched.portalOpenAt).getTime();
        if (!isNaN(openMs) && nowMs < openMs) {
          return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "Portal submission window is not open yet." }))
            .setMimeType(ContentService.MimeType.JSON);
        }
      }
      if (sched.portalCloseAt) {
        var closeMs = new Date(sched.portalCloseAt).getTime();
        if (!isNaN(closeMs) && nowMs > closeMs) {
          return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "Portal submission window is closed." }))
            .setMimeType(ContentService.MimeType.JSON);
        }
      }
    }
    var sheet = getOrCreateSubmissionSheet_(ss);
    var rows = sheet.getDataRange().getValues();
    var targetEmail = String(data["Official Email"] || "").toLowerCase().trim();
    var targetReg = String(data["Reg No"] || "").toUpperCase().trim();
    var targetEx = String(data["Exercise Title"] || "").trim();
    var targetFile = String(data["File Path"] || "").trim();
    var rowValues = [
      data.Timestamp || new Date().toISOString(),
      data["Official Email"] || "",
      data["Reg No"] || "",
      data["Student Name"] || "",
      data["Exercise Title"] || "",
      data.Status || "Submitted",
      data["Source Code"] || "",
      data["Total Marks"] !== undefined ? data["Total Marks"] : "",
      data["Faculty Remarks"] || "",
      data.Branch || "",
      data["File Path"] || "",
      data["Rubric Json"] || ""
    ];
    var updatedRow = -1;
    for (var i = 1; i < rows.length; i++) {
      var rEmail = String(rows[i][1] || "").toLowerCase().trim();
      var rReg = String(rows[i][2] || "").toUpperCase().trim();
      var rEx = String(rows[i][4] || "").trim();
      var rFile = String(rows[i][10] || "").trim();
      if (rReg === targetReg && (rEmail === targetEmail || !rEmail || !targetEmail) &&
          (rEx === targetEx || (targetFile && rFile === targetFile))) {
        updatedRow = i + 1;
        break;
      }
    }
    if (updatedRow !== -1) {
      sheet.getRange(updatedRow, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }
  } else if (data.action === "saveRubric") {
    var rubSheet = getOrCreateRubricSheet_(ss);
    var lastRow = rubSheet.getLastRow();
    if (lastRow > 1) {
      rubSheet.getRange(2, 1, lastRow - 1, 4).clearContent();
    }
    rubSheet.getRange(1, 1, 1, 4).setValues([["Criterion ID", "Criterion Title", "Max Marks", "Order"]]);
    var criteria = Array.isArray(data.criteria) ? data.criteria : [];
    var outRows = [];
    for (var m = 0; m < criteria.length; m++) {
      var item = criteria[m] || {};
      var label = String(item.label || "").trim();
      if (!label) continue;
      outRows.push([
        String(item.id || ("criterion_" + (m + 1))).trim(),
        label,
        Math.max(1, Number(item.maxMarks) || 1),
        m + 1
      ]);
    }
    if (outRows.length > 0) {
      rubSheet.getRange(2, 1, outRows.length, 4).setValues(outRows);
    }
  } else if (data.action === "savePortalConfig") {
    writePortalConfig_(ss, {
      repoUrl: data.repoUrl,
      programRepos: data.programRepos,
      prefixBranchWithProgram: data.prefixBranchWithProgram,
      portalOpenAt: data.portalOpenAt,
      portalCloseAt: data.portalCloseAt,
      sebEnabled: data.sebEnabled,
      sebWindowMode: data.sebWindowMode,
      sebQuitPasswordHash: data.sebQuitPasswordHash,
      sebConfigUrl: data.sebConfigUrl,
      sebPortalUrl: data.sebPortalUrl
    });
  } else if (data.action === "savePortalSchedule") {
    writePortalConfig_(ss, {
      portalOpenAt: data.portalOpenAt,
      portalCloseAt: data.portalCloseAt
    });
  } else if (data.action === "saveStudents") {
    var stuSheet = getOrCreateStudentsSheet_(ss);
    var lastStuRow = stuSheet.getLastRow();
    var clearCols = Math.max(12, stuSheet.getLastColumn() || 12);
    if (lastStuRow > 1) {
      stuSheet.getRange(2, 1, lastStuRow - 1, clearCols).clearContent();
    }
    stuSheet.getRange(1, 1, 1, 12).setValues([[
      "Email", "RegNo", "Name", "Department", "RollNo",
      "Exercise Title", "File Path", "Module Branch", "Assigned Branch",
      "Starter Code", "Summary & Validation", "Field Spec Json"
    ]]);
    var incomingStudents = Array.isArray(data.students) ? data.students : [];
    var stuRows = [];
    for (var s = 0; s < incomingStudents.length; s++) {
      var st = incomingStudents[s] || {};
      if (!st.Email && !st.RegNo) continue;
      stuRows.push([
        String(st.Email || "").trim(),
        String(st.RegNo || "").trim(),
        String(st.Name || "").trim(),
        String(st.Department || "MCA").trim(),
        st.RollNo !== undefined ? Number(st.RollNo) : (s + 1),
        String(st.ExerciseTitle || "").slice(0, 49000),
        String(st.FilePath || "").slice(0, 49000),
        String(st.ModuleBranch || "").slice(0, 49000),
        String(st.BranchName || "").slice(0, 49000),
        String(st.StarterCode || "").slice(0, 49000),
        String(st.SummaryHint || "").slice(0, 49000),
        String(st.FieldSpecsJson || "").slice(0, 49000)
      ]);
    }
    if (stuRows.length > 0) {
      stuSheet.getRange(2, 1, stuRows.length, 3).setNumberFormat("@");
      stuSheet.getRange(2, 6, stuRows.length, 7).setNumberFormat("@");
      stuSheet.getRange(2, 1, stuRows.length, 12).setValues(stuRows);
    }
    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      action: "saveStudents",
      savedCount: stuRows.length,
      scriptVersion: "2026-12-04-v2"
    })).setMimeType(ContentService.MimeType.JSON);
  } else if (data.action === "sendOtp") {
    MailApp.sendEmail(data.email, "PatientTracker Faculty Password Reset OTP", "Your OTP code is: " + data.otp);
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true, action: data.action || "" }))
    .setMimeType(ContentService.MimeType.JSON);
}`;
