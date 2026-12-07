import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  GitBranch,
  GitPullRequest,
  Lock,
  LogOut,
  Maximize2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  TableProperties,
} from 'lucide-react';
import { TASKS_54 } from '@/src/data/tasks54';
import {
  GitConflictError,
  GitHubConfig,
  RepoAccessDiagnostics,
  createBranchFrom,
  createPullRequest,
  ensureFork,
  getFileContent,
  isPatPermissionError,
  listBranches,
  putFileContent,
  verifyRepoAccess,
} from '@/src/lib/githubClient';
import {
  LocalLabRepoState,
  initializeLocalLabRepo,
  isConventionalCommit,
  loadAllReferenceFiles,
  loadAssignments,
  loadLocalLabState,
  saveLocalLabState,
} from '@/src/lib/localLabStore';
import { buildSandboxedPreviewHtml } from '@/src/lib/sandboxPreview';
import {
  DEFAULT_PLACEHOLDER_REPO_URL,
  LabSettings,
  StudentRecord,
  SubmissionRecord,
  evaluatePortalWindow,
  getRubricMaxTotal,
  loadLabSettings,
  loadRubricCriteria,
  loadSubmissions,
  parseGitHubRepoUrl,
  recordSubmissionToSheetAndLocal,
  resolveRepoForProgram,
  syncPortalConfigFromGoogleSheet,
  syncRubricFromGoogleSheet,
  syncSubmissionsFromGoogleSheet,
  verifyStudentWithSheetOrLocal,
} from '@/src/lib/sheetsAndAuth';
import { ConflictPayload, ConflictResolverModal } from '@/src/components/ConflictResolverModal';
import { SubmissionPdfReport } from '@/src/components/SubmissionPdfReport';
import { LabManualModal } from '@/src/components/LabManualModal';
import { FormFieldGuidePanel } from '@/src/components/FormFieldGuidePanel';
import {
  buildSebConfigPlistXml,
  buildSebDeepLink,
  downloadSebConfigFile,
  getDefaultHostedSebUrl,
  getDefaultStudentPortalUrl,
  isRunningInSafeExamBrowser,
} from '@/src/lib/safeExamBrowser';

interface Props {
  urlRollNo: number | null;
  githubConfig: GitHubConfig | null;
  onConnectGitHub: (cfg: GitHubConfig) => void;
  onOpenGitHubModal: () => void;
  onAuthChange?: (loggedIn: boolean) => void;
}

type EditorTab = 'assigned' | 'storage-ref';

interface StudentDraftPayload {
  code: string;
  contributorsText?: string;
  commitSummary?: string;
  savedAt: string;
}

function getStudentDraftKey(regNo: string, filePath: string): string {
  return `pt_mca_draft_${regNo.trim().toUpperCase()}_${filePath.trim()}`;
}

function readStudentDraft(regNo: string, filePath: string): StudentDraftPayload | null {
  try {
    const raw =
      localStorage.getItem(getStudentDraftKey(regNo, filePath)) ??
      localStorage.getItem(`pt_mca_draft_${regNo}_${filePath}`);
    if (!raw) return null;
    if (raw.trim().startsWith('{')) {
      const parsed = JSON.parse(raw) as Partial<StudentDraftPayload>;
      if (typeof parsed.code === 'string') {
        return {
          code: parsed.code,
          contributorsText:
            typeof parsed.contributorsText === 'string' ? parsed.contributorsText : undefined,
          commitSummary:
            typeof parsed.commitSummary === 'string' ? parsed.commitSummary : undefined,
          savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
        };
      }
    }
    return { code: raw, savedAt: '' };
  } catch {
    return null;
  }
}

function writeStudentDraft(
  regNo: string,
  filePath: string,
  payload: StudentDraftPayload
): boolean {
  try {
    localStorage.setItem(getStudentDraftKey(regNo, filePath), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function removeStudentDraft(regNo: string, filePath: string): void {
  try {
    localStorage.removeItem(getStudentDraftKey(regNo, filePath));
    localStorage.removeItem(`pt_mca_draft_${regNo}_${filePath}`);
  } catch {
    // ignore
  }
}

export const StudentWorkbench: React.FC<Props> = ({
  urlRollNo,
  githubConfig,
  onConnectGitHub,
  onOpenGitHubModal,
  onAuthChange,
}) => {
  const resolveFacultyRepoUrl = (cfg: GitHubConfig | null, program?: string): string => {
    const latest = loadLabSettings();
    if (program && latest.programRepos) {
      const cleanProg = program.trim().toLowerCase();
      for (const [k, v] of Object.entries(latest.programRepos)) {
        if (k.trim().toLowerCase() === cleanProg && v?.trim()) {
          return resolveRepoForProgram(program, latest);
        }
      }
    }
    if (
      latest.repoUrl &&
      latest.repoUrl.trim() &&
      latest.repoUrl.trim() !== DEFAULT_PLACEHOLDER_REPO_URL
    ) {
      return resolveRepoForProgram(program || '', latest);
    }
    if (cfg?.owner && cfg?.repo) {
      return `https://github.com/${cfg.owner}/${cfg.repo}`;
    }
    return resolveRepoForProgram(program || '', latest);
  };

  // Step 1: Student Login state (Official Email + Reg No — no PIN)
  const [emailInput, setEmailInput] = useState('');
  const [regNoInput, setRegNoInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [student, setStudent] = useState<StudentRecord | null>(null);

  // Step 2: Clone Repository state
  const [repoUrlInput, setRepoUrlInput] = useState(() => resolveFacultyRepoUrl(githubConfig));
  const [studentTokenInput, setStudentTokenInput] = useState(githubConfig?.token || '');
  const [cloned, setCloned] = useState(false);
  const [cloneBusy, setCloneBusy] = useState(false);

  // Cloned SHAs for real conflict detection
  const [clonedFileSha, setClonedFileSha] = useState<string>('');
  const [clonedContribSha, setClonedContribSha] = useState<string>('');

  // Step 3: Workspace Editor & Live Preview
  const [activeTab, setActiveTab] = useState<EditorTab>('assigned');
  const [assignedCode, setAssignedCode] = useState('');
  const [contributorsText, setContributorsText] = useState('# Patient Tracker Student Contributors\n');
  const [storageRefCode, setStorageRefCode] = useState('');
  const [repoFiles, setRepoFiles] = useState<Record<string, string>>({});

  const [branchReady, setBranchReady] = useState(false);
  const [commitSummary, setCommitSummary] = useState('');

  const [previewRole, setPreviewRole] = useState<'Admin' | 'Clerk' | 'Doctor' | 'Patient'>('Doctor');
  const [previewKey, setPreviewKey] = useState(0);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );
  const [localState, setLocalState] = useState<LocalLabRepoState>(() => loadLocalLabState());

  // Conflict resolver modal
  const [conflict, setConflict] = useState<ConflictPayload | null>(null);
  const [conflictTarget, setConflictTarget] = useState<'assigned' | 'contributors'>('assigned');

  // Step 4: Submission status & PDF Report
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>(() => loadSubmissions());
  const [showPdfReport, setShowPdfReport] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [showFieldGuide, setShowFieldGuide] = useState(true);
  const [rollEntryInput, setRollEntryInput] = useState('');
  const [sandboxTested, setSandboxTested] = useState(false);
  const [pushPermissionBlocked, setPushPermissionBlocked] = useState(false);
  const [repoAccessDiag, setRepoAccessDiag] = useState<RepoAccessDiagnostics | null>(null);

  const [evalRefreshBusy, setEvalRefreshBusy] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [sheetSaveBusy, setSheetSaveBusy] = useState(false);
  const [labSettingsState, setLabSettingsState] = useState<LabSettings>(() => loadLabSettings());
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [inSeb, setInSeb] = useState<boolean>(() => isRunningInSafeExamBrowser());
  const [sebConfigChecking, setSebConfigChecking] = useState<boolean>(() =>
    Boolean(loadLabSettings().appsScriptUrl.trim() && !isRunningInSafeExamBrowser())
  );
  const [sebCheckingBusy, setSebCheckingBusy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  const portalWindow = useMemo(
    () => evaluatePortalWindow(labSettingsState, nowTick),
    [labSettingsState, nowTick]
  );
  const isPortalLocked = portalWindow.hasSchedule && portalWindow.state !== 'open';

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const refreshConfigOnLoad = () => {
      const s = loadLabSettings();
      setLabSettingsState(s);
      setNowTick(Date.now());
      setInSeb(isRunningInSafeExamBrowser());
      if (s.appsScriptUrl.trim()) {
        syncPortalConfigFromGoogleSheet(s.appsScriptUrl)
          .then((res) => {
            if (res) {
              setLabSettingsState(loadLabSettings());
              setNowTick(Date.now());
            }
          })
          .catch(() => {})
          .finally(() => {
            setSebConfigChecking(false);
          });
      } else {
        setSebConfigChecking(false);
      }
    };
    refreshConfigOnLoad();
    window.addEventListener('hashchange', refreshConfigOnLoad);
    return () => window.removeEventListener('hashchange', refreshConfigOnLoad);
  }, []);

  // Enforce browser shortcut / context-menu restrictions while inside Safe Exam Browser
  useEffect(() => {
    if (!labSettingsState.sebEnabled || !inSeb) return;

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === 'F12') {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'i' || key === 'j' || key === 'c' || key === 'k')) {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (key === 'u' || key === 'p' || key === 'n' || key === 't')) {
        e.preventDefault();
      }
    };

    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [labSettingsState.sebEnabled, inSeb]);

  function requestExamFullscreen() {
    if (typeof document !== 'undefined' && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }

  const taskMeta = useMemo(() => {
    if (!student) return null;
    return (
      TASKS_54.find((t) => t.filePath === student.filePath || t.rollNo === student.rollNo) || null
    );
  }, [student]);

  const currentSubmission = useMemo(() => {
    if (!student) return null;
    const stuEmail = student.email.toLowerCase();
    const stuReg = student.regNo.toUpperCase();
    return (
      submissions.find(
        (s) =>
          s.regNo.toUpperCase() === stuReg &&
          (s.filePath === student.filePath || s.exerciseTitle === student.exerciseTitle) &&
          (!s.officialEmail || s.officialEmail.toLowerCase() === stuEmail)
      ) ||
      submissions.find(
        (s) =>
          s.regNo.toUpperCase() === stuReg &&
          (s.filePath === student.filePath || s.exerciseTitle === student.exerciseTitle)
      ) ||
      null
    );
  }, [submissions, student]);

  const commitType = useMemo<'feat' | 'fix' | 'style'>(() => {
    if (!student) return 'feat';
    if (currentSubmission?.status === 'Needs Revision') return 'fix';
    const branch = student.branchName.toLowerCase();
    const file = student.filePath.toLowerCase();
    if (file.endsWith('.css') || branch.includes('-styles') || branch.includes('-css')) {
      return 'style';
    }
    if (branch.includes('-error') || branch.includes('-check') || branch.includes('-fix')) {
      return 'fix';
    }
    return 'feat';
  }, [student, currentSubmission?.status]);

  // Preload reference files so PDF rendered preview works right after login
  useEffect(() => {
    loadAllReferenceFiles()
      .then((files) => {
        setRepoFiles((prev) => (Object.keys(prev).length === 0 ? files : prev));
        setStorageRefCode((prev) => prev || files['shared/storage.js'] || '');
      })
      .catch(() => {});
  }, []);

  // Sync student auth state to parent header
  useEffect(() => {
    onAuthChange?.(Boolean(student));
  }, [student, onAuthChange]);

  // Flush unsaved code automatically on sudden tab close / reload (only while portal window is open)
  useEffect(() => {
    if (!student || !cloned || isPortalLocked) return;
    const flushDraft = () => {
      if (evaluatePortalWindow(loadLabSettings()).state !== 'open') return;
      writeStudentDraft(student.regNo, student.filePath, {
        code: assignedCode,
        contributorsText,
        commitSummary,
        savedAt: new Date().toISOString(),
      });
    };
    window.addEventListener('beforeunload', flushDraft);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      window.removeEventListener('beforeunload', flushDraft);
      window.removeEventListener('pagehide', flushDraft);
    };
  }, [student, cloned, isPortalLocked, assignedCode, contributorsText, commitSummary]);

  // Keep faculty repository link & PAT synced from URL params, Google Sheet portal_settings, connected repo modal, or Program mapping
  useEffect(() => {
    const resolvedUrl = resolveFacultyRepoUrl(githubConfig, student?.department);
    setRepoUrlInput(resolvedUrl);
    if (githubConfig?.token && githubConfig.token !== studentTokenInput) {
      setStudentTokenInput(githubConfig.token);
      if (cloned && githubConfig.owner && githubConfig.repo) {
        verifyRepoAccess(githubConfig)
          .then((meta) => {
            setRepoAccessDiag(meta);
            setPushPermissionBlocked(!meta.canPush);
            if (meta.canPush) {
              setBanner({
                type: 'success',
                text: `Updated GitHub PAT (@${meta.authenticatedUser || 'verified'}) with Push access to ${meta.fullName}.`,
              });
            }
          })
          .catch(() => {});
      }
    }
  }, [githubConfig, student?.department, labSettingsState.repoUrl, labSettingsState.programRepos]);

  // If urlRollNo was provided on link, pre-fill helper banner (still requires Email + RegNo login)
  const linkedTaskHint = useMemo(() => {
    if (urlRollNo === null) return null;
    return TASKS_54.find((t) => t.rollNo === urlRollNo) || null;
  }, [urlRollNo]);

  async function handleStudentLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    setLoginBusy(true);
    try {
      let latestSettings = loadLabSettings();
      if (latestSettings.appsScriptUrl.trim()) {
        await Promise.all([
          syncPortalConfigFromGoogleSheet(latestSettings.appsScriptUrl),
          syncRubricFromGoogleSheet(latestSettings.appsScriptUrl),
        ]);
        latestSettings = loadLabSettings();
        setLabSettingsState(latestSettings);
        setNowTick(Date.now());
      }

      const sebNow = isRunningInSafeExamBrowser();
      setInSeb(sebNow);
      if (latestSettings.sebEnabled && !sebNow) {
        setStudent(null);
        setLoginError('Safe Exam Browser is required by your faculty to sign in.');
        return;
      }
      if (latestSettings.sebEnabled && sebNow) {
        requestExamFullscreen();
      }

      const verified = await verifyStudentWithSheetOrLocal(
        emailInput,
        regNoInput,
        latestSettings.appsScriptUrl
      );
      if (!verified) {
        setLoginError('Account not found. Please contact your faculty.');
        return;
      }
      setStudent(verified);
      const mappedRepoUrl = resolveFacultyRepoUrl(githubConfig, verified.department);
      setRepoUrlInput(mappedRepoUrl);
      const parsedMapped = parseGitHubRepoUrl(mappedRepoUrl);
      if (
        parsedMapped &&
        (!githubConfig ||
          githubConfig.owner !== parsedMapped.owner ||
          githubConfig.repo !== parsedMapped.repo)
      ) {
        onConnectGitHub({
          owner: parsedMapped.owner,
          repo: parsedMapped.repo,
          token: githubConfig?.token || '',
        });
      }
      setCloned(false);
      setRollEntryInput('');
      setSandboxTested(false);
      setPushPermissionBlocked(false);
      setRepoAccessDiag(null);
      setBanner(null);

      const folder = verified.filePath.split('/')[0];
      if (folder === 'patient') setPreviewRole('Patient');
      else if (folder === 'doctor') setPreviewRole('Doctor');
      else if (verified.rollNo >= 12) setPreviewRole('Clerk');
      else setPreviewRole('Admin');

      const fileName = verified.filePath.split('/')[1] || verified.filePath;
      setCommitSummary(`implement ${fileName}`);
      if (latestSettings.appsScriptUrl.trim()) {
        const synced = await syncSubmissionsFromGoogleSheet(latestSettings.appsScriptUrl);
        setSubmissions(synced);
        setLabSettingsState(loadLabSettings());
        setNowTick(Date.now());
      } else {
        setSubmissions(loadSubmissions());
      }
    } catch {
      setLoginError('Unable to verify student account. Please contact your faculty.');
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleRefreshEvaluationStatus() {
    setEvalRefreshBusy(true);
    try {
      const latestSettings = loadLabSettings();
      if (latestSettings.appsScriptUrl.trim()) {
        const [synced] = await Promise.all([
          syncSubmissionsFromGoogleSheet(latestSettings.appsScriptUrl),
          syncRubricFromGoogleSheet(latestSettings.appsScriptUrl),
          syncPortalConfigFromGoogleSheet(latestSettings.appsScriptUrl),
        ]);
        setSubmissions(synced);
      } else {
        setSubmissions(loadSubmissions());
      }
      setLabSettingsState(loadLabSettings());
      setRepoUrlInput(resolveFacultyRepoUrl(githubConfig, student?.department));
      setNowTick(Date.now());
    } finally {
      setEvalRefreshBusy(false);
    }
  }

  async function handleCloneRepository(e: React.FormEvent) {
    e.preventDefault();
    if (!student) return;
    if (labSettingsState.sebEnabled && inSeb) {
      requestExamFullscreen();
    }
    setBanner(null);
    setCloneBusy(true);

    try {
      const refFiles = await loadAllReferenceFiles();
      setStorageRefCode(refFiles['shared/storage.js'] || '');
      const fallbackStarter =
        student.customStarterCode ||
        taskMeta?.starterCode ||
        loadAssignments().find((a) => a.filePath === student.filePath)?.starterCode ||
        '';

      const parsed = parseGitHubRepoUrl(repoUrlInput);
      const token = studentTokenInput.trim() || githubConfig?.token || '';

      const savedDraft = readStudentDraft(student.regNo, student.filePath);
      const latestSubmissions = loadSubmissions();
      const matchedSheetSub =
        latestSubmissions.find(
          (s) =>
            s.regNo.toUpperCase() === student.regNo.toUpperCase() &&
            (s.filePath === student.filePath || s.exerciseTitle === student.exerciseTitle) &&
            Boolean(s.sourceCode && s.sourceCode.trim())
        ) || null;

      const pickRestoredCode = (
        baseCode: string
      ): { code: string; source: 'none' | 'local' | 'sheet'; savedAtIso: string | null } => {
        const hasLocal = Boolean(
          savedDraft && savedDraft.code.trim() && savedDraft.code !== baseCode
        );
        const hasSheet = Boolean(
          matchedSheetSub?.sourceCode &&
            matchedSheetSub.sourceCode.trim() &&
            matchedSheetSub.sourceCode !== baseCode
        );
        if (hasLocal && hasSheet && savedDraft && matchedSheetSub) {
          const localMs = Date.parse(savedDraft.savedAt || '0') || 0;
          const sheetMs = Date.parse(matchedSheetSub.timestamp || '0') || 0;
          if (sheetMs > localMs) {
            return {
              code: matchedSheetSub.sourceCode,
              source: 'sheet',
              savedAtIso: matchedSheetSub.timestamp || null,
            };
          }
          return {
            code: savedDraft.code,
            source: 'local',
            savedAtIso: savedDraft.savedAt || null,
          };
        }
        if (hasLocal && savedDraft) {
          return {
            code: savedDraft.code,
            source: 'local',
            savedAtIso: savedDraft.savedAt || null,
          };
        }
        if (hasSheet && matchedSheetSub) {
          return {
            code: matchedSheetSub.sourceCode,
            source: 'sheet',
            savedAtIso: matchedSheetSub.timestamp || null,
          };
        }
        return { code: baseCode, source: 'none', savedAtIso: null };
      };

      if (parsed && token) {
        const activeCfg: GitHubConfig = {
          owner: parsed.owner,
          repo: parsed.repo,
          token,
        };
        onConnectGitHub(activeCfg);

        const [repoMeta, branches] = await Promise.all([
          verifyRepoAccess(activeCfg).catch(() => null),
          listBranches(activeCfg),
        ]);
        const isRepoEmpty = branches.length === 0;
        const hasPersonal = branches.some((b) => b.name === student.branchName);
        const sourceBranch = hasPersonal
          ? student.branchName
          : branches.some((b) => b.name === student.moduleBranch)
            ? student.moduleBranch
            : branches.find((b) => b.name === 'main')?.name ||
              branches.find((b) => b.name === 'master')?.name ||
              branches[0]?.name ||
              'main';

        const [remoteAssigned, remoteContrib] = isRepoEmpty
          ? [null, null]
          : await Promise.all([
              getFileContent(activeCfg, student.filePath, sourceBranch),
              getFileContent(activeCfg, 'CONTRIBUTORS.txt', sourceBranch),
            ]);

        const baseCode = remoteAssigned?.content ?? fallbackStarter;
        const restored = pickRestoredCode(baseCode);

        setRepoFiles(refFiles);
        setAssignedCode(restored.code);
        setClonedFileSha(remoteAssigned?.sha || '');
        setContributorsText(
          restored.source === 'local' && savedDraft?.contributorsText
            ? savedDraft.contributorsText
            : remoteContrib?.content ?? '# Patient Tracker Student Contributors\n'
        );
        if (restored.source === 'local' && savedDraft?.commitSummary) {
          setCommitSummary(savedDraft.commitSummary);
        }
        setLastSavedAt(
          restored.savedAtIso
            ? new Date(restored.savedAtIso).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })
            : null
        );
        setClonedContribSha(remoteContrib?.sha || '');
        setBranchReady(hasPersonal);
        setSandboxTested(false);
        setRepoAccessDiag(repoMeta);
        const lacksWrite = repoMeta !== null && !repoMeta.canPush;
        setPushPermissionBlocked(lacksWrite);
        setActiveTab('assigned');
        setCloned(true);
        const latestSettings = loadLabSettings();
        if (latestSettings.appsScriptUrl.trim()) {
          syncSubmissionsFromGoogleSheet(latestSettings.appsScriptUrl)
            .then(setSubmissions)
            .catch(() => {});
        } else {
          setSubmissions(loadSubmissions());
        }
        const restoreNote =
          restored.source === 'sheet'
            ? ' (resumed your code saved in Google Sheet)'
            : restored.source === 'local'
              ? ' (resumed your saved local code draft)'
              : '';
        setBanner(
          lacksWrite
            ? {
                type: 'error',
                text: isRepoEmpty
                  ? `${parsed.owner}/${parsed.repo} currently has 0 commits (empty repository) and your GitHub account (@${repoMeta.authenticatedUser || 'user'}) is in read-only mode. Ask faculty to initialize the repo or send/accept a Collaborator invite before pushing. You can still code, test in Local Sandbox, and save your code to Google Sheet.`
                  : `${repoMeta.diagnosticMessage} You can still code, test in Local Sandbox, and save your code to Google Sheet.`,
              }
            : {
                type: isRepoEmpty ? 'info' : 'success',
                text: isRepoEmpty
                  ? `Connected to ${parsed.owner}/${parsed.repo}. Repository has no starter commits yet, so the starter template for ${student.filePath} was loaded${restoreNote}.`
                  : `Connected to ${parsed.owner}/${parsed.repo} (${sourceBranch}) and loaded ${student.filePath}${restoreNote}.`,
              }
        );
      } else {
        let state = loadLocalLabState();
        if (!state.initialized) {
          state = await initializeLocalLabRepo(loadAssignments());
        }
        setLocalState(state);

        const hasPersonal = Boolean(state.branches[student.branchName]);
        const sourceBranch = hasPersonal
          ? student.branchName
          : state.branches[student.moduleBranch]
            ? student.moduleBranch
            : 'main';
        const branchTree = state.branches[sourceBranch] || state.branches.main || refFiles;

        const baseCode = branchTree[student.filePath] ?? fallbackStarter;
        const restored = pickRestoredCode(baseCode);

        setRepoFiles({ ...refFiles, ...branchTree });
        setAssignedCode(restored.code);
        setContributorsText(
          restored.source === 'local' && savedDraft?.contributorsText
            ? savedDraft.contributorsText
            : branchTree['CONTRIBUTORS.txt'] ?? '# Patient Tracker Student Contributors\n'
        );
        if (restored.source === 'local' && savedDraft?.commitSummary) {
          setCommitSummary(savedDraft.commitSummary);
        }
        setLastSavedAt(
          restored.savedAtIso
            ? new Date(restored.savedAtIso).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })
            : null
        );
        setClonedFileSha(branchTree[student.filePath] || '');
        setClonedContribSha(branchTree['CONTRIBUTORS.txt'] || '');
        setBranchReady(hasPersonal);
        setSandboxTested(false);
        setPushPermissionBlocked(false);
        setRepoAccessDiag(null);
        setActiveTab('assigned');
        setCloned(true);
        const latestSettings = loadLabSettings();
        if (latestSettings.appsScriptUrl.trim()) {
          syncSubmissionsFromGoogleSheet(latestSettings.appsScriptUrl)
            .then(setSubmissions)
            .catch(() => {});
        } else {
          setSubmissions(loadSubmissions());
        }
        const restoreNote =
          restored.source === 'sheet'
            ? ' and resumed your code saved in Google Sheet'
            : restored.source === 'local'
              ? ' and resumed your saved local code draft'
              : '';
        setBanner({
          type: 'info',
          text: `Cloned repository in Local Lab mode (${sourceBranch})${restoreNote}. You can save your code to Google Sheet anytime or connect a GitHub PAT to push to github.com.`,
        });
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unable to connect to repository.';
      const friendlyMsg =
        rawMsg.toLowerCase().includes('not found')
          ? `Could not access ${repoUrlInput}. Verify your PAT has "Only select repositories -> ${repoUrlInput.split('/').pop()}" with Contents & Pull Requests (Read/Write), or leave PAT empty for Local Sandbox.`
          : rawMsg;
      setBanner({
        type: 'error',
        text: friendlyMsg,
      });
    } finally {
      setCloneBusy(false);
    }
  }

  const previewHtml = useMemo(() => {
    if (!student) return '';
    return buildSandboxedPreviewHtml(student.filePath, assignedCode, repoFiles, previewRole);
  }, [student, assignedCode, repoFiles, previewRole, previewKey]);

  async function checkPortalWindowLive(): Promise<ReturnType<typeof evaluatePortalWindow>> {
    const latest = loadLabSettings();
    if (latest.appsScriptUrl.trim()) {
      await syncPortalConfigFromGoogleSheet(latest.appsScriptUrl).catch(() => null);
    }
    const updated = loadLabSettings();
    setLabSettingsState(updated);
    const now = Date.now();
    setNowTick(now);
    return evaluatePortalWindow(updated, now);
  }

  function appendContributorLine(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!student) return;
    if (isPortalLocked) {
      setBanner({ type: 'error', text: portalWindow.message });
      return;
    }
    const entered = rollEntryInput.trim();
    if (!entered) {
      setBanner({
        type: 'error',
        text: 'Please enter your Roll Number or RegNo before adding to CONTRIBUTORS.txt.',
      });
      return;
    }
    const line =
      entered.toUpperCase() === student.regNo.toUpperCase()
        ? `${student.regNo} | ${student.name} | ${student.filePath}`
        : `Roll ${entered} | ${student.regNo} | ${student.name} | ${student.filePath}`;
    if (!contributorsText.toLowerCase().includes(student.regNo.toLowerCase())) {
      setContributorsText((prev) => `${prev.trimEnd()}\n${line}\n`);
    }
    setBanner({
      type: 'success',
      text: `Added your Roll No (${entered}) and RegNo (${student.regNo}) to CONTRIBUTORS.txt.`,
    });
  }

  function runLocalSandboxTest() {
    setPreviewKey((k) => k + 1);
    setSandboxTested(true);
    setBanner({
      type: 'success',
      text: 'Local Sandbox output refreshed and verified. You can now push your changes to GitHub.',
    });
  }

  async function saveSubmissionRecord(
    sourceCodeSnapshot: string
  ): Promise<{ syncedToSheet: boolean; reason?: 'no_url' | 'network_error' | 'window_closed' }> {
    if (!student) return { syncedToSheet: false, reason: 'no_url' };
    const win = await checkPortalWindowLive();
    if (win.state !== 'open') {
      return { syncedToSheet: false, reason: 'window_closed' };
    }
    const prev = currentSubmission;
    const record: SubmissionRecord = {
      id: prev?.id || `sub_${Date.now()}`,
      timestamp: new Date().toISOString(),
      officialEmail: student.email,
      regNo: student.regNo,
      studentName: student.name,
      department: student.department,
      exerciseTitle: student.exerciseTitle,
      branchName: student.branchName,
      filePath: student.filePath,
      repoUrl: repoUrlInput.trim(),
      status: prev?.status === 'Evaluated' ? 'Evaluated' : 'Submitted',
      sourceCode: sourceCodeSnapshot,
      rubric: prev?.rubric || {
        repoAndGitignore: 0,
        conventionalCommits: 0,
        branchingAndConflicts: 0,
        prsAndCodeReview: 0,
        ciPipeline: 0,
        workingPageAndViva: 0,
      },
      rubricScores: prev?.rubricScores,
      rubricCriteriaSnapshot: prev?.rubricCriteriaSnapshot,
      maxMarks: prev?.maxMarks,
      totalMarks: prev?.totalMarks || 0,
      facultyRemarks: prev?.facultyRemarks || '',
    };
    const res = await recordSubmissionToSheetAndLocal(
      record,
      loadLabSettings().appsScriptUrl
    );
    setSubmissions(loadSubmissions());
    return res;
  }

  async function executePush(options?: {
    overrideTarget?: 'assigned' | 'contributors';
    overrideContent?: string;
    forceRemoteSha?: string;
    forceDirectPush?: boolean;
  }) {
    if (!student) return;
    const liveWindow = await checkPortalWindowLive();
    if (liveWindow.state !== 'open') {
      setBanner({ type: 'error', text: liveWindow.message });
      return;
    }
    if (!options?.overrideTarget) {
      if (!contributorsText.toLowerCase().includes(student.regNo.toLowerCase())) {
        setBanner({
          type: 'error',
          text: 'Step 2 required: Add your Roll Number to CONTRIBUTORS.txt before pushing to GitHub.',
        });
        return;
      }
      if (!sandboxTested) {
        setBanner({
          type: 'error',
          text: 'Step 3 required: Click "Run & Verify in Local Sandbox" to test your output before pushing.',
        });
        return;
      }
    }
    const fullMsg = `${commitType}: ${commitSummary.trim()}`;
    if (!isConventionalCommit(fullMsg)) {
      setBanner({
        type: 'error',
        text: 'Commit message must start with feat:, fix:, or style: followed by a short description.',
      });
      return;
    }

    const parsed = parseGitHubRepoUrl(repoUrlInput);
    const token = studentTokenInput.trim() || githubConfig?.token || '';

    if (
      !options?.overrideTarget &&
      !options?.forceDirectPush &&
      parsed &&
      token &&
      pushPermissionBlocked
    ) {
      setBusy(true);
      setBanner(null);
      try {
        const upstreamCfg: GitHubConfig = { owner: parsed.owner, repo: parsed.repo, token };
        const freshDiag = await verifyRepoAccess(upstreamCfg);
        setRepoAccessDiag(freshDiag);
        if (freshDiag.canPush) {
          setPushPermissionBlocked(false);
        } else if (
          freshDiag.tokenType === 'classic' &&
          freshDiag.hasRepoScope &&
          freshDiag.authenticatedUser
        ) {
          await handleForkAndPushAndPr(freshDiag);
          return;
        }
      } catch {
        // Fall through to normal push path if re-verification fails
      }
    }

    const activeFileContent =
      options?.overrideTarget === 'assigned' && options.overrideContent !== undefined
        ? options.overrideContent
        : assignedCode;
    const activeContribContent =
      options?.overrideTarget === 'contributors' && options.overrideContent !== undefined
        ? options.overrideContent
        : contributorsText;

    setBusy(true);
    setBanner(null);

    try {
      const prTitle = `${student.regNo}: ${student.exerciseTitle}`;

      if (parsed && token) {
        const cfg: GitHubConfig = { owner: parsed.owner, repo: parsed.repo, token };
        await createBranchFrom(cfg, student.branchName, student.moduleBranch);
        setBranchReady(true);

        if (!options?.overrideTarget || options.overrideTarget === 'assigned') {
          try {
            const res = await putFileContent(
              cfg,
              student.filePath,
              activeFileContent,
              fullMsg,
              student.branchName,
              {
                expectedSha: clonedFileSha || undefined,
                forceRemoteSha:
                  options?.overrideTarget === 'assigned' ? options.forceRemoteSha : undefined,
              }
            );
            setClonedFileSha(res.fileSha);
          } catch (err) {
            if (err instanceof GitConflictError) {
              setConflictTarget('assigned');
              setConflict({
                filePath: student.filePath,
                branchName: student.branchName,
                localContent: activeFileContent,
                remoteContent: err.remoteContent,
                remoteSha: err.remoteSha,
              });
              setBusy(false);
              return;
            }
            throw err;
          }
        }

        if (!options?.overrideTarget || options.overrideTarget === 'contributors') {
          try {
            const res = await putFileContent(
              cfg,
              'CONTRIBUTORS.txt',
              activeContribContent,
              `${fullMsg} (update CONTRIBUTORS.txt)`,
              student.branchName,
              {
                expectedSha: clonedContribSha || undefined,
                forceRemoteSha:
                  options?.overrideTarget === 'contributors' ? options.forceRemoteSha : undefined,
              }
            );
            setClonedContribSha(res.fileSha);
          } catch (err) {
            if (err instanceof GitConflictError) {
              setConflictTarget('contributors');
              setConflict({
                filePath: 'CONTRIBUTORS.txt',
                branchName: student.branchName,
                localContent: activeContribContent,
                remoteContent: err.remoteContent,
                remoteSha: err.remoteSha,
              });
              setBusy(false);
              return;
            }
            throw err;
          }
        }

        let prNotice = '';
        try {
          const branches = await listBranches(cfg);
          const targetBase = branches.some((b) => b.name === student.moduleBranch)
            ? student.moduleBranch
            : branches.find((b) => b.name === 'main')?.name ||
              branches.find((b) => b.name === 'master')?.name ||
              student.moduleBranch;
          const pr = await createPullRequest(
            cfg,
            prTitle,
            student.branchName,
            targetBase,
            `Submitted by ${student.name} (${student.regNo}) for \`${student.filePath}\`.`
          );
          prNotice = ` and opened PR #${pr.number} → ${targetBase}`;
        } catch (prErr) {
          const msg = prErr instanceof Error ? prErr.message.toLowerCase() : '';
          if (msg.includes('pull request already exists')) {
            prNotice = ` and updated open PR → ${student.moduleBranch}`;
          } else {
            throw prErr;
          }
        }

        setPushPermissionBlocked(false);
        const sheetRes = await saveSubmissionRecord(activeFileContent);
        setBanner({
          type: 'success',
          text: sheetRes.syncedToSheet
            ? `Pushed ${student.filePath} to GitHub branch "${student.branchName}"${prNotice}, and synced to Google Sheet.`
            : sheetRes.reason === 'no_url'
              ? `Pushed ${student.filePath} to GitHub branch "${student.branchName}"${prNotice}. Faculty can evaluate directly from GitHub.`
              : `Pushed ${student.filePath} to GitHub branch "${student.branchName}"${prNotice} (Google Sheet sync failed).`,
        });
      } else {
        const state = loadLocalLabState();
        if (!state.branches[student.branchName]) {
          state.branches[student.branchName] = {
            ...(state.branches[student.moduleBranch] || state.branches.main || {}),
          };
          state.branchParents[student.branchName] = student.moduleBranch;
        }

        // Detect simulated remote conflict if branch file changed externally since clone
        const remoteAssigned = state.branches[student.branchName][student.filePath] || '';
        if (
          !options?.forceRemoteSha &&
          clonedFileSha &&
          remoteAssigned &&
          remoteAssigned !== clonedFileSha &&
          remoteAssigned !== activeFileContent
        ) {
          setConflictTarget('assigned');
          setConflict({
            filePath: student.filePath,
            branchName: student.branchName,
            localContent: activeFileContent,
            remoteContent: remoteAssigned,
            remoteSha: 'local-resolved',
          });
          setBusy(false);
          return;
        }

        state.branches[student.branchName][student.filePath] = activeFileContent;
        state.branches[student.branchName]['CONTRIBUTORS.txt'] = activeContribContent;

        const commitObj = {
          id: 'c' + Math.random().toString(16).slice(2, 8),
          message: fullMsg,
          author: `${student.name} (${student.regNo})`,
          timestamp: new Date().toISOString(),
          filesChanged: [student.filePath, 'CONTRIBUTORS.txt'],
        };
        state.commitsByBranch[student.branchName] = [
          ...(state.commitsByBranch[student.branchName] || []),
          commitObj,
        ];

        const existingPr = state.pullRequests.find(
          (p) => p.headBranch === student.branchName && p.status === 'open'
        );
        let localPrNum = existingPr?.number;
        if (!existingPr) {
          localPrNum = state.pullRequests.reduce((m, p) => Math.max(m, p.number), 0) + 1;
          state.pullRequests.push({
            number: localPrNum,
            title: prTitle,
            headBranch: student.branchName,
            baseBranch: student.moduleBranch,
            author: `${student.name} (${student.regNo})`,
            rollNo: student.rollNo,
            status: 'open',
            ciPassed: true,
            hasConflict: false,
            commits: state.commitsByBranch[student.branchName] || [],
            reviews: [],
            createdAt: new Date().toISOString(),
          });
        } else {
          existingPr.commits = state.commitsByBranch[student.branchName] || [];
        }

        saveLocalLabState(state);
        setLocalState({ ...state });
        setClonedFileSha(activeFileContent);
        setClonedContribSha(activeContribContent);
        setBranchReady(true);

        setPushPermissionBlocked(false);
        const sheetRes = await saveSubmissionRecord(activeFileContent);
        setBanner({
          type: 'success',
          text: sheetRes.syncedToSheet
            ? `Pushed ${student.filePath} to "${student.branchName}" (${commitObj.id}), opened PR #${localPrNum} → ${student.moduleBranch}, and synced to Google Sheet.`
            : `Pushed ${student.filePath} to "${student.branchName}" (${commitObj.id}) and opened PR #${localPrNum} → ${student.moduleBranch}.`,
        });
      }
    } catch (err) {
      if (isPatPermissionError(err)) {
        setPushPermissionBlocked(true);
      }
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Push & PR failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCurrentCodeToSheet() {
    if (!student) return;
    setSheetSaveBusy(true);
    try {
      const nowIso = new Date().toISOString();
      writeStudentDraft(student.regNo, student.filePath, {
        code: assignedCode,
        contributorsText,
        commitSummary,
        savedAt: nowIso,
      });

      const sheetRes = await saveSubmissionRecord(assignedCode);
      if (sheetRes.reason === 'window_closed') {
        setBanner({
          type: 'error',
          text: evaluatePortalWindow(loadLabSettings()).message,
        });
        return;
      }

      setLastSavedAt(
        new Date(nowIso).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1800);

      if (sheetRes.syncedToSheet) {
        setBanner({
          type: 'success',
          text: `Saved current code for ${student.filePath} to Google Sheet & Local Evaluator. You can resume across lab systems or push to GitHub anytime before closing time.`,
        });
      } else if (sheetRes.reason === 'no_url') {
        setBanner({
          type: 'info',
          text: `Saved ${student.filePath} in this browser's Local Evaluator (no Google Apps Script URL is connected yet to sync with Google Sheet).`,
        });
      } else {
        setBanner({
          type: 'error',
          text: `Saved ${student.filePath} locally in this browser, but syncing to Google Sheet failed. Verify the Apps Script Web App deployment and try again.`,
        });
      }
    } finally {
      setSheetSaveBusy(false);
    }
  }

  async function handleForkAndPushAndPr(verifiedDiag?: RepoAccessDiagnostics) {
    if (!student) return;
    const liveWindow = await checkPortalWindowLive();
    if (liveWindow.state !== 'open') {
      setBanner({ type: 'error', text: liveWindow.message });
      return;
    }
    if (!contributorsText.toLowerCase().includes(student.regNo.toLowerCase())) {
      setBanner({
        type: 'error',
        text: 'Step 2 required: Add your Roll Number to CONTRIBUTORS.txt before pushing.',
      });
      return;
    }
    if (!sandboxTested) {
      setBanner({
        type: 'error',
        text: 'Step 3 required: Click "Run & Verify in Local Sandbox" to test your output before pushing.',
      });
      return;
    }
    const fullMsg = `${commitType}: ${commitSummary.trim()}`;
    if (!isConventionalCommit(fullMsg)) {
      setBanner({
        type: 'error',
        text: 'Commit message must start with feat:, fix:, or style: followed by a short description.',
      });
      return;
    }

    const parsed = parseGitHubRepoUrl(repoUrlInput);
    const token = studentTokenInput.trim() || githubConfig?.token || '';
    if (!parsed || !token) {
      setBanner({
        type: 'error',
        text: 'Connect a Classic PAT (ghp_... with "repo" scope) to fork and open a Pull Request.',
      });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const upstreamCfg: GitHubConfig = { owner: parsed.owner, repo: parsed.repo, token };
      const diag = verifiedDiag || (await verifyRepoAccess(upstreamCfg));
      setRepoAccessDiag(diag);

      if (diag.canPush) {
        setPushPermissionBlocked(false);
        await executePush({ forceDirectPush: true });
        return;
      }

      if (diag.tokenType === 'fine-grained') {
        throw new Error(
          'Cross-repository Pull Requests require a Classic PAT (Tokens (classic) → ghp_...) with the "repo" scope checked. Fine-grained PATs cannot open PRs on external/organization repositories.'
        );
      }
      if (!diag.authenticatedUser) {
        throw new Error('Could not verify your GitHub username from the PAT.');
      }

      const upstreamBranches = await listBranches(upstreamCfg);
      if (upstreamBranches.length === 0) {
        writeStudentDraft(student.regNo, student.filePath, {
          code: assignedCode,
          contributorsText,
          commitSummary,
          savedAt: new Date().toISOString(),
        });
        const sheetRes = await saveSubmissionRecord(assignedCode);
        setPushPermissionBlocked(true);
        setBanner({
          type: 'error',
          text: `Cannot fork or open a PR yet because ${upstreamCfg.owner}/${upstreamCfg.repo} has 0 commits (empty repository). Your code draft and submission backup have been saved${sheetRes.syncedToSheet ? ' (and synced to the Faculty Google Sheet)' : ''}. Ask your faculty to click "Initialize Starter Repo & 3 Branches" in the Faculty Console — or accept your GitHub Collaborator invite on ${upstreamCfg.owner}/${upstreamCfg.repo} and click Auto Git Push & Open PR again.`,
        });
        return;
      }

      const forkCfg = await ensureFork(upstreamCfg, diag.authenticatedUser);
      await createBranchFrom(forkCfg, student.branchName, student.moduleBranch);
      const filePushRes = await putFileContent(
        forkCfg,
        student.filePath,
        assignedCode,
        fullMsg,
        student.branchName
      );
      setClonedFileSha(filePushRes.fileSha);
      const contribPushRes = await putFileContent(
        forkCfg,
        'CONTRIBUTORS.txt',
        contributorsText,
        `${fullMsg} (update CONTRIBUTORS.txt)`,
        student.branchName
      );
      setClonedContribSha(contribPushRes.fileSha);

      const targetBase = upstreamBranches.some((b) => b.name === student.moduleBranch)
        ? student.moduleBranch
        : diag.defaultBranch || 'main';

      let prSummary = `Pushed ${student.filePath} to your fork (${forkCfg.owner}/${forkCfg.repo} → ${student.branchName})`;
      try {
        const pr = await createPullRequest(
          upstreamCfg,
          `${student.regNo}: ${student.exerciseTitle}`,
          `${forkCfg.owner}:${student.branchName}`,
          targetBase,
          `Submitted from fork by ${student.name} (${student.regNo}) for \`${student.filePath}\`.`
        );
        prSummary = `${prSummary} and opened PR #${pr.number} → ${upstreamCfg.owner}/${upstreamCfg.repo}:${targetBase}.`;
      } catch (prErr) {
        const prMsg = prErr instanceof Error ? prErr.message.toLowerCase() : '';
        if (prMsg.includes('pull request already exists')) {
          prSummary = `${prSummary} and updated your existing Pull Request to ${targetBase}.`;
        } else {
          throw prErr;
        }
      }

      const sheetRes = await saveSubmissionRecord(assignedCode);
      setBranchReady(true);
      setBanner({
        type: 'success',
        text: `${prSummary}${sheetRes.syncedToSheet ? ' Synced to Google Sheet.' : ''}`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Fork & Pull Request failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveConflict(choice: 'local' | 'remote' | 'merge') {
    if (!conflict) return;
    if (choice === 'remote') {
      if (conflictTarget === 'assigned') {
        setAssignedCode(conflict.remoteContent);
        setClonedFileSha(conflict.remoteSha);
      } else {
        setContributorsText(conflict.remoteContent);
        setClonedContribSha(conflict.remoteSha);
      }
      setConflict(null);
      setBanner({
        type: 'info',
        text: `Updated your editor with the remote version of ${conflict.filePath}.`,
      });
      return;
    }

    let nextContent = conflict.localContent;
    if (choice === 'merge') {
      const remoteLines = conflict.remoteContent.split('\n');
      const localLines = conflict.localContent.split('\n');
      const seen = new Set<string>();
      const combined: string[] = [];
      for (const line of [...remoteLines, ...localLines]) {
        const key = line.trimEnd();
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(line);
        }
      }
      nextContent = combined.join('\n');
      if (conflictTarget === 'assigned') setAssignedCode(nextContent);
      else setContributorsText(nextContent);
    }

    const sha = conflict.remoteSha;
    const target = conflictTarget;
    setConflict(null);
    await executePush({
      overrideTarget: target,
      overrideContent: nextContent,
      forceRemoteSha: sha,
    });
  }

  function blockClipboardAction(e: React.SyntheticEvent, label: string) {
    e.preventDefault();
    setBanner({
      type: 'error',
      text: `${label} is disabled in the student code editor. Type your code manually.`,
    });
  }

  function saveCurrentDraft(options?: { showBanner?: boolean }) {
    if (!student) return;
    if (isPortalLocked) {
      if (options?.showBanner) {
        setBanner({ type: 'error', text: portalWindow.message });
      }
      return;
    }
    const nowIso = new Date().toISOString();
    const saved = writeStudentDraft(student.regNo, student.filePath, {
      code: assignedCode,
      contributorsText,
      commitSummary,
      savedAt: nowIso,
    });
    if (saved) {
      setLastSavedAt(
        new Date(nowIso).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1800);
      if (options?.showBanner) {
        setBanner({
          type: 'success',
          text: `Saved current code draft for ${student.filePath}. If you sign out or close the browser, you can resume right where you left off after logging back in.`,
        });
      }
    } else if (options?.showBanner) {
      setBanner({
        type: 'error',
        text: 'Unable to save draft to browser storage (storage quota full or blocked).',
      });
    }
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 's') {
      e.preventDefault();
      saveCurrentDraft({ showBanner: true });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (key === 'v' || key === 'c' || key === 'x')) {
      e.preventDefault();
      setBanner({
        type: 'error',
        text: 'Copy, cut, and paste shortcuts are disabled in the student code editor.',
      });
    } else if (e.shiftKey && key === 'insert') {
      e.preventDefault();
      setBanner({
        type: 'error',
        text: 'Pasting is disabled in the student code editor.',
      });
    }
  }

  function handleEditorBeforeInput(e: React.FormEvent<HTMLTextAreaElement>) {
    const native = e.nativeEvent as InputEvent;
    if (
      native?.inputType === 'insertFromPaste' ||
      native?.inputType === 'insertFromDrop' ||
      native?.inputType === 'deleteByCut'
    ) {
      e.preventDefault();
      setBanner({
        type: 'error',
        text: 'Copy, cut, and paste are disabled in the student code editor.',
      });
    }
  }

  async function handleRecheckSebEnvironment() {
    setSebCheckingBusy(true);
    try {
      const s = loadLabSettings();
      if (s.appsScriptUrl.trim()) {
        await syncPortalConfigFromGoogleSheet(s.appsScriptUrl).catch(() => null);
      }
      setLabSettingsState(loadLabSettings());
      setNowTick(Date.now());
      setInSeb(isRunningInSafeExamBrowser());
    } finally {
      setSebCheckingBusy(false);
    }
  }

  if (sebConfigChecking && !student) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-md items-center justify-center px-6 py-10">
        <section className="w-full rounded-xl border border-slate-200 bg-white p-6 text-center">
          <RefreshCw className="mx-auto h-6 w-6 animate-spin text-teal-700" />
          <h1 className="mt-3 text-base font-bold text-slate-900">
            Checking Lab Portal &amp; Exam Security Policy
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Syncing faculty settings from Google Sheet...
          </p>
        </section>
      </div>
    );
  }

  if (labSettingsState.sebEnabled && !inSeb) {
    const sebFileUrl = getDefaultHostedSebUrl(labSettingsState.sebConfigUrl);
    const sebDeepLink = buildSebDeepLink(sebFileUrl);
    const startUrl = labSettingsState.sebPortalUrl || getDefaultStudentPortalUrl();

    return (
      <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-lg items-center justify-center px-6 py-10">
        <section className="w-full rounded-xl border border-indigo-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-indigo-50 p-2.5 text-indigo-700">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Safe Exam Browser Required
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Faculty has locked this assessment in{' '}
                <strong>
                  {labSettingsState.sebWindowMode === 'fullscreen'
                    ? 'Safe Exam Browser Full-Screen Mode'
                    : 'Safe Exam Browser Kiosk Full-Screen Mode'}
                </strong>{' '}
                with window switching and external copy/paste disabled. Standard browsers cannot be used.
              </p>
            </div>
          </div>

          {portalWindow.hasSchedule && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                portalWindow.state === 'open'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : portalWindow.state === 'before_open'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <Calendar className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">
                  {portalWindow.state === 'open'
                    ? 'Submission Window Open'
                    : portalWindow.state === 'before_open'
                      ? 'Submission Window Scheduled (Not Open Yet)'
                      : 'Submission Window Closed'}
                </div>
                <div className="mt-0.5 text-[11px]">
                  Opens: <strong>{portalWindow.openLabel}</strong> · Closes:{' '}
                  <strong>{portalWindow.closeLabel}</strong>
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 space-y-2.5">
            <a
              href={sebDeepLink}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"
            >
              <ExternalLink className="h-4 w-4" />
              Open in Safe Exam Browser
            </a>

            <button
              type="button"
              onClick={() =>
                downloadSebConfigFile(
                  buildSebConfigPlistXml({
                    startURL: startUrl,
                    windowMode: labSettingsState.sebWindowMode || 'kiosk',
                    quitPasswordHash: labSettingsState.sebQuitPasswordHash,
                  }),
                  'ca2-exam.seb'
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-indigo-700" />
              Download Exam Config (ca2-exam.seb)
            </button>

            <button
              type="button"
              disabled={sebCheckingBusy}
              onClick={handleRecheckSebEnvironment}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sebCheckingBusy ? 'animate-spin' : ''}`} />
              {sebCheckingBusy ? 'Checking SEB & Syncing Sheet...' : 'Re-check SEB Environment'}
            </button>
          </div>

          <ol className="mt-5 list-inside list-decimal space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <li>Make sure <strong>Safe Exam Browser (SEB)</strong> is installed on this computer.</li>
            <li>
              Click <strong>Open in Safe Exam Browser</strong> above — or click{' '}
              <strong>Download Exam Config (ca2-exam.seb)</strong> and double-click the downloaded file.
            </li>
            <li>
              Sign in with your Official Email &amp; RegNo inside SEB full-screen mode to code, save to Google Sheet, and push to GitHub.
            </li>
          </ol>

          <p className="mt-3 text-[11px] text-slate-500">
            Launch target:{' '}
            <span className="break-all font-mono text-slate-700">{sebDeepLink}</span>
          </p>
        </section>
      </div>
    );
  }

  // STEP 1: Student Login (Official Email + Reg No)
  if (!student) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-md items-center justify-center px-6 py-10">
        <section className="w-full rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Student Lab Login</h1>
              <p className="mt-1 text-sm text-slate-600">
                Sign in with your Official Email and Registration Number to access your mapped exercise.
              </p>
            </div>
            {inSeb && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                SEB Active
              </span>
            )}
          </div>

          {linkedTaskHint && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Assigned File Link: <strong className="font-mono text-slate-900">{linkedTaskHint.filePath}</strong>
            </div>
          )}

          {portalWindow.hasSchedule && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                portalWindow.state === 'open'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : portalWindow.state === 'before_open'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <Calendar className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">
                  {portalWindow.state === 'open'
                    ? 'Submission Window Open'
                    : portalWindow.state === 'before_open'
                      ? 'Submission Window Scheduled (Not Open Yet)'
                      : 'Submission Window Closed'}
                </div>
                <div className="mt-0.5 text-[11px]">
                  Opens: <strong>{portalWindow.openLabel}</strong> · Closes:{' '}
                  <strong>{portalWindow.closeLabel}</strong>
                </div>
              </div>
            </div>
          )}

          {loginError && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleStudentLogin} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="stuEmail">
                Official Email
              </label>
              <input
                id="stuEmail"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="26SP216XXXX@student.hindustanuiv.ac.in"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="stuRegNo">
                Registration Number (RegNo)
              </label>
              <input
                id="stuRegNo"
                type="text"
                required
                value={regNoInput}
                onChange={(e) => setRegNoInput(e.target.value)}
                placeholder="e.g., 26SP216XXXX, 26SP217XXXX, 26SP218XXXX"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-teal-700 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {loginBusy ? 'Verifying...' : 'Sign In'}
            </button>
          </form>
        </section>
      </div>
    );
  }

  // Printable PDF Report View (accessible immediately after login once evaluated)
  if (showPdfReport && currentSubmission) {
    return (
      <SubmissionPdfReport
        submission={currentSubmission}
        repoFiles={repoFiles}
        onClose={() => setShowPdfReport(false)}
      />
    );
  }

  // STEP 2: Clone Faculty Repository
  if (!cloned) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-6xl items-center justify-center px-6 py-8">
        <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Connect GitHub PAT &amp; Open Workspace</h1>
              <p className="mt-1 text-sm text-slate-600">
                Welcome, <strong className="text-slate-900">{student.name}</strong> ({student.regNo} · {student.department}).
              </p>
            </div>
            <div className="flex items-center gap-2">
              {inSeb && (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  SEB Active
                </span>
              )}
              {inSeb && !isFullscreen && (
                <button
                  type="button"
                  onClick={requestExamFullscreen}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Full Screen
                </button>
              )}
              <button
                type="button"
                onClick={() => setManualOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Manual (PDF)
              </button>
              <button
                type="button"
                onClick={() => setStudent(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
            <div>
              <span className="text-slate-500">Assigned Exercise:</span>{' '}
              <strong className="text-slate-900">{student.exerciseTitle}</strong>
            </div>
            <div>
              <span className="text-slate-500">Mapped Branch:</span>{' '}
              <strong className="font-mono text-teal-800">{student.branchName}</strong> (from{' '}
              <span className="font-mono">{student.moduleBranch}</span>)
            </div>
            <div>
              <span className="text-slate-500">Assigned File:</span>{' '}
              <strong className="font-mono text-slate-900">{student.filePath}</strong>
            </div>
          </div>

          {portalWindow.hasSchedule && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                portalWindow.state === 'open'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : portalWindow.state === 'before_open'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">
                  {portalWindow.state === 'open'
                    ? 'Submission Window Open'
                    : portalWindow.state === 'before_open'
                      ? 'Portal Not Open Yet (Read-Only)'
                      : 'Submission Window Closed (Read-Only)'}
                </div>
                <div className="mt-0.5 text-[11px]">{portalWindow.message}</div>
              </div>
            </div>
          )}

          {banner && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{banner.text}</span>
            </div>
          )}

          <form onSubmit={handleCloneRepository} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="stuProgram">
                    Program / Department
                  </label>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Read-Only
                  </span>
                </div>
                <input
                  id="stuProgram"
                  type="text"
                  readOnly
                  aria-readonly="true"
                  value={student.department}
                  className="w-full cursor-not-allowed rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="stuMappedBranch">
                    Mapped Student Branch
                  </label>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Read-Only
                  </span>
                </div>
                <input
                  id="stuMappedBranch"
                  type="text"
                  readOnly
                  aria-readonly="true"
                  value={student.branchName}
                  className="w-full cursor-not-allowed rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 font-mono text-xs font-semibold text-teal-800 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700" htmlFor="cloneRepoUrl">
                  Faculty GitHub Repository Link
                </label>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  Read-Only
                </span>
              </div>
              <input
                id="cloneRepoUrl"
                type="text"
                required
                readOnly
                aria-readonly="true"
                value={repoUrlInput}
                placeholder="https://github.com/faculty/PatientTracker-MCA"
                className="w-full cursor-not-allowed rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Program, Faculty Repository (synced from Google Sheet in Read-Only mode), and Branch are auto-mapped from faculty settings. Just paste your GitHub PAT below.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="cloneToken">
                Your GitHub Classic PAT (Optional for Local Sandbox)
              </label>
              <input
                id="cloneToken"
                type="password"
                value={studentTokenInput}
                onChange={(e) => setStudentTokenInput(e.target.value)}
                placeholder="ghp_... (Classic PAT with 'repo' scope — kept in memory)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-teal-700 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Use a <strong>Classic PAT</strong> (GitHub → Settings → Developer settings → <strong>Tokens (classic)</strong> → check <strong>repo</strong>). Fine-grained PATs (<span className="font-mono">github_pat_...</span>) are locked to your personal account and stay read-only on organization/faculty repos even if all Read/Write boxes are checked. Leave empty for Local Sandbox.
              </p>
            </div>

            <button
              type="submit"
              disabled={cloneBusy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <FolderGit2 className="h-4 w-4" />
              {cloneBusy ? 'Connecting & Loading File...' : 'Connect PAT & Open Exercise Editor'}
            </button>
          </form>
        </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
            <FormFieldGuidePanel
              rollNo={student.rollNo}
              filePath={student.filePath}
              exerciseSummary={student.exerciseTitle}
              exerciseTitle={`${student.name} (${student.regNo}) · ${student.filePath}`}
              customGuides={student.fieldSpecs}
            />
          </section>
        </div>

        <LabManualModal
          open={manualOpen}
          role="student"
          onClose={() => setManualOpen(false)}
        />
      </div>
    );
  }

  const hasContribEntry = contributorsText
    .toLowerCase()
    .includes(student.regNo.toLowerCase());

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-5">
      {/* Student Assignment & Submission Status Header */}
      <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-600">
            <div className="text-sm font-bold text-slate-900">
              {student.name} · <span className="font-mono">{student.regNo}</span> ({student.department})
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span>
                Exercise: <strong className="text-slate-900">{student.exerciseTitle}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Branch: <strong className="font-mono text-teal-800">{student.branchName}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                File: <strong className="font-mono text-slate-900">{student.filePath}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {inSeb && (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                SEB Active
              </span>
            )}
            {inSeb && !isFullscreen && (
              <button
                type="button"
                onClick={requestExamFullscreen}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Enter Full Screen
              </button>
            )}
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Manual (PDF)
            </button>
            {currentSubmission?.status === 'Evaluated' ? (
              <button
                type="button"
                onClick={() => setShowPdfReport(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <FileText className="h-3.5 w-3.5" />
                Generate PDF Report ({currentSubmission.totalMarks}/
                {currentSubmission.maxMarks || getRubricMaxTotal(loadRubricCriteria())})
              </button>
            ) : (
              <button
                type="button"
                disabled
                aria-readonly="true"
                title="Enabled automatically after faculty completes rubric evaluation"
                className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-500"
              >
                <Lock className="h-3.5 w-3.5" />
                Generate PDF Report ({currentSubmission ? currentSubmission.status : 'Awaiting Evaluation'})
              </button>
            )}

            <button
              type="button"
              disabled={evalRefreshBusy}
              onClick={handleRefreshEvaluationStatus}
              title="Refresh evaluation status from faculty / Google Sheet"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${evalRefreshBusy ? 'animate-spin' : ''}`} />
              Check Status
            </button>

            {!githubConfig && (
              <button
                type="button"
                onClick={onOpenGitHubModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:border-teal-700 hover:text-teal-800"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Connect GitHub
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                saveCurrentDraft();
                setCloned(false);
                setStudent(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {(() => {
          const effectiveSummary =
            student.customSummary || taskMeta?.summary || student.exerciseTitle;
          const effectiveValidationHint =
            student.customValidationHint ||
            taskMeta?.validationHint ||
            'Use getData() / saveData() in shared/storage.js and follow the Form Field Specification below.';
          const effectiveJsonStore =
            student.customJsonStore ||
            student.fieldSpecs?.[0]?.jsonStore ||
            taskMeta?.jsonStore ||
            '';
          const effectiveJsonKeys =
            student.customJsonKeys && student.customJsonKeys.length > 0
              ? student.customJsonKeys
              : student.fieldSpecs && student.fieldSpecs.length > 0
                ? student.fieldSpecs.flatMap((g) => g.fields.map((f) => f.jsonKeyOrId))
                : taskMeta?.jsonKeys || [];

          return (
            <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong className="text-slate-900">Instructions:</strong> {effectiveSummary} —{' '}
                  <span className="text-slate-500">{effectiveValidationHint}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {effectiveJsonStore && (
                    <span className="font-mono text-slate-500">
                      Store: {effectiveJsonStore}
                      {effectiveJsonKeys.length > 0 ? ` (${effectiveJsonKeys.join(', ')})` : ''}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowFieldGuide((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    <TableProperties className="h-3.5 w-3.5" />
                    <span>{showFieldGuide ? 'Hide Field Spec' : 'Form Elements & Field Guide'}</span>
                    {showFieldGuide ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>

              {showFieldGuide && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <FormFieldGuidePanel
                    rollNo={student.rollNo}
                    filePath={student.filePath}
                    exerciseSummary={student.exerciseTitle}
                    exerciseTitle={`${student.name} (${student.regNo}) · ${student.filePath}`}
                    customGuides={student.fieldSpecs}
                    compact
                  />
                </div>
              )}
            </div>
          );
        })()}

        {portalWindow.hasSchedule && (
          <div
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs ${
              portalWindow.state === 'open'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : portalWindow.state === 'before_open'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                <strong>
                  {portalWindow.state === 'open'
                    ? 'Portal Open'
                    : portalWindow.state === 'before_open'
                      ? 'Portal Locked (Not Open Yet)'
                      : 'Portal Closed (Submission Window Ended)'}
                </strong>{' '}
                — {portalWindow.message}
              </span>
            </div>
            <span className="font-mono text-[11px]">
              {portalWindow.openLabel} → {portalWindow.closeLabel}
            </span>
          </div>
        )}

        {currentSubmission?.status === 'Evaluated' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
            <div>
              <span className="font-bold">
                Faculty Evaluation Complete · {currentSubmission.totalMarks} /{' '}
                {currentSubmission.maxMarks || getRubricMaxTotal(loadRubricCriteria())}
              </span>
              <span className="ml-2 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                PDF Ready
              </span>
              {currentSubmission.facultyRemarks && (
                <span className="ml-2 text-emerald-900">
                  <strong>Remarks:</strong> {currentSubmission.facultyRemarks}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowPdfReport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <FileText className="h-3.5 w-3.5" />
              View &amp; Print Lab Record PDF
            </button>
          </div>
        )}

        {currentSubmission?.status === 'Needs Revision' && currentSubmission.facultyRemarks && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <strong>Faculty Feedback:</strong> {currentSubmission.facultyRemarks}
          </div>
        )}
      </section>

      {banner && (
        <div
          className={`mb-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : banner.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Dual Pane: Assigned File Code Sandbox + Live Output Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('assigned')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-xs font-semibold ${
                  activeTab === 'assigned'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Step 1: {student.filePath}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('storage-ref')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-xs font-semibold ${
                  activeTab === 'storage-ref'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                shared/storage.js (Read-Only)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                {activeTab === 'assigned'
                  ? isPortalLocked
                    ? 'Read-Only (Outside Portal Time Window)'
                    : lastSavedAt
                      ? `Saved ${lastSavedAt} · Copy/Paste Disabled`
                      : 'Copy/Paste Disabled'
                  : 'Locked Reference File'}
              </span>
              {activeTab === 'assigned' && (
                <>
                  <button
                    type="button"
                    disabled={isPortalLocked}
                    onClick={() => saveCurrentDraft({ showBanner: true })}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                      justSaved
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {justSaved ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Save className="h-3 w-3" />
                    )}
                    {justSaved ? 'Saved' : 'Save Code'}
                  </button>
                  <button
                    type="button"
                    disabled={isPortalLocked || sheetSaveBusy || busy}
                    onClick={handleSaveCurrentCodeToSheet}
                    className="inline-flex items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <FileSpreadsheet className="h-3 w-3" />
                    {sheetSaveBusy ? 'Saving to Sheet...' : 'Save to Google Sheet'}
                  </button>
                  <button
                    type="button"
                    disabled={isPortalLocked}
                    onClick={() => {
                      if (isPortalLocked) return;
                      const starter =
                        student.customStarterCode ||
                        taskMeta?.starterCode ||
                        loadAssignments().find((a) => a.filePath === student.filePath)?.starterCode ||
                        '';
                      setAssignedCode(starter);
                      setSandboxTested(false);
                      setLastSavedAt(null);
                      removeStudentDraft(student.regNo, student.filePath);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Starter
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="relative flex-1">
            {activeTab === 'assigned' && (
              <textarea
                value={assignedCode}
                readOnly={isPortalLocked}
                aria-readonly={isPortalLocked}
                onChange={(e) => {
                  if (isPortalLocked) return;
                  const next = e.target.value;
                  setAssignedCode(next);
                  setSandboxTested(false);
                  const nowIso = new Date().toISOString();
                  if (
                    writeStudentDraft(student.regNo, student.filePath, {
                      code: next,
                      contributorsText,
                      commitSummary,
                      savedAt: nowIso,
                    })
                  ) {
                    setLastSavedAt(
                      new Date(nowIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    );
                  }
                }}
                onCopy={(e) => blockClipboardAction(e, 'Copying')}
                onCut={(e) => blockClipboardAction(e, 'Cutting')}
                onPaste={(e) => blockClipboardAction(e, 'Pasting')}
                onDrop={(e) => blockClipboardAction(e, 'Drag & drop')}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={handleEditorKeyDown}
                onBeforeInput={handleEditorBeforeInput}
                spellCheck={false}
                aria-label="Assigned file code editor"
                className="h-[380px] w-full resize-none border-0 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
              />
            )}
            {activeTab === 'storage-ref' && (
              <div className="flex h-[380px] flex-col bg-slate-950">
                <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2 text-[11px] font-medium text-amber-300">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Read-Only Reference — shared/storage.js is locked by faculty and cannot be edited or pushed by students.
                  </span>
                </div>
                <pre
                  onCopy={(e) => blockClipboardAction(e, 'Copying')}
                  onCut={(e) => blockClipboardAction(e, 'Cutting')}
                  onContextMenu={(e) => e.preventDefault()}
                  className="flex-1 select-none overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-300"
                >
                  <code>{storageRefCode}</code>
                </pre>
              </div>
            )}
          </div>

          {/* Sequential Steps 2, 3, and 4 */}
          <div className="space-y-4 border-t border-slate-200 bg-slate-50 p-4">
            {/* Step 2: Add Roll Number to CONTRIBUTORS.txt */}
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  Step 2: Add Your Roll Number to <span className="font-mono">CONTRIBUTORS.txt</span>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    hasContribEntry
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {hasContribEntry ? 'Added to CONTRIBUTORS.txt' : 'Pending'}
                </span>
              </div>

              {!hasContribEntry ? (
                <form onSubmit={appendContributorLine} className="mt-2.5 flex flex-wrap items-center gap-2">
                  <input
                    id="contribRollInput"
                    type="text"
                    disabled={isPortalLocked}
                    value={rollEntryInput}
                    onChange={(e) => setRollEntryInput(e.target.value)}
                    placeholder={`Enter Roll No / RegNo (e.g., ${String(student.rollNo).padStart(2, '0')} or ${student.regNo})`}
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={isPortalLocked}
                    className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Add Roll No to CONTRIBUTORS.txt
                  </button>
                </form>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-600">
                  Your entry (<span className="font-mono font-semibold text-slate-800">{student.regNo}</span>) is locked into <span className="font-mono">CONTRIBUTORS.txt</span> and will be included with your push.
                </p>
              )}

              <pre className="mt-2.5 max-h-24 overflow-auto rounded border border-slate-200 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-300">
                <code>{contributorsText}</code>
              </pre>
            </div>

            {/* Step 3: Verify Output in Local Sandbox */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3.5">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Step 3: Test &amp; Verify Output in Local Sandbox
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Run your code in the Live Output panel on the right and confirm it works before pushing to GitHub.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {sandboxTested && (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Output Verified
                  </span>
                )}
                <button
                  type="button"
                  onClick={runLocalSandboxTest}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                >
                  <Play className="h-3.5 w-3.5" />
                  {sandboxTested ? 'Re-run Local Sandbox' : 'Run & Verify in Local Sandbox'}
                </button>
              </div>
            </div>

            {/* Step 4: Commit & Push to GitHub */}
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900">
                  Step 4: Commit &amp; Push to GitHub (<span className="font-mono text-teal-800">{student.branchName}</span>)
                </span>
                <span className="text-[11px] text-slate-500">
                  Branch status:{' '}
                  <strong className={branchReady ? 'text-emerald-700' : 'text-slate-800'}>
                    {branchReady ? 'Ready' : 'Created on first push'}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <select
                    value={commitType}
                    disabled
                    aria-readonly="true"
                    title="Auto-selected from your branch (read-only)"
                    aria-label="Conventional commit prefix (auto-mapped, read-only)"
                    className="w-full cursor-not-allowed rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-2 font-mono text-xs font-semibold text-slate-700 focus:outline-none"
                  >
                    <option value="feat">feat: (auto)</option>
                    <option value="fix">fix: (auto)</option>
                    <option value="style">style: (auto)</option>
                  </select>
                </div>
                <div className="sm:col-span-9">
                  <input
                    type="text"
                    disabled={isPortalLocked}
                    value={commitSummary}
                    onChange={(e) => setCommitSummary(e.target.value)}
                    placeholder="describe your change..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
              </div>

              {isPortalLocked ? (
                <p className="mt-2 text-[11px] font-semibold text-red-700">
                  {portalWindow.message}
                </p>
              ) : (
                (!hasContribEntry || !sandboxTested) && (
                  <p className="mt-2 text-[11px] font-medium text-amber-700">
                    Complete {!hasContribEntry ? 'Step 2 (Add Roll No to CONTRIBUTORS.txt)' : ''}
                    {!hasContribEntry && !sandboxTested ? ' and ' : ''}
                    {!sandboxTested ? 'Step 3 (Run & Verify in Local Sandbox)' : ''} to unlock Auto Git Push &amp; Open PR.
                  </p>
                )
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || sheetSaveBusy || isPortalLocked}
                    onClick={handleSaveCurrentCodeToSheet}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                      pushPermissionBlocked
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100'
                    }`}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {sheetSaveBusy
                      ? 'Saving to Google Sheet...'
                      : 'Save Code to Google Sheet'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy || isPortalLocked || !hasContribEntry || !sandboxTested}
                  onClick={() => executePush()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <GitPullRequest className="h-3.5 w-3.5" />
                  {busy
                    ? 'Pushing & Opening PR...'
                    : isPortalLocked
                      ? portalWindow.state === 'before_open'
                        ? 'Submission Locked Until Open Time'
                        : 'Submission Window Closed'
                      : `Auto Git Push & Open PR → ${student.moduleBranch}`}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
            <div className="text-xs font-semibold text-slate-800">
              Live Output (Local Sandbox) · <span className="font-mono text-slate-500">{student.filePath}</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={previewRole}
                onChange={(e) =>
                  setPreviewRole(e.target.value as 'Admin' | 'Clerk' | 'Doctor' | 'Patient')
                }
                aria-label="Preview session role"
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700"
              >
                <option value="Admin">Role: Admin</option>
                <option value="Clerk">Role: Clerk</option>
                <option value="Doctor">Role: Doctor</option>
                <option value="Patient">Role: Patient</option>
              </select>
              <button
                type="button"
                onClick={runLocalSandboxTest}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Play className="h-3 w-3" />
                Run
              </button>
            </div>
          </div>

          <iframe
            key={previewKey}
            srcDoc={previewHtml}
            sandbox="allow-scripts allow-forms"
            title="Live HTML CSS JS Student Preview"
            className="h-[680px] w-full flex-1 rounded-b-xl border-0 bg-slate-50"
          />
        </div>
      </div>

      <ConflictResolverModal
        conflict={conflict}
        busy={busy}
        onResolve={handleResolveConflict}
        onCancel={() => setConflict(null)}
      />

      <LabManualModal
        open={manualOpen}
        role="student"
        onClose={() => setManualOpen(false)}
      />
    </div>
  );
};
