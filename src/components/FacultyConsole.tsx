import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  GitBranch,
  GitMerge,
  KeyRound,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  TableProperties,
  Trash2,
} from 'lucide-react';
import {
  ALL_SOLUTION_FILES,
  ModuleBranch,
  REPO_STARTER_FILES,
  TASKS_54,
} from '@/src/data/tasks54';
import { ExerciseFormGuide, getFormGuidesForRoll } from '@/src/data/formFieldSpecs';
import {
  GitHubBranchInfo,
  GitHubConfig,
  GitHubPullRequest,
  createBranchFrom,
  createPullRequest,
  ensureRepoInitialized,
  listBranches,
  listPullRequests,
  mergePullRequest,
  putFileContent,
} from '@/src/lib/githubClient';
import {
  LocalLabRepoState,
  LocalPullRequest,
  initializeLocalLabRepo,
  loadAllReferenceFiles,
  loadAssignments,
  loadLocalLabState,
  resetLocalLabRepo,
  saveLocalLabState,
  serializeAssignmentsForRepo,
} from '@/src/lib/localLabStore';
import { buildSandboxedPreviewHtml } from '@/src/lib/sandboxPreview';
import {
  APPS_SCRIPT_TEMPLATE,
  DEFAULT_PLACEHOLDER_REPO_URL,
  DEFAULT_RUBRIC_CRITERIA,
  ENV_APPS_SCRIPT_URL,
  RubricBreakdown,
  RubricCriterion,
  StudentRecord,
  SubmissionRecord,
  evaluatePortalWindow,
  exportRosterToGoogleSheet,
  fromDateTimeLocalValue,
  getFacultyAuth,
  getRubricMaxTotal,
  loadLabSettings,
  loadRubricCriteria,
  loadStudentRoster,
  loadSubmissions,
  normalizeStudentRecord,
  parseGitHubRepoUrl,
  recordSubmissionToSheetAndLocal,
  resolveStudentBranchName,
  saveLabSettings,
  savePortalConfigToSheetAndLocal,
  saveRubricToSheetAndLocal,
  saveStudentRoster,
  saveSubmissions,
  sendFacultyOtp,
  sha256Hex,
  syncPortalConfigFromGoogleSheet,
  syncRosterFromGoogleSheet,
  syncRubricFromGoogleSheet,
  syncSubmissionsFromGitHub,
  syncSubmissionsFromGoogleSheet,
  toDateTimeLocalValue,
  updateFacultyPassword,
} from '@/src/lib/sheetsAndAuth';
import { LabManualModal } from '@/src/components/LabManualModal';
import { FormFieldGuidePanel } from '@/src/components/FormFieldGuidePanel';
import { SubmissionPdfReport } from '@/src/components/SubmissionPdfReport';
import {
  SebWindowMode,
  buildSebConfigPlistXml,
  buildSebDeepLink,
  downloadSebConfigFile,
  getDefaultHostedSebUrl,
  getDefaultStudentPortalUrl,
} from '@/src/lib/safeExamBrowser';

interface Props {
  githubConfig: GitHubConfig | null;
  onConnectGitHub: (cfg: GitHubConfig) => void;
  onOpenGitHubModal: () => void;
  onAuthChange?: (authenticated: boolean) => void;
}

type FacultyTab = 'setup' | 'students' | 'submissions' | 'prs';

export const FacultyConsole: React.FC<Props> = ({
  githubConfig,
  onConnectGitHub,
  onOpenGitHubModal,
  onAuthChange,
}) => {
  // Authentication State
  const [authenticated, setAuthenticated] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'forgot'>('login');
  const [loginUsername, setLoginUsername] = useState('faculty');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  // Forgot Password + Email OTP
  const [forgotEmail, setForgotEmail] = useState('faculty@college.edu');
  const [otpSent, setOtpSent] = useState(false);
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [demoOtpNotice, setDemoOtpNotice] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Change Password Modal
  const [changePassOpen, setChangePassOpen] = useState(false);
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [facultyEmailInput, setFacultyEmailInput] = useState('faculty@college.edu');
  const [changePassMsg, setChangePassMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Lab Configuration
  const [repoUrlInput, setRepoUrlInput] = useState(() => loadLabSettings().repoUrl);
  const [appsScriptInput, setAppsScriptInput] = useState(() => loadLabSettings().appsScriptUrl);
  const [programRepos, setProgramRepos] = useState<Record<string, string>>(
    () => loadLabSettings().programRepos || {}
  );
  const [prefixBranchWithProgram, setPrefixBranchWithProgram] = useState<boolean>(() =>
    Boolean(loadLabSettings().prefixBranchWithProgram)
  );
  const [portalOpenInput, setPortalOpenInput] = useState<string>(() =>
    toDateTimeLocalValue(loadLabSettings().portalOpenAt)
  );
  const [portalCloseInput, setPortalCloseInput] = useState<string>(() =>
    toDateTimeLocalValue(loadLabSettings().portalCloseAt)
  );
  const [newProgName, setNewProgName] = useState('');
  const [newProgRepo, setNewProgRepo] = useState('');
  const [copiedPortal, setCopiedPortal] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Safe Exam Browser (SEB) Lockdown Settings
  const [sebEnabled, setSebEnabled] = useState<boolean>(() => Boolean(loadLabSettings().sebEnabled));
  const [sebWindowMode, setSebWindowMode] = useState<SebWindowMode>(
    () => loadLabSettings().sebWindowMode || 'kiosk'
  );
  const [sebQuitPasswordInput, setSebQuitPasswordInput] = useState('');
  const [sebQuitHash, setSebQuitHash] = useState<string>(
    () => loadLabSettings().sebQuitPasswordHash || ''
  );
  const [sebConfigUrlInput, setSebConfigUrlInput] = useState<string>(
    () => loadLabSettings().sebConfigUrl || ''
  );
  const [sebPortalUrlInput, setSebPortalUrlInput] = useState<string>(
    () => loadLabSettings().sebPortalUrl || getDefaultStudentPortalUrl()
  );
  const [sebPublishBusy, setSebPublishBusy] = useState(false);
  const [copiedSebLink, setCopiedSebLink] = useState(false);

  // Roster & Mapping State
  const [roster, setRoster] = useState<StudentRecord[]>(() =>
    loadStudentRoster().map(normalizeStudentRecord)
  );
  const [newStudentEmail, setNewStudentEmail] = useState('');
  const [newStudentRegNo, setNewStudentRegNo] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentDept, setNewStudentDept] = useState('MCA');
  const [newStudentRollNo, setNewStudentRollNo] = useState<number>(1);
  const [newExerciseMode, setNewExerciseMode] = useState<'preset' | 'custom'>('preset');
  const [newCustomTitle, setNewCustomTitle] = useState('');
  const [newCustomFilePath, setNewCustomFilePath] = useState('');
  const [newCustomModuleBranch, setNewCustomModuleBranch] = useState('module-login');
  const [newCustomBranchName, setNewCustomBranchName] = useState('');
  const [newCustomJsonStore, setNewCustomJsonStore] = useState('');
  const [newCustomSummary, setNewCustomSummary] = useState('');
  const [newCustomStarterCode, setNewCustomStarterCode] = useState('');
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [expandedFieldsRegNo, setExpandedFieldsRegNo] = useState<string | null>(null);
  const [editingExerciseRegNo, setEditingExerciseRegNo] = useState<string | null>(null);
  const [rosterExportBusy, setRosterExportBusy] = useState(false);
  const [specSyncStatus, setSpecSyncStatus] = useState<{
    type: 'success' | 'error';
    text: string;
    needsScriptUpdate?: boolean;
  } | null>(null);

  // Submissions & Rubric Evaluation
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>(() => loadSubmissions());
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [pdfSubId, setPdfSubId] = useState<string | null>(null);
  const [rubricCriteria, setRubricCriteria] = useState<RubricCriterion[]>(() =>
    loadRubricCriteria()
  );
  const [showRubricEditor, setShowRubricEditor] = useState(false);
  const [draftCriteria, setDraftCriteria] = useState<RubricCriterion[]>(() =>
    loadRubricCriteria()
  );
  const [evalScores, setEvalScores] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const c of loadRubricCriteria()) {
      initial[c.id] = c.maxMarks;
    }
    return initial;
  });
  const [evalStatus, setEvalStatus] = useState<'Evaluated' | 'Needs Revision'>('Evaluated');
  const [evalRemarks, setEvalRemarks] = useState('');
  const [refFilesCache, setRefFilesCache] = useState<Record<string, string>>({});

  // GitHub / Local Lab State
  const [localState, setLocalState] = useState<LocalLabRepoState>(() => loadLocalLabState());
  const [ghBranches, setGhBranches] = useState<GitHubBranchInfo[]>([]);
  const [ghPrs, setGhPrs] = useState<GitHubPullRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const [sheetSyncBusy, setSheetSyncBusy] = useState(false);
  const [subSyncBusy, setSubSyncBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [activeTab, setActiveTab] = useState<FacultyTab>('setup');
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    getFacultyAuth().then((cfg) => {
      setFacultyEmailInput(cfg.officialEmail);
      setForgotEmail(cfg.officialEmail);
    });
    loadAllReferenceFiles().then(setRefFilesCache).catch(() => {});
  }, []);

  useEffect(() => {
    if (githubConfig?.owner && githubConfig?.repo) {
      const nextUrl = `https://github.com/${githubConfig.owner}/${githubConfig.repo}`;
      setRepoUrlInput((prev) => {
        const parsedPrev = parseGitHubRepoUrl(prev);
        if (
          parsedPrev &&
          parsedPrev.owner === githubConfig.owner &&
          parsedPrev.repo === githubConfig.repo
        ) {
          return prev;
        }
        return nextUrl;
      });
    }
  }, [githubConfig?.owner, githubConfig?.repo]);

  async function handleSyncFromSheet(
    scriptUrlOverride?: string,
    options?: { quietIfNeedsScriptUpdate?: boolean; skipConfigSync?: boolean }
  ) {
    const targetUrl = (scriptUrlOverride ?? appsScriptInput ?? loadLabSettings().appsScriptUrl).trim();
    if (!targetUrl) {
      if (!options?.quietIfNeedsScriptUpdate) {
        setStatusMsg({
          type: 'error',
          text: 'Enter and save your Google Apps Script Web App URL in 1. Repo & Sheet Setup first.',
        });
      }
      return;
    }
    setSheetSyncBusy(true);
    try {
      const [rosterResult, syncedSubs, syncedRubric, syncedConfig] = await Promise.all([
        syncRosterFromGoogleSheet(targetUrl),
        syncSubmissionsFromGoogleSheet(targetUrl),
        syncRubricFromGoogleSheet(targetUrl),
        options?.skipConfigSync
          ? Promise.resolve(null)
          : syncPortalConfigFromGoogleSheet(targetUrl),
      ]);
      setSubmissions(syncedSubs);
      if (syncedRubric) {
        setRubricCriteria(syncedRubric);
        setDraftCriteria(syncedRubric.map((c) => ({ ...c })));
      }
      if (syncedConfig && !options?.skipConfigSync) {
        if (syncedConfig.repoUrl && syncedConfig.repoUrl !== DEFAULT_PLACEHOLDER_REPO_URL) {
          setRepoUrlInput(syncedConfig.repoUrl);
          const parsedSynced = parseGitHubRepoUrl(syncedConfig.repoUrl);
          if (parsedSynced) {
            onConnectGitHub({
              owner: parsedSynced.owner,
              repo: parsedSynced.repo,
              token: githubConfig?.token || '',
            });
          }
        }
        setProgramRepos(syncedConfig.programRepos || {});
        setPrefixBranchWithProgram(Boolean(syncedConfig.prefixBranchWithProgram));
        setPortalOpenInput(toDateTimeLocalValue(syncedConfig.portalOpenAt));
        setPortalCloseInput(toDateTimeLocalValue(syncedConfig.portalCloseAt));
      }
      if (rosterResult.synced) {
        setRoster(rosterResult.roster);
        setStatusMsg({
          type: 'success',
          text: `Synced ${rosterResult.count} student(s), ${syncedSubs.length} submission(s)${syncedRubric ? `, ${syncedRubric.length} rubric criteria` : ''}${syncedConfig ? ', and repo settings' : ''} from Google Sheet.`,
        });
      } else if (!options?.quietIfNeedsScriptUpdate || rosterResult.needsScriptUpdate) {
        setStatusMsg({
          type: 'error',
          text: rosterResult.message,
        });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to sync from Google Sheet.',
      });
    } finally {
      setSheetSyncBusy(false);
    }
  }

  function getEffectiveGitHubConfig(): GitHubConfig | null {
    if (githubConfig?.owner && githubConfig?.repo) {
      return githubConfig;
    }
    const parsed = parseGitHubRepoUrl(repoUrlInput || loadLabSettings().repoUrl);
    if (parsed) {
      return { owner: parsed.owner, repo: parsed.repo, token: '' };
    }
    return null;
  }

  async function handleSyncSubmissionsFromSheetOnly() {
    const savedScriptUrl = (appsScriptInput || loadLabSettings().appsScriptUrl).trim();
    if (!savedScriptUrl) {
      setStatusMsg({
        type: 'error',
        text: 'Enter and save your Google Apps Script Web App URL in 1. Repo & Sheet Setup first.',
      });
      return;
    }
    setSubSyncBusy(true);
    setStatusMsg(null);
    try {
      const [rosterRes, syncedSubs, syncedRubric] = await Promise.all([
        syncRosterFromGoogleSheet(savedScriptUrl).catch(() => null),
        syncSubmissionsFromGoogleSheet(savedScriptUrl),
        syncRubricFromGoogleSheet(savedScriptUrl),
      ]);
      if (rosterRes?.synced) {
        setRoster(rosterRes.roster);
      }
      if (syncedRubric) {
        setRubricCriteria(syncedRubric);
        setDraftCriteria(syncedRubric.map((c) => ({ ...c })));
      }
      setSubmissions(syncedSubs);
      setStatusMsg({
        type: 'success',
        text: `Synced ${syncedSubs.length} submission(s)${syncedRubric ? ` & ${syncedRubric.length} rubric criteria` : ''} from Google Sheet (deleted Sheet rows removed).`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to sync submissions from Google Sheet.',
      });
    } finally {
      setSubSyncBusy(false);
    }
  }

  async function handlePullGitHubSubmissions() {
    const effectiveCfg = getEffectiveGitHubConfig();
    if (!effectiveCfg) {
      setStatusMsg({
        type: 'error',
        text: 'Configure or connect a GitHub repository first to pull submissions from branches.',
      });
      return;
    }
    setSubSyncBusy(true);
    setStatusMsg(null);
    try {
      const [branches, prs] = await Promise.all([
        listBranches(effectiveCfg),
        listPullRequests(effectiveCfg),
      ]);
      setGhBranches(branches);
      setGhPrs(prs);
      const ghRes = await syncSubmissionsFromGitHub(
        effectiveCfg,
        roster,
        branches,
        prs
      );
      setSubmissions(ghRes.submissions);
      setStatusMsg({
        type: 'success',
        text: `Pulled ${ghRes.syncedCount} submission(s) from GitHub branches (${ghRes.submissions.length} total).`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to pull student submissions from GitHub.',
      });
    } finally {
      setSubSyncBusy(false);
    }
  }

  async function refreshRepoData() {
    setSubmissions(loadSubmissions());
    const savedScriptUrl = loadLabSettings().appsScriptUrl;
    let latestRoster = roster;
    if (savedScriptUrl) {
      const [rosterRes, syncedSubs, syncedRubric] = await Promise.all([
        syncRosterFromGoogleSheet(savedScriptUrl).catch(() => null),
        syncSubmissionsFromGoogleSheet(savedScriptUrl),
        syncRubricFromGoogleSheet(savedScriptUrl),
      ]);
      if (rosterRes?.synced) {
        latestRoster = rosterRes.roster;
        setRoster(rosterRes.roster);
      }
      if (syncedRubric) {
        setRubricCriteria(syncedRubric);
        setDraftCriteria(syncedRubric.map((c) => ({ ...c })));
      }
      setSubmissions(syncedSubs);
    }

    const effectiveCfg = getEffectiveGitHubConfig();
    if (effectiveCfg) {
      try {
        const [branches, prs] = await Promise.all([
          listBranches(effectiveCfg),
          listPullRequests(effectiveCfg),
        ]);
        setGhBranches(branches);
        setGhPrs(prs);
        if (!savedScriptUrl) {
          const ghRes = await syncSubmissionsFromGitHub(
            effectiveCfg,
            latestRoster,
            branches,
            prs
          );
          setSubmissions(ghRes.submissions);
        }
      } catch (err) {
        if (githubConfig?.token) {
          setStatusMsg({
            type: 'error',
            text: err instanceof Error ? err.message : 'Failed to refresh GitHub repository.',
          });
        }
      }
    }

    if (!githubConfig?.token) {
      let state = loadLocalLabState();
      if (!state.initialized) {
        state = await initializeLocalLabRepo(loadAssignments());
      }
      setLocalState(state);
    }
  }

  useEffect(() => {
    if (!authenticated) return;
    const savedScriptUrl = loadLabSettings().appsScriptUrl.trim();
    if (!savedScriptUrl) return;
    syncPortalConfigFromGoogleSheet(savedScriptUrl)
      .then((cfg) => {
        if (!cfg) return;
        if (cfg.repoUrl && cfg.repoUrl !== DEFAULT_PLACEHOLDER_REPO_URL) {
          setRepoUrlInput(cfg.repoUrl);
          const parsedSynced = parseGitHubRepoUrl(cfg.repoUrl);
          if (parsedSynced) {
            onConnectGitHub({
              owner: parsedSynced.owner,
              repo: parsedSynced.repo,
              token: githubConfig?.token || '',
            });
          }
        }
        setProgramRepos(cfg.programRepos || {});
        setPrefixBranchWithProgram(Boolean(cfg.prefixBranchWithProgram));
        setPortalOpenInput(toDateTimeLocalValue(cfg.portalOpenAt));
        setPortalCloseInput(toDateTimeLocalValue(cfg.portalCloseAt));
        setSebEnabled(Boolean(cfg.sebEnabled));
        setSebWindowMode(cfg.sebWindowMode || 'kiosk');
        setSebQuitHash(cfg.sebQuitPasswordHash || '');
        setSebConfigUrlInput(cfg.sebConfigUrl || '');
        if (cfg.sebPortalUrl) {
          setSebPortalUrlInput(cfg.sebPortalUrl);
        }
      })
      .catch(() => {});
    // Only run once when faculty logs in so manual edits aren't overwritten
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated]);

  useEffect(() => {
    onAuthChange?.(authenticated);
    if (authenticated) {
      refreshRepoData();
    }
  }, [authenticated, githubConfig, onAuthChange]);

  async function handleFacultyLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    const auth = await getFacultyAuth();
    const enteredHash = await sha256Hex(loginPassword);
    if (
      loginUsername.trim().toLowerCase() !== auth.username.toLowerCase() ||
      enteredHash !== auth.passwordHash
    ) {
      setAuthError('Invalid faculty username or password.');
      return;
    }
    setAuthenticated(true);
    setLoginPassword('');
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setDemoOtpNotice('');
    setAuthBusy(true);
    try {
      const auth = await getFacultyAuth();
      if (forgotEmail.trim().toLowerCase() !== auth.officialEmail.toLowerCase()) {
        setAuthError(
          `Official email does not match the registered faculty email (${auth.officialEmail}).`
        );
        return;
      }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      setGeneratedOtp(code);
      const result = await sendFacultyOtp(
        forgotEmail.trim(),
        code,
        loadLabSettings().appsScriptUrl
      );
      setOtpSent(true);
      if (result.sentViaEmail) {
        setAuthSuccess(`OTP sent to ${forgotEmail.trim()}. Enter the OTP and your new password.`);
      } else {
        setAuthSuccess('OTP generated. Configure an Apps Script Web App URL to send real emails.');
        setDemoOtpNotice(`Offline OTP (no Apps Script email relay configured): ${code}`);
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerifyOtpAndReset(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    if (otpInput.trim() !== generatedOtp) {
      setAuthError('Incorrect OTP code.');
      return;
    }
    if (resetNewPass.length < 6) {
      setAuthError('New password must be at least 6 characters.');
      return;
    }
    await updateFacultyPassword(resetNewPass, forgotEmail.trim());
    setOtpSent(false);
    setGeneratedOtp('');
    setDemoOtpNotice('');
    setOtpInput('');
    setResetNewPass('');
    setAuthMode('login');
    setAuthSuccess('Password updated successfully. Sign in with your new password.');
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setChangePassMsg(null);
    const auth = await getFacultyAuth();
    const curHash = await sha256Hex(currentPassInput);
    if (curHash !== auth.passwordHash) {
      setChangePassMsg({ type: 'error', text: 'Current password is incorrect.' });
      return;
    }
    if (newPassInput.length < 6) {
      setChangePassMsg({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    await updateFacultyPassword(newPassInput, facultyEmailInput);
    setCurrentPassInput('');
    setNewPassInput('');
    setChangePassMsg({
      type: 'success',
      text: 'Faculty password & official email updated successfully.',
    });
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const cleanedRepo = repoUrlInput.trim();
    const cleanedScript = ENV_APPS_SCRIPT_URL || appsScriptInput.trim();
    const parsed = parseGitHubRepoUrl(cleanedRepo);
    const normalizedRepo = parsed
      ? `https://github.com/${parsed.owner}/${parsed.repo}`
      : cleanedRepo;

    const openIso = fromDateTimeLocalValue(portalOpenInput);
    const closeIso = fromDateTimeLocalValue(portalCloseInput);
    if (openIso && closeIso && Date.parse(closeIso) <= Date.parse(openIso)) {
      setStatusMsg({
        type: 'error',
        text: 'Portal Closing Date & Time must be later than the Opening Date & Time.',
      });
      return;
    }

    const cleanedProgramRepos: Record<string, string> = {};
    for (const [prog, url] of Object.entries(programRepos)) {
      const pKey = prog.trim();
      const pUrl = url.trim();
      if (!pKey || !pUrl) continue;
      const pParsed = parseGitHubRepoUrl(pUrl);
      cleanedProgramRepos[pKey] = pParsed
        ? `https://github.com/${pParsed.owner}/${pParsed.repo}`
        : pUrl;
    }

    const nextQuitHash = sebQuitPasswordInput.trim()
      ? (await sha256Hex(sebQuitPasswordInput.trim())).toUpperCase()
      : sebQuitHash;
    if (sebQuitPasswordInput.trim()) {
      setSebQuitHash(nextQuitHash);
      setSebQuitPasswordInput('');
    }
    const cleanSebConfigUrl = sebConfigUrlInput.trim();
    const cleanSebPortalUrl = sebPortalUrlInput.trim() || getDefaultStudentPortalUrl();

    const nextSettings = {
      ...loadLabSettings(),
      repoUrl: normalizedRepo,
      appsScriptUrl: cleanedScript,
      programRepos: cleanedProgramRepos,
      prefixBranchWithProgram,
      portalOpenAt: openIso,
      portalCloseAt: closeIso,
      sebEnabled,
      sebWindowMode,
      sebQuitPasswordHash: nextQuitHash,
      sebConfigUrl: cleanSebConfigUrl,
      sebPortalUrl: cleanSebPortalUrl,
    };
    saveLabSettings(nextSettings);
    setRepoUrlInput(normalizedRepo);
    setProgramRepos(cleanedProgramRepos);

    // Re-apply automatic Program + Task branch mapping to roster
    const updatedRoster = roster.map((s) => {
      const task = TASKS_54.find((t) => t.rollNo === s.rollNo || t.filePath === s.filePath);
      const baseBranch = task?.branchName || s.branchName;
      return {
        ...s,
        branchName: resolveStudentBranchName(baseBranch, s.department, nextSettings),
      };
    });
    setRoster(updatedRoster);
    saveStudentRoster(updatedRoster);

    if (
      parsed &&
      (!githubConfig ||
        githubConfig.owner !== parsed.owner ||
        githubConfig.repo !== parsed.repo)
    ) {
      onConnectGitHub({
        owner: parsed.owner,
        repo: parsed.repo,
        token: githubConfig?.token || '',
      });
    }

    if (cleanedScript) {
      await savePortalConfigToSheetAndLocal(
        {
          repoUrl: normalizedRepo,
          programRepos: cleanedProgramRepos,
          prefixBranchWithProgram,
          portalOpenAt: openIso,
          portalCloseAt: closeIso,
          sebEnabled,
          sebWindowMode,
          sebQuitPasswordHash: nextQuitHash,
          sebConfigUrl: cleanSebConfigUrl,
          sebPortalUrl: cleanSebPortalUrl,
        },
        cleanedScript
      );
      await handleSyncFromSheet(cleanedScript, { skipConfigSync: true });
    } else {
      const winSummary = evaluatePortalWindow(nextSettings);
      setStatusMsg({
        type: 'success',
        text: `Saved GitHub Repository Link, Program mappings, Portal Schedule (${winSummary.hasSchedule ? `${winSummary.openLabel} -> ${winSummary.closeLabel}` : 'Always Open'}), and SEB Lockdown (${sebEnabled ? 'Enabled' : 'Disabled'}).`,
      });
    }
  }

  async function handleClearPortalSchedule() {
    setPortalOpenInput('');
    setPortalCloseInput('');
    const cleanedScript = appsScriptInput.trim() || loadLabSettings().appsScriptUrl;
    const res = await savePortalConfigToSheetAndLocal(
      { portalOpenAt: '', portalCloseAt: '' },
      cleanedScript
    );
    setStatusMsg({
      type: 'success',
      text: res.syncedToSheet
        ? 'Cleared student portal open/close schedule (Always Open) and synced to Google Sheet.'
        : 'Cleared student portal open/close schedule (Always Open).',
    });
  }

  function getStudentPortalUrl(): string {
    const base = `${window.location.origin}${window.location.pathname}#/student`;
    const params = new URLSearchParams();
    const parsed = parseGitHubRepoUrl(repoUrlInput);
    if (parsed) {
      params.set('owner', parsed.owner);
      params.set('repo', parsed.repo);
    } else if (repoUrlInput.trim()) {
      params.set('repoUrl', repoUrlInput.trim());
    }
    if (!ENV_APPS_SCRIPT_URL && appsScriptInput.trim()) {
      params.set('sheet', appsScriptInput.trim());
    }
    const cleanPmap: Record<string, string> = {};
    for (const [k, v] of Object.entries(programRepos)) {
      if (k.trim() && v.trim()) cleanPmap[k.trim()] = v.trim();
    }
    if (Object.keys(cleanPmap).length > 0) {
      params.set('pmap', JSON.stringify(cleanPmap));
    }
    if (prefixBranchWithProgram) {
      params.set('pprefix', '1');
    }
    const openIso = fromDateTimeLocalValue(portalOpenInput);
    const closeIso = fromDateTimeLocalValue(portalCloseInput);
    if (openIso) {
      params.set('openAt', openIso);
    }
    if (closeIso) {
      params.set('closeAt', closeIso);
    }
    if (sebEnabled) {
      params.set('seb', '1');
      params.set('sebMode', sebWindowMode);
      if (sebConfigUrlInput.trim()) {
        params.set('sebUrl', sebConfigUrlInput.trim());
      }
    }
    if (JSON.stringify(rubricCriteria) !== JSON.stringify(DEFAULT_RUBRIC_CRITERIA)) {
      params.set('rubric', JSON.stringify(rubricCriteria));
    }
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  }

  async function resolveEffectiveSebQuitHash(): Promise<string> {
    if (sebQuitPasswordInput.trim()) {
      const hashed = (await sha256Hex(sebQuitPasswordInput.trim())).toUpperCase();
      setSebQuitHash(hashed);
      setSebQuitPasswordInput('');
      return hashed;
    }
    return sebQuitHash;
  }

  async function handleDownloadSebFile() {
    const quitHash = await resolveEffectiveSebQuitHash();
    const xml = buildSebConfigPlistXml({
      startURL: sebPortalUrlInput.trim() || getDefaultStudentPortalUrl(),
      windowMode: sebWindowMode,
      quitPasswordHash: quitHash,
    });
    downloadSebConfigFile(xml, 'ca2-exam.seb');
    setStatusMsg({
      type: 'success',
      text: 'Downloaded ca2-exam.seb. Place it in public/ca2-exam.seb of your portal repository for 1-click sebs:// launch, or share it directly with students.',
    });
  }

  async function handlePublishSebToGitHub() {
    if (!githubConfig?.token) {
      setStatusMsg({
        type: 'error',
        text: 'Connect your GitHub PAT first (header button) to commit public/ca2-exam.seb directly to your portal repository.',
      });
      return;
    }
    setSebPublishBusy(true);
    setStatusMsg(null);
    try {
      const quitHash = await resolveEffectiveSebQuitHash();
      const xml = buildSebConfigPlistXml({
        startURL: sebPortalUrlInput.trim() || getDefaultStudentPortalUrl(),
        windowMode: sebWindowMode,
        quitPasswordHash: quitHash,
      });
      const defaultBranch = await ensureRepoInitialized(githubConfig);
      const targetBranch = defaultBranch || 'main';
      await putFileContent(
        githubConfig,
        'public/ca2-exam.seb',
        xml,
        'chore: update Safe Exam Browser ca2-exam.seb lockdown configuration',
        targetBranch
      );
      setStatusMsg({
        type: 'success',
        text: `Published public/ca2-exam.seb to ${githubConfig.owner}/${githubConfig.repo} (${targetBranch}). Once GitHub Pages rebuilds, students can launch SEB in 1 click via sebs://.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to publish ca2-exam.seb to GitHub.',
      });
    } finally {
      setSebPublishBusy(false);
    }
  }

  async function handleInitializeStarterRepo() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const refFiles = await loadAllReferenceFiles();

      if (githubConfig && githubConfig.token) {
        setProgressText('Checking & initializing repository default branch...');
        const defaultBranch = await ensureRepoInitialized(githubConfig, refFiles['README.md']);
        if (defaultBranch !== 'main') {
          setProgressText(`Creating main from ${defaultBranch}...`);
          await createBranchFrom(githubConfig, 'main', defaultBranch);
        }

        setProgressText('Pushing starter files to main...');
        let skippedWorkflow = false;
        for (let i = 0; i < REPO_STARTER_FILES.length; i++) {
          const p = REPO_STARTER_FILES[i];
          if (refFiles[p]) {
            setProgressText(`Committing ${p} (${i + 1}/${REPO_STARTER_FILES.length})...`);
            try {
              await putFileContent(
                githubConfig,
                p,
                refFiles[p],
                `chore: add starter file ${p}`,
                'main'
              );
            } catch (fileErr) {
              if (
                p.startsWith('.github/workflows/') &&
                fileErr instanceof Error &&
                (fileErr.message.toLowerCase().includes('workflow') ||
                  fileErr.message.toLowerCase().includes('personal access token'))
              ) {
                skippedWorkflow = true;
                continue;
              }
              throw fileErr;
            }
          }
        }

        const modBranches: ModuleBranch[] = ['module-login', 'module-doctor', 'module-patient'];
        for (const mb of modBranches) {
          setProgressText(`Creating branch ${mb} from main...`);
          await createBranchFrom(githubConfig, mb, 'main');
        }

        await refreshRepoData();
        setStatusMsg({
          type: 'success',
          text: skippedWorkflow
            ? 'Initialized starter files and 3 module branches (module-login, module-doctor, module-patient) on GitHub. Skipped .github/workflows/ci.yml because your PAT lacks Workflows permission.'
            : 'Initialized starter files and 3 module branches (module-login, module-doctor, module-patient) on GitHub.',
        });
      } else {
        const state = await initializeLocalLabRepo(loadAssignments());
        setLocalState(state);
        setStatusMsg({
          type: 'success',
          text: 'Initialized Local Lab Repository with starter folders, .gitignore, CI workflow, and 3 module branches.',
        });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Initialization failed.',
      });
    } finally {
      setBusy(false);
      setProgressText('');
    }
  }

  async function handlePrecreateMappedBranches() {
    setBusy(true);
    setStatusMsg(null);
    try {
      if (githubConfig && githubConfig.token) {
        setProgressText('Checking repository branches...');
        const defaultBranch = await ensureRepoInitialized(githubConfig);
        if (defaultBranch !== 'main') {
          await createBranchFrom(githubConfig, 'main', defaultBranch);
        }
        const modBranches: ModuleBranch[] = ['module-login', 'module-doctor', 'module-patient'];
        for (const mb of modBranches) {
          await createBranchFrom(githubConfig, mb, 'main');
        }
        const existing = await listBranches(githubConfig);
        const existingNames = new Set(existing.map((b) => b.name));
        for (let i = 0; i < roster.length; i++) {
          const s = roster[i];
          if (!existingNames.has(s.branchName)) {
            setProgressText(`Creating ${s.branchName} (${i + 1}/${roster.length})...`);
            await createBranchFrom(githubConfig, s.branchName, s.moduleBranch);
          }
        }
        await refreshRepoData();
        setStatusMsg({
          type: 'success',
          text: `Created GitHub branches for all ${roster.length} mapped students.`,
        });
      } else {
        const state = loadLocalLabState();
        if (!state.initialized) {
          await initializeLocalLabRepo(loadAssignments());
        }
        const refreshed = loadLocalLabState();
        for (const s of roster) {
          if (!refreshed.branches[s.branchName]) {
            refreshed.branches[s.branchName] = {
              ...(refreshed.branches[s.moduleBranch] || refreshed.branches.main || {}),
            };
            refreshed.branchParents[s.branchName] = s.moduleBranch;
            refreshed.commitsByBranch[s.branchName] = [
              ...(refreshed.commitsByBranch[s.moduleBranch] || []),
            ];
          }
        }
        saveLocalLabState(refreshed);
        setLocalState({ ...refreshed });
        setStatusMsg({
          type: 'success',
          text: `Pre-created branches for all ${roster.length} mapped students in Local Lab mode.`,
        });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create student branches.',
      });
    } finally {
      setBusy(false);
      setProgressText('');
    }
  }

  async function handleDownloadZip(mode: 'starter' | 'solution') {
    setBusy(true);
    try {
      const refFiles = await loadAllReferenceFiles();
      const zip = new JSZip();
      const root = zip.folder('PatientTracker-MCA')!;
      const assignments = loadAssignments();

      if (mode === 'starter') {
        for (const p of REPO_STARTER_FILES) {
          if (refFiles[p]) root.file(p, refFiles[p]);
        }
        root.file('lab-assignments.json', serializeAssignmentsForRepo(assignments));
        for (const a of assignments) {
          if (!REPO_STARTER_FILES.includes(a.filePath)) {
            root.file(a.filePath, a.starterCode);
          }
        }
      } else {
        for (const p of ALL_SOLUTION_FILES) {
          if (refFiles[p]) root.file(p, refFiles[p]);
        }
      }

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        mode === 'starter'
          ? 'PatientTracker-MCA-Starter.zip'
          : 'PatientTracker-MCA-Complete.zip';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    const task = TASKS_54.find((t) => t.rollNo === newStudentRollNo) || TASKS_54[0];
    const cleanEmail = newStudentEmail.trim().toLowerCase();
    const cleanReg = newStudentRegNo.trim().toUpperCase();
    if (!cleanEmail || !cleanReg || !newStudentName.trim()) return;

    const dept = newStudentDept.trim() || 'MCA';
    const isCustom = newExerciseMode === 'custom';
    const customFile = newCustomFilePath.trim() || 'module/custom-page.html';
    const customMod = newCustomModuleBranch.trim() || 'main';
    const rawBranch = isCustom
      ? newCustomBranchName.trim() || `stu-${cleanReg.toLowerCase()}`
      : task.branchName;

    const newRec: StudentRecord = {
      email: cleanEmail,
      regNo: cleanReg,
      name: newStudentName.trim(),
      department: dept,
      rollNo: task.rollNo,
      exerciseTitle: isCustom
        ? newCustomTitle.trim() || customFile
        : `Ex ${task.rollLabel}: ${task.summary}`,
      moduleBranch: isCustom ? customMod : task.moduleBranch,
      branchName: resolveStudentBranchName(rawBranch, dept),
      filePath: isCustom ? customFile : task.filePath,
      customSummary: isCustom ? newCustomSummary.trim() || newCustomTitle.trim() : undefined,
      customJsonStore: isCustom ? newCustomJsonStore.trim() || undefined : undefined,
      customStarterCode: isCustom ? newCustomStarterCode || undefined : undefined,
      fieldSpecs: isCustom
        ? [
            {
              id: `custom_${Date.now()}`,
              sectionTitle: `Form: ${newCustomTitle.trim() || customFile}`,
              screenFiles: customFile,
              jsonStore: newCustomJsonStore.trim() || 'records',
              fields: [
                {
                  fieldLabel: 'Record ID',
                  jsonKeyOrId: 'recordId',
                  htmlElement: '<input readonly>',
                  validationRule: 'Auto-generated ID; read-only.',
                },
              ],
            },
          ]
        : undefined,
    };

    const filtered = roster.filter(
      (s) => s.email.toLowerCase() !== cleanEmail && s.regNo.toUpperCase() !== cleanReg
    );
    const updated = [...filtered, newRec];
    setRoster(updated);
    saveStudentRoster(updated);

    setNewStudentEmail('');
    setNewStudentRegNo('');
    setNewStudentName('');
    setNewStudentRollNo((prev) => (prev < 54 ? prev + 1 : 1));
    setStatusMsg({
      type: 'success',
      text: `Mapped ${newRec.name} (${newRec.regNo}) to ${newRec.filePath} (${newRec.branchName}). Click "Export Exercises to Google Sheet" to sync to students on all PCs.`,
    });
  }

  function handleBulkImportCsv() {
    const lines = bulkCsvText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const imported: StudentRecord[] = [];
    let taskCursor = roster.length;

    for (const line of lines) {
      if (line.toLowerCase().startsWith('email')) continue;
      const parts = line.split(/[,\t]/).map((p) => p.trim());
      if (parts.length < 3) continue;
      const [email, regNo, name, dept, fileOrRoll, customExTitle, customBranch] = parts;
      const numericRoll = Number(fileOrRoll);
      const task =
        (!isNaN(numericRoll) && numericRoll >= 1
          ? TASKS_54.find((t) => t.rollNo === numericRoll)
          : undefined) ||
        TASKS_54[taskCursor % TASKS_54.length];
      taskCursor++;
      const resolvedDept = dept || 'MCA';
      const hasCustomFile = Boolean(fileOrRoll && isNaN(numericRoll));
      const baseBranch = customBranch || task.branchName;
      imported.push({
        email: email.toLowerCase(),
        regNo: regNo.toUpperCase(),
        name,
        department: resolvedDept,
        rollNo: task.rollNo,
        exerciseTitle:
          customExTitle ||
          (hasCustomFile ? fileOrRoll : `Ex ${task.rollLabel}: ${task.summary}`),
        moduleBranch: task.moduleBranch,
        branchName: resolveStudentBranchName(baseBranch, resolvedDept),
        filePath: hasCustomFile ? fileOrRoll : task.filePath,
      });
    }

    if (imported.length === 0) {
      setStatusMsg({
        type: 'error',
        text: 'No valid rows found. Use format: Email, RegNo, Name, Department',
      });
      return;
    }

    const merged = [...roster];
    for (const item of imported) {
      const idx = merged.findIndex(
        (s) => s.regNo.toUpperCase() === item.regNo || s.email.toLowerCase() === item.email
      );
      if (idx >= 0) merged[idx] = item;
      else merged.push(item);
    }
    setRoster(merged);
    saveStudentRoster(merged);
    setBulkCsvText('');
    setShowBulkImport(false);
    setStatusMsg({
      type: 'success',
      text: `Imported and mapped ${imported.length} student(s). Click "Export Exercises to Google Sheet" to store them in your Google Sheet.`,
    });
  }

  function updateStudentMapping(regNo: string, rollNo: number) {
    const task = TASKS_54.find((t) => t.rollNo === rollNo);
    if (!task) return;
    const updated = roster.map((s) =>
      s.regNo === regNo
        ? {
            ...s,
            rollNo: task.rollNo,
            exerciseTitle: `Ex ${task.rollLabel}: ${task.summary}`,
            moduleBranch: task.moduleBranch,
            branchName: resolveStudentBranchName(task.branchName, s.department),
            filePath: task.filePath,
            customSummary: undefined,
            customValidationHint: undefined,
            customJsonStore: undefined,
            customJsonKeys: undefined,
            customStarterCode: undefined,
            fieldSpecs: undefined,
          }
        : s
    );
    setRoster(updated);
    saveStudentRoster(updated);
  }

  function updateStudentDetails(regNo: string, patch: Partial<StudentRecord>) {
    const updated = roster.map((s) =>
      s.regNo.toUpperCase() === regNo.toUpperCase() ? { ...s, ...patch } : s
    );
    setRoster(updated);
    saveStudentRoster(updated);
  }

  function updateStudentFieldSpecs(regNo: string, nextGuides: ExerciseFormGuide[]) {
    updateStudentDetails(regNo, { fieldSpecs: nextGuides });
  }

  function applyFieldSpecsToSameFile(sourceStudent: StudentRecord) {
    const guides =
      sourceStudent.fieldSpecs && sourceStudent.fieldSpecs.length > 0
        ? sourceStudent.fieldSpecs
        : getFormGuidesForRoll(sourceStudent.rollNo);
    const updated = roster.map((s) =>
      s.filePath.trim().toLowerCase() === sourceStudent.filePath.trim().toLowerCase()
        ? {
            ...s,
            fieldSpecs: guides.map((g) => ({
              ...g,
              fields: g.fields.map((f) => ({ ...f })),
            })),
          }
        : s
    );
    setRoster(updated);
    saveStudentRoster(updated);
    setStatusMsg({
      type: 'success',
      text: `Applied Form Elements & Field Specification from ${sourceStudent.regNo} to all students mapped to ${sourceStudent.filePath}.`,
    });
  }

  async function handleExportRosterToSheet(targetRoster?: StudentRecord[]) {
    const activeRoster = (targetRoster || roster).map(normalizeStudentRecord);
    const scriptUrl = (ENV_APPS_SCRIPT_URL || appsScriptInput || loadLabSettings().appsScriptUrl).trim();
    if (!scriptUrl) {
      const msg =
        'Configure your Google Apps Script Web App URL (or VITE_APPS_SCRIPT_URL secret) first to export exercises & field specs to Google Sheets.';
      setStatusMsg({ type: 'error', text: msg });
      setSpecSyncStatus({ type: 'error', text: msg });
      return;
    }
    setRosterExportBusy(true);
    setSpecSyncStatus(null);
    try {
      const res = await exportRosterToGoogleSheet(activeRoster, scriptUrl);
      setRoster(activeRoster);
      if (res.syncedToSheet) {
        const okText = `Synced ${res.count} student(s), mapped exercises, and Form Field Specs to the Google Sheet (students tab).`;
        setStatusMsg({ type: 'success', text: okText });
        setSpecSyncStatus({ type: 'success', text: okText });
      } else {
        const errText =
          res.message ||
          'Unable to export exercises to Google Sheet. Check your Apps Script URL and redeploy the latest code.js.';
        setStatusMsg({ type: 'error', text: errText });
        setSpecSyncStatus({
          type: 'error',
          text: errText,
          needsScriptUpdate: res.reason === 'needs_script_update',
        });
      }
    } finally {
      setRosterExportBusy(false);
    }
  }

  async function handleExportStudentFieldSpecs(
    regNo: string,
    activeGuides: ExerciseFormGuide[]
  ) {
    const updatedRoster = roster.map((s) =>
      s.regNo.toUpperCase() === regNo.toUpperCase()
        ? normalizeStudentRecord({ ...s, fieldSpecs: activeGuides })
        : normalizeStudentRecord(s)
    );
    setRoster(updatedRoster);
    saveStudentRoster(updatedRoster);
    await handleExportRosterToSheet(updatedRoster);
  }

  function removeStudent(regNo: string) {
    const updated = roster.filter((s) => s.regNo !== regNo);
    setRoster(updated);
    saveStudentRoster(updated);
  }

  const selectedSubmission = useMemo(
    () => submissions.find((s) => s.id === selectedSubId) || null,
    [submissions, selectedSubId]
  );

  const pdfSubmission = useMemo(
    () => submissions.find((s) => s.id === pdfSubId) || null,
    [submissions, pdfSubId]
  );

  const activeMaxTotal = useMemo(
    () => getRubricMaxTotal(rubricCriteria),
    [rubricCriteria]
  );

  const currentEvalTotal = useMemo(
    () =>
      rubricCriteria.reduce(
        (sum, c) => sum + Math.max(0, Math.min(c.maxMarks, Number(evalScores[c.id]) || 0)),
        0
      ),
    [rubricCriteria, evalScores]
  );

  function toggleRubricEditor() {
    if (!showRubricEditor) {
      setDraftCriteria(rubricCriteria.map((c) => ({ ...c })));
    }
    setShowRubricEditor((prev) => !prev);
  }

  async function handleSaveRubricEditor(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = draftCriteria
      .map((c, idx) => ({
        id: c.id.trim() || `criterion_${idx + 1}`,
        label: c.label.trim() || `Criterion ${idx + 1}`,
        maxMarks: Math.max(1, Math.round(Number(c.maxMarks) || 1)),
      }))
      .filter((c) => c.label.length > 0);
    if (cleaned.length === 0) {
      setStatusMsg({
        type: 'error',
        text: 'At least one rubric criterion is required.',
      });
      return;
    }
    const sheetUrl = (appsScriptInput || loadLabSettings().appsScriptUrl).trim();
    const res = await saveRubricToSheetAndLocal(cleaned, sheetUrl);
    const saved = loadRubricCriteria();
    setRubricCriteria(saved);
    setDraftCriteria(saved.map((c) => ({ ...c })));
    setEvalScores((prev) => {
      const next: Record<string, number> = {};
      for (const c of saved) {
        next[c.id] = Math.max(0, Math.min(c.maxMarks, Number(prev[c.id]) || 0));
      }
      return next;
    });
    setShowRubricEditor(false);
    setStatusMsg({
      type: 'success',
      text: `Updated evaluation rubric (${saved.length} criteria, total ${getRubricMaxTotal(saved)} marks). ${
        res.syncedToSheet
          ? 'Saved to Google Sheet (rubric tab).'
          : 'Saved locally (attach Apps Script URL to store in Google Sheet).'
      }`,
    });
  }

  function handleResetDefaultRubric() {
    setDraftCriteria(DEFAULT_RUBRIC_CRITERIA.map((c) => ({ ...c })));
  }

  function openEvaluator(sub: SubmissionRecord) {
    setSelectedSubId(sub.id);
    const nextScores: Record<string, number> = {};
    const legacyMap = sub.rubric as unknown as Record<string, number>;
    for (const c of rubricCriteria) {
      const raw = sub.rubricScores?.[c.id] ?? legacyMap?.[c.id] ?? 0;
      nextScores[c.id] = Math.max(0, Math.min(c.maxMarks, Number(raw) || 0));
    }
    setEvalScores(nextScores);
    setEvalStatus(sub.status === 'Needs Revision' ? 'Needs Revision' : 'Evaluated');
    setEvalRemarks(sub.facultyRemarks || '');
  }

  async function handleSaveEvaluation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSubmission) return;

    const cleanScores: Record<string, number> = {};
    let total = 0;
    for (const c of rubricCriteria) {
      const val = Math.max(0, Math.min(c.maxMarks, Number(evalScores[c.id]) || 0));
      cleanScores[c.id] = val;
      total += val;
    }

    const legacyRubric: RubricBreakdown = {
      repoAndGitignore: cleanScores.repoAndGitignore ?? selectedSubmission.rubric.repoAndGitignore ?? 0,
      conventionalCommits:
        cleanScores.conventionalCommits ?? selectedSubmission.rubric.conventionalCommits ?? 0,
      branchingAndConflicts:
        cleanScores.branchingAndConflicts ?? selectedSubmission.rubric.branchingAndConflicts ?? 0,
      prsAndCodeReview:
        cleanScores.prsAndCodeReview ?? selectedSubmission.rubric.prsAndCodeReview ?? 0,
      ciPipeline: cleanScores.ciPipeline ?? selectedSubmission.rubric.ciPipeline ?? 0,
      workingPageAndViva:
        cleanScores.workingPageAndViva ?? selectedSubmission.rubric.workingPageAndViva ?? 0,
    };

    const updatedRecord: SubmissionRecord = {
      ...selectedSubmission,
      rubric: legacyRubric,
      rubricScores: cleanScores,
      rubricCriteriaSnapshot: rubricCriteria.map((c) => ({ ...c })),
      maxMarks: activeMaxTotal,
      totalMarks: total,
      status: evalStatus,
      facultyRemarks: evalRemarks.trim(),
    };

    const nextList = submissions.map((s) =>
      s.id === updatedRecord.id ? updatedRecord : s
    );
    setSubmissions(nextList);
    saveSubmissions(nextList);
    const sheetUrl = (appsScriptInput || loadLabSettings().appsScriptUrl).trim();
    const res = await recordSubmissionToSheetAndLocal(updatedRecord, sheetUrl);
    setSelectedSubId(null);
    setStatusMsg({
      type: 'success',
      text: `Evaluated ${updatedRecord.studentName} (${updatedRecord.regNo}): ${total} / ${activeMaxTotal} (${updatedRecord.status}). ${
        res.syncedToSheet
          ? 'Synced evaluation to Google Sheet.'
          : 'Saved locally (attach Apps Script URL to sync to Google Sheet).'
      }`,
    });
  }

  function exportEvaluationsCsv() {
    const header = [
      'Timestamp',
      'Official Email',
      'Reg No',
      'Student Name',
      'Department',
      'Exercise Title',
      'Branch',
      'File',
      'Status',
      ...rubricCriteria.map(
        (c) => `"${c.label.replace(/"/g, '""')} (${c.maxMarks})"`
      ),
      `Total (${activeMaxTotal})`,
      'Remarks',
    ];
    const rows = submissions.map((s) => {
      const legacyMap = s.rubric as unknown as Record<string, number>;
      return [
        s.timestamp,
        s.officialEmail,
        s.regNo,
        `"${s.studentName.replace(/"/g, '""')}"`,
        s.department,
        `"${s.exerciseTitle.replace(/"/g, '""')}"`,
        s.branchName,
        s.filePath,
        s.status,
        ...rubricCriteria.map(
          (c) => s.rubricScores?.[c.id] ?? legacyMap?.[c.id] ?? 0
        ),
        s.totalMarks,
        `"${(s.facultyRemarks || '').replace(/"/g, '""')}"`,
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'PatientTracker-MCA-Submissions-Grades.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleResolveAndMergeLocalPr(pr: LocalPullRequest) {
    const state = loadLocalLabState();
    const headTree = state.branches[pr.headBranch];
    const baseTree = state.branches[pr.baseBranch];
    if (!headTree || !baseTree) return;

    const baseLines = (baseTree['CONTRIBUTORS.txt'] || '# Patient Tracker Student Contributors').split('\n');
    const headLines = (headTree['CONTRIBUTORS.txt'] || '').split('\n');
    const mergedSet = new Set<string>(baseLines.map((l) => l.trimEnd()));
    for (const hl of headLines) {
      if (hl.trim()) mergedSet.add(hl.trimEnd());
    }

    state.branches[pr.baseBranch] = {
      ...baseTree,
      ...headTree,
      'CONTRIBUTORS.txt': Array.from(mergedSet).join('\n') + '\n',
    };
    const targetPr = state.pullRequests.find((p) => p.number === pr.number);
    if (targetPr) {
      targetPr.status = 'merged';
      targetPr.hasConflict = false;
    }
    saveLocalLabState(state);
    setLocalState({ ...state });
    setStatusMsg({
      type: 'success',
      text: `Merged PR #${pr.number} (${pr.headBranch}) into ${pr.baseBranch}.`,
    });
  }

  async function handleMergeGitHubPr(pr: GitHubPullRequest) {
    if (!githubConfig) return;
    setBusy(true);
    try {
      await mergePullRequest(githubConfig, pr.number, `Merge PR #${pr.number}: ${pr.title}`);
      await refreshRepoData();
      setStatusMsg({
        type: 'success',
        text: `Merged GitHub PR #${pr.number} into ${pr.base.ref}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Merge failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleMergeModulesIntoMain() {
    setBusy(true);
    setStatusMsg(null);
    const modBranches: ModuleBranch[] = ['module-login', 'module-doctor', 'module-patient'];
    try {
      if (githubConfig && githubConfig.token) {
        for (const mb of modBranches) {
          setProgressText(`Opening & merging ${mb} -> main...`);
          const pr = await createPullRequest(
            githubConfig,
            `Integrate ${mb} into main`,
            mb,
            'main',
            `Final faculty integration PR for ${mb}.`
          );
          await mergePullRequest(githubConfig, pr.number, `Integrate ${mb} into main`);
        }
        await refreshRepoData();
        setStatusMsg({
          type: 'success',
          text: 'Merged module-login, module-doctor, and module-patient into main on GitHub.',
        });
      } else {
        const state = loadLocalLabState();
        let mergedMain = { ...(state.branches.main || {}) };
        for (const mb of modBranches) {
          mergedMain = { ...mergedMain, ...(state.branches[mb] || {}) };
        }
        state.branches.main = mergedMain;
        saveLocalLabState(state);
        setLocalState({ ...state });
        setStatusMsg({
          type: 'success',
          text: 'Merged all 3 module branches into main in Local Lab mode.',
        });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Module integration failed.',
      });
    } finally {
      setBusy(false);
      setProgressText('');
    }
  }

  const evalPreviewHtml = useMemo(() => {
    if (!selectedSubmission) return '';
    const folder = selectedSubmission.filePath.split('/')[0];
    const role: 'Admin' | 'Clerk' | 'Doctor' | 'Patient' =
      folder === 'doctor' ? 'Doctor' : folder === 'patient' ? 'Patient' : 'Admin';
    return buildSandboxedPreviewHtml(
      selectedSubmission.filePath,
      selectedSubmission.sourceCode,
      refFilesCache,
      role
    );
  }, [selectedSubmission, refFilesCache]);

  // LOGIN GATE
  if (!authenticated) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-md items-center justify-center px-6 py-10">
        <section className="w-full rounded-xl border border-slate-200 bg-white p-6">
          <h1 className="text-xl font-bold text-slate-900">
            {authMode === 'login' ? 'Faculty Console Login' : 'Reset Faculty Password'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {authMode === 'login'
              ? 'Sign in with your faculty credentials (default: faculty / Admin@123).'
              : 'Verify your Official Email with a one-time code to set a new password.'}
          </p>

          {authError && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {authSuccess && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authSuccess}</span>
            </div>
          )}

          {demoOtpNotice && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 font-mono text-xs text-amber-900">
              {demoOtpNotice}
            </div>
          )}

          {authMode === 'login' ? (
            <form onSubmit={handleFacultyLogin} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="facUser">
                  Username
                </label>
                <input
                  id="facUser"
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="facPass">
                  Password
                </label>
                <input
                  id="facPass"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Sign In to Faculty Console
              </button>

              <div className="text-right">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('forgot');
                    setAuthError('');
                    setAuthSuccess('');
                    setOtpSent(false);
                  }}
                  className="text-xs font-semibold text-teal-800 hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
            </form>
          ) : !otpSent ? (
            <form onSubmit={handleSendOtp} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="forgotEmail">
                  Official Faculty Email
                </label>
                <input
                  id="forgotEmail"
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {authBusy ? 'Sending OTP...' : 'Send OTP to Official Email'}
              </button>

              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className="w-full text-center text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Back to Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtpAndReset} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="otpCode">
                  6-Digit OTP Code
                </label>
                <input
                  id="otpCode"
                  type="text"
                  required
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="Enter OTP"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="resetNewPass">
                  New Password
                </label>
                <input
                  id="resetNewPass"
                  type="password"
                  required
                  value={resetNewPass}
                  onChange={(e) => setResetNewPass(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Verify OTP &amp; Save Password
              </button>
            </form>
          )}
        </section>
      </div>
    );
  }

  const branchCount = githubConfig?.token
    ? ghBranches.length
    : Object.keys(localState.branches).length;
  const prCount = githubConfig?.token ? ghPrs.length : localState.pullRequests.length;
  const evaluatedCount = submissions.filter((s) => s.status === 'Evaluated').length;

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-7">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Faculty Lab Console
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure the GitHub repository, map students to exercises and branches, evaluate submissions on the {activeMaxTotal}-mark rubric, and merge module PRs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Manual (PDF)
          </button>
          <button
            type="button"
            onClick={() => {
              setChangePassOpen((v) => !v);
              setChangePassMsg(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Change Password
          </button>
          <button
            type="button"
            onClick={onOpenGitHubModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <FolderGit2 className="h-3.5 w-3.5" />
            {githubConfig ? `${githubConfig.owner}/${githubConfig.repo}` : 'Connect GitHub Repo'}
          </button>
          <button
            type="button"
            onClick={() => setAuthenticated(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Change Password Inline Drawer */}
      {changePassOpen && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Update Faculty Password &amp; Official Email
            </h2>
            <button
              type="button"
              onClick={() => setChangePassOpen(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          {changePassMsg && (
            <div
              className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                changePassMsg.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {changePassMsg.text}
            </div>
          )}
          <form onSubmit={handleChangePassword} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="password"
              required
              value={currentPassInput}
              onChange={(e) => setCurrentPassInput(e.target.value)}
              placeholder="Current password"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="password"
              required
              value={newPassInput}
              onChange={(e) => setNewPassInput(e.target.value)}
              placeholder="New password (min 6 chars)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              value={facultyEmailInput}
              onChange={(e) => setFacultyEmailInput(e.target.value)}
              placeholder="Official email for OTP"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Save Credentials
            </button>
          </form>
        </section>
      )}

      {/* Summary Strip */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Mapped Students</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {roster.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Active Branches</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {branchCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Student Submissions</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {submissions.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Evaluated (PDF Ready)</div>
          <div className="mt-1 font-mono text-2xl font-bold text-teal-700 tabular-nums">
            {evaluatedCount}
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`mb-5 flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-xs font-medium ${
            statusMsg.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-xs underline opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Faculty Section Tabs */}
      <div className="mb-5 flex w-fit flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setActiveTab('setup')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            activeTab === 'setup'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          1. Repo &amp; Sheet Setup
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('students')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            activeTab === 'students'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          2. Students &amp; Exercise Mapping ({roster.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('submissions')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            activeTab === 'submissions'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          3. Submissions &amp; Rubric ({submissions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('prs')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            activeTab === 'prs'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          4. PRs &amp; Module Merges ({prCount})
        </button>
      </div>

      {/* TAB 1: REPO & SHEET SETUP */}
      {activeTab === 'setup' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">
              Repository Link &amp; Google Sheet Relay
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Share your repository link with students so they can clone it directly from <span className="font-mono">#/student</span>. Optionally attach a Google Apps Script Web App URL to sync <span className="font-mono">students</span>, <span className="font-mono">submission</span>, <span className="font-mono">rubric</span>, and Password Reset OTP emails.
            </p>

            <form onSubmit={handleSaveSettings} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="labRepoUrl">
                  GitHub Repository Link
                </label>
                <input
                  id="labRepoUrl"
                  type="text"
                  required
                  value={repoUrlInput}
                  onChange={(e) => setRepoUrlInput(e.target.value)}
                  placeholder="https://github.com/faculty/PatientTracker-MCA"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Saved to your Google Sheet (<span className="font-mono">portal_settings</span>) so students on any lab computer automatically receive this link in Read-Only mode.
                </p>
              </div>

              {!ENV_APPS_SCRIPT_URL && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="appsScriptUrl">
                    Google Apps Script Web App URL (Optional)
                  </label>
                  <input
                    id="appsScriptUrl"
                    type="url"
                    value={appsScriptInput}
                    onChange={(e) => setAppsScriptInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    For cross-computer lab access without browser cache or URL parameters, store this /exec URL as GitHub Actions secret VITE_APPS_SCRIPT_URL (Repo Settings → Secrets and variables → Actions). Once set, this field is automatically hidden.
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Program-Based Repo &amp; Branch Mapping
                  </span>
                </div>
                <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefixBranchWithProgram}
                    onChange={(e) => setPrefixBranchWithProgram(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Prefix student branch with Program slug (e.g.,{' '}
                    <span className="font-mono text-teal-800">mca-general/stu-02-login-auth</span>) so cohorts in different programs never collide in a shared repo.
                  </span>
                </label>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-600">
                    Optional Program → GitHub Repo Overrides (falls back to default repo above):
                  </div>
                  {Array.from(
                    new Set([
                      ...roster.map((s) => s.department).filter(Boolean),
                      ...Object.keys(programRepos),
                    ])
                  ).map((prog) => (
                    <div key={prog} className="grid grid-cols-1 gap-1.5 sm:grid-cols-12 items-center">
                      <span className="sm:col-span-5 truncate rounded bg-white border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700">
                        {prog}
                      </span>
                      <input
                        type="text"
                        value={programRepos[prog] || ''}
                        onChange={(e) =>
                          setProgramRepos((prev) => ({ ...prev, [prog]: e.target.value }))
                        }
                        placeholder="Default repo (or paste custom GitHub URL)"
                        className="sm:col-span-7 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px]"
                      />
                    </div>
                  ))}
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12 items-center pt-1">
                    <input
                      type="text"
                      value={newProgName}
                      onChange={(e) => setNewProgName(e.target.value)}
                      placeholder="Add Program (e.g., MCA - Big Data)"
                      className="sm:col-span-5 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px]"
                    />
                    <input
                      type="text"
                      value={newProgRepo}
                      onChange={(e) => setNewProgRepo(e.target.value)}
                      placeholder="https://github.com/owner/repo"
                      className="sm:col-span-5 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newProgName.trim() || !newProgRepo.trim()) return;
                        setProgramRepos((prev) => ({
                          ...prev,
                          [newProgName.trim()]: newProgRepo.trim(),
                        }));
                        setNewProgName('');
                        setNewProgRepo('');
                      }}
                      className="sm:col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              {(() => {
                const draftWindow = evaluatePortalWindow({
                  portalOpenAt: fromDateTimeLocalValue(portalOpenInput),
                  portalCloseAt: fromDateTimeLocalValue(portalCloseInput),
                });
                return (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <Calendar className="h-3.5 w-3.5 text-teal-700" />
                        Student Portal Opening &amp; Closing Schedule
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            !draftWindow.hasSchedule
                              ? 'bg-slate-200 text-slate-700'
                              : draftWindow.state === 'open'
                                ? 'bg-emerald-100 text-emerald-800'
                                : draftWindow.state === 'before_open'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-700'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {!draftWindow.hasSchedule
                            ? 'Always Open'
                            : draftWindow.state === 'open'
                              ? 'Currently Open'
                              : draftWindow.state === 'before_open'
                                ? 'Scheduled'
                                : 'Closed'}
                        </span>
                        {(portalOpenInput || portalCloseInput) && (
                          <button
                            type="button"
                            onClick={handleClearPortalSchedule}
                            className="text-[11px] font-semibold text-slate-600 underline hover:text-slate-900"
                          >
                            Clear (Always Open)
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label
                          className="mb-1 block text-[11px] font-semibold text-slate-700"
                          htmlFor="portalOpenAt"
                        >
                          Opening Date &amp; Time
                        </label>
                        <input
                          id="portalOpenAt"
                          type="datetime-local"
                          value={portalOpenInput}
                          onChange={(e) => setPortalOpenInput(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          className="mb-1 block text-[11px] font-semibold text-slate-700"
                          htmlFor="portalCloseAt"
                        >
                          Closing Date &amp; Time
                        </label>
                        <input
                          id="portalCloseAt"
                          type="datetime-local"
                          value={portalCloseInput}
                          onChange={(e) => setPortalCloseInput(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-600">
                      Students can edit code, push to GitHub/PR, and save submissions to the Google Sheet only within this timeframe. Saved to your Google Sheet (<span className="font-mono">portal_settings</span>) and embedded in the Student Portal URL when you click <strong>Save Lab Settings</strong>.
                    </p>
                  </div>
                );
              })()}

              {/* Safe Exam Browser (SEB) Full-Screen Lockdown */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                    Safe Exam Browser (SEB) Full-Screen Lockdown
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      sebEnabled
                        ? 'bg-teal-100 text-teal-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {sebEnabled ? 'SEB Required' : 'Standard Browser'}
                  </span>
                </div>

                <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sebEnabled}
                    onChange={(e) => setSebEnabled(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Require Safe Exam Browser on Student Portal (<span className="font-mono">#/student</span>):</strong>{' '}
                    When students open the GitHub link in a normal browser, block login/coding and prompt them to launch or download the <span className="font-mono">.seb</span> exam config in full-screen lockdown mode with external clipboard disabled.
                  </span>
                </label>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      className="mb-1 block text-[11px] font-semibold text-slate-700"
                      htmlFor="sebWindowMode"
                    >
                      SEB Window &amp; Clipboard Mode
                    </label>
                    <select
                      id="sebWindowMode"
                      value={sebWindowMode}
                      onChange={(e) => setSebWindowMode(e.target.value as SebWindowMode)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    >
                      <option value="kiosk">
                        Full-Screen Kiosk (New Desktop — blocks Alt+Tab &amp; Copy/Paste)
                      </option>
                      <option value="fullscreen">
                        Full-Screen Browser Window (100% Fullscreen + Private Clipboard)
                      </option>
                    </select>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        className="block text-[11px] font-semibold text-slate-700"
                        htmlFor="sebQuitPwd"
                      >
                        SEB Exit / Quit Password (Optional)
                      </label>
                      {sebQuitHash && (
                        <button
                          type="button"
                          onClick={() => setSebQuitHash('')}
                          className="text-[10px] font-semibold text-red-700 underline"
                        >
                          Clear Saved Password
                        </button>
                      )}
                    </div>
                    <input
                      id="sebQuitPwd"
                      type="password"
                      value={sebQuitPasswordInput}
                      onChange={(e) => setSebQuitPasswordInput(e.target.value)}
                      placeholder={
                        sebQuitHash
                          ? 'Password active (SHA-256 saved) — enter new to replace'
                          : 'Set password required to exit SEB...'
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      className="mb-1 block text-[11px] font-semibold text-slate-700"
                      htmlFor="sebPortalStartUrl"
                    >
                      Exam Start URL (<span className="font-mono">startURL</span> inside .seb)
                    </label>
                    <input
                      id="sebPortalStartUrl"
                      type="url"
                      value={sebPortalUrlInput}
                      onChange={(e) => setSebPortalUrlInput(e.target.value)}
                      placeholder={getDefaultStudentPortalUrl()}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-[11px] font-semibold text-slate-700"
                      htmlFor="sebHostedConfigUrl"
                    >
                      Hosted <span className="font-mono">.seb</span> Config URL (Optional for 1-click launch)
                    </label>
                    <input
                      id="sebHostedConfigUrl"
                      type="text"
                      value={sebConfigUrlInput}
                      onChange={(e) => setSebConfigUrlInput(e.target.value)}
                      placeholder={getDefaultHostedSebUrl()}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleDownloadSebFile}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download ca2-exam.seb
                  </button>
                  {githubConfig?.token && (
                    <button
                      type="button"
                      disabled={sebPublishBusy}
                      onClick={handlePublishSebToGitHub}
                      className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                    >
                      <FolderGit2 className="h-3.5 w-3.5" />
                      {sebPublishBusy ? 'Publishing...' : 'Publish public/ca2-exam.seb to Repo'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const deep = buildSebDeepLink(getDefaultHostedSebUrl(sebConfigUrlInput));
                      navigator.clipboard?.writeText(deep);
                      setCopiedSebLink(true);
                      setTimeout(() => setCopiedSebLink(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedSebLink ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedSebLink ? 'Copied sebs:// Link' : 'Copy sebs:// Launch Link'}
                  </button>
                </div>

                <p className="text-[11px] text-slate-500">
                  Tip: Publish or commit <span className="font-mono">ca2-exam.seb</span> into <span className="font-mono">public/</span> of your Portal GitHub Pages repo so clicking <strong>Open in Safe Exam Browser</strong> launches SEB in 1 click. Even without hosting, students can click <strong>Download Exam Config (.seb)</strong> on the lock screen and double-click it. Click <strong>Save Lab Settings</strong> below to enforce SEB across all lab PCs via Google Sheet.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={sheetSyncBusy}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {sheetSyncBusy ? 'Saving & Syncing Sheet...' : 'Save Lab Settings'}
                </button>
                {appsScriptInput.trim() && (
                  <button
                    type="button"
                    disabled={sheetSyncBusy}
                    onClick={() => handleSyncFromSheet(appsScriptInput)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {sheetSyncBusy ? 'Syncing...' : 'Sync Students from Sheet'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(getStudentPortalUrl());
                    setCopiedPortal(true);
                    setTimeout(() => setCopiedPortal(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {copiedPortal ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPortal ? 'Copied Student Link' : 'Copy Student Portal URL'}
                </button>
              </div>
            </form>

            <details className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-slate-800">
                Google Sheet Apps Script Code (<span className="font-mono">code.js</span> — students + submission + rubric + portal_settings + OTP)
              </summary>
              <div className="mt-2 space-y-2">
                <p className="text-slate-600">
                  Create a Google Sheet with <span className="font-mono font-semibold">students</span> (Email, RegNo, Name, Department, RollNo). Both <span className="font-mono font-semibold">submission</span> and <span className="font-mono font-semibold">rubric</span> tabs are auto-created and synced on save. Paste this <span className="font-mono">code.js</span> into Extensions → Apps Script and deploy as Web App (Anyone with the link). Re-deploy a <strong>New version</strong> after updating this script.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([APPS_SCRIPT_TEMPLATE], {
                        type: 'text/javascript;charset=utf-8;',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'code.js';
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" />
                    Download code.js
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(APPS_SCRIPT_TEMPLATE);
                      setCopiedScript(true);
                      setTimeout(() => setCopiedScript(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedScript ? 'Copied code.js' : 'Copy code.js'}
                  </button>
                </div>
                <pre className="max-h-64 overflow-auto rounded bg-slate-950 p-3 font-mono text-[10px] leading-relaxed text-slate-200">
                  <code>{APPS_SCRIPT_TEMPLATE}</code>
                </pre>
              </div>
            </details>
          </section>

          <section className="space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-slate-900">
                Initialize Starter Repository &amp; Branches
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Creates starter folders (<span className="font-mono">login/</span>, <span className="font-mono">doctor/</span>, <span className="font-mono">patient/</span>, <span className="font-mono">shared/storage.js</span>), <span className="font-mono">.gitignore</span>, <span className="font-mono">CONTRIBUTORS.txt</span>, CI workflow, and the 3 module branches (<span className="font-mono">module-login</span>, <span className="font-mono">module-doctor</span>, <span className="font-mono">module-patient</span>).
              </p>

              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                {githubConfig?.token ? (
                  <span>
                    Target: <strong className="font-mono text-teal-800">{githubConfig.owner}/{githubConfig.repo}</strong> (PAT connected — writes directly to GitHub)
                  </span>
                ) : githubConfig?.owner ? (
                  <span>
                    GitHub repo <strong className="font-mono">{githubConfig.owner}/{githubConfig.repo}</strong> is linked without a PAT. Click <strong>{githubConfig.owner}/{githubConfig.repo}</strong> above to add your Faculty PAT for GitHub pushes, or initialize Local Sandbox below.
                  </span>
                ) : (
                  <span>Running in Local Lab Sandbox mode. Connect GitHub in the header to push directly to GitHub.</span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleInitializeStarterRepo}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" />
                  {busy && progressText ? progressText : 'Initialize Starter Repo & 3 Branches'}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePrecreateMappedBranches}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Create Mapped Student Branches ({roster.length})
                </button>
              </div>

              {!githubConfig?.token && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={async () => {
                      resetLocalLabRepo();
                      const fresh = await initializeLocalLabRepo(loadAssignments());
                      setLocalState(fresh);
                      setStatusMsg({ type: 'success', text: 'Local Lab Sandbox reset to starter state.' });
                    }}
                    className="text-xs font-semibold text-slate-500 underline hover:text-slate-900"
                  >
                    Reset Local Lab Sandbox
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-slate-900">Export Repository ZIP</h2>
              <p className="mt-1 text-xs text-slate-600">
                Download the standalone HTML5, CSS3 &amp; JavaScript files to push manually or distribute offline.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDownloadZip('starter')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Starter Repo (.zip)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDownloadZip('solution')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Complete 54-File App (.zip)
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: STUDENTS & EXERCISE MAPPING */}
      {activeTab === 'students' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Add Student &amp; Map Exercise / Branch / Custom Project
                </h2>
                <p className="text-[11px] text-slate-500">
                  Map students to preset PatientTracker tasks or define custom exercises &amp; Form Field Specs for any project, then export/sync with Google Sheets.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={rosterExportBusy}
                  onClick={() => handleExportRosterToSheet()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {rosterExportBusy ? 'Exporting to Sheet...' : 'Export Exercises to Google Sheet'}
                </button>
                <button
                  type="button"
                  disabled={sheetSyncBusy}
                  onClick={() => handleSyncFromSheet()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {sheetSyncBusy ? 'Syncing Sheet...' : 'Sync from Google Sheet'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkImport((v) => !v)}
                  className="text-xs font-semibold text-teal-800 underline"
                >
                  {showBulkImport ? 'Hide Bulk CSV Import' : 'Bulk Paste CSV'}
                </button>
              </div>
            </div>

            {showBulkImport && (
              <div className="mb-4 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] text-slate-600">
                  Columns: <span className="font-mono">Email, RegNo, Name, Department</span> (optionally add <span className="font-mono">, FilePathOrRollNo, ExerciseTitle, BranchName</span> for custom projects).
                </p>
                <textarea
                  rows={4}
                  value={bulkCsvText}
                  onChange={(e) => setBulkCsvText(e.target.value)}
                  placeholder={'26SP216XXXX@student.hindustanuiv.ac.in, 26SP216XXXX, Ananya Sharma, MCA\n26SP217XXXX@student.hindustanuiv.ac.in, 26SP217XXXX, Karthik Verma, MCA, library/add-book.html, Add Book Form, stu-01-add-book'}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleBulkImportCsv}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Import &amp; Auto-Map Exercises
                </button>
              </div>
            )}

            <div className="mb-3 flex w-fit items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setNewExerciseMode('preset')}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold ${
                  newExerciseMode === 'preset'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Preset Exercise (01–54)
              </button>
              <button
                type="button"
                onClick={() => setNewExerciseMode('custom')}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold ${
                  newExerciseMode === 'custom'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Custom Project Exercise
              </button>
            </div>

            <form onSubmit={handleAddStudent} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <input
                  type="email"
                  required
                  value={newStudentEmail}
                  onChange={(e) => setNewStudentEmail(e.target.value)}
                  placeholder="Official Email (e.g., 26SP2160001@student.hindustanuniv.ac.in)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-3"
                />
                <input
                  type="text"
                  required
                  value={newStudentRegNo}
                  onChange={(e) => setNewStudentRegNo(e.target.value)}
                  placeholder="Reg No (e.g., 26SP2160001)"
                  className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase sm:col-span-2"
                />
                <input
                  type="text"
                  required
                  value={newStudentName}
                  onChange={(e) => setNewStudentName(e.target.value)}
                  placeholder="Student Name"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-2"
                />
                <input
                  type="text"
                  value={newStudentDept}
                  onChange={(e) => setNewStudentDept(e.target.value)}
                  placeholder="Dept (MCA)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-1"
                />
                {newExerciseMode === 'preset' ? (
                  <select
                    value={newStudentRollNo}
                    onChange={(e) => setNewStudentRollNo(Number(e.target.value))}
                    aria-label="Map exercise"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs sm:col-span-3"
                  >
                    {TASKS_54.map((t) => (
                      <option key={t.rollNo} value={t.rollNo}>
                        Ex {t.rollLabel}: {t.filePath} ({t.moduleBranch})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={newCustomTitle}
                    onChange={(e) => setNewCustomTitle(e.target.value)}
                    placeholder="Custom Exercise Title"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-3"
                  />
                )}
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 sm:col-span-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              {newExerciseMode === 'custom' && (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12">
                  <input
                    type="text"
                    required
                    value={newCustomFilePath}
                    onChange={(e) => setNewCustomFilePath(e.target.value)}
                    placeholder="File Path (e.g., login/add-patient.html or library/issue.html)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-4"
                  />
                  <input
                    type="text"
                    value={newCustomModuleBranch}
                    onChange={(e) => setNewCustomModuleBranch(e.target.value)}
                    placeholder="Target Module/PR Branch (e.g., module-login)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-3"
                  />
                  <input
                    type="text"
                    value={newCustomBranchName}
                    onChange={(e) => setNewCustomBranchName(e.target.value)}
                    placeholder="Assigned Branch (e.g., stu-01-issue-book)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-3"
                  />
                  <input
                    type="text"
                    value={newCustomJsonStore}
                    onChange={(e) => setNewCustomJsonStore(e.target.value)}
                    placeholder="JSON Store (e.g., books)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={newCustomSummary}
                    onChange={(e) => setNewCustomSummary(e.target.value)}
                    placeholder="Exercise Instructions / Summary shown to student"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-6"
                  />
                  <textarea
                    rows={2}
                    value={newCustomStarterCode}
                    onChange={(e) => setNewCustomStarterCode(e.target.value)}
                    placeholder="Optional Custom Starter HTML/CSS/JS Code..."
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-[11px] sm:col-span-6"
                  />
                </div>
              )}
            </form>
          </section>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-4 py-3">Reg No</th>
                  <th className="px-4 py-3">Student &amp; Official Email</th>
                  <th className="px-4 py-3">Dept</th>
                  <th className="px-4 py-3">Mapped Exercise &amp; File</th>
                  <th className="px-4 py-3">Assigned Branch</th>
                  <th className="px-4 py-3 text-right">Field Spec &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roster.map((s) => {
                  const isFieldsOpen = expandedFieldsRegNo === s.regNo;
                  const isEditOpen = editingExerciseRegNo === s.regNo;
                  const matchedTask =
                    !s.customSummary && !s.customStarterCode
                      ? TASKS_54.find((t) => t.rollNo === s.rollNo && t.filePath === s.filePath) ||
                        TASKS_54.find((t) => t.filePath === s.filePath)
                      : undefined;
                  return (
                    <React.Fragment key={s.regNo}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900">{s.regNo}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{s.name}</div>
                          <div className="text-slate-500">{s.email}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{s.department}</td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <select
                              value={matchedTask ? matchedTask.rollNo : 'custom'}
                              onChange={(e) => {
                                if (e.target.value === 'custom') {
                                  setEditingExerciseRegNo(s.regNo);
                                } else {
                                  updateStudentMapping(s.regNo, Number(e.target.value));
                                }
                              }}
                              aria-label={`Mapped exercise for ${s.name}`}
                              className="max-w-xs rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {!matchedTask && (
                                <option value="custom">
                                  Custom: {s.filePath} — {s.exerciseTitle}
                                </option>
                              )}
                              {TASKS_54.map((t) => (
                                <option key={t.rollNo} value={t.rollNo}>
                                  Ex {t.rollLabel}: {t.filePath} — {t.summary}
                                </option>
                              ))}
                            </select>
                            <div className="font-mono text-[10px] text-slate-500">
                              {s.filePath} → {s.moduleBranch}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-teal-800">{s.branchName}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingExerciseRegNo((prev) => (prev === s.regNo ? null : s.regNo))
                              }
                              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                                isEditOpen
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSpecSyncStatus(null);
                                setExpandedFieldsRegNo((prev) => (prev === s.regNo ? null : s.regNo));
                              }}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                                isFieldsOpen
                                  ? 'border-teal-700 bg-teal-700 text-white'
                                  : 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100'
                              }`}
                            >
                              <TableProperties className="h-3 w-3" />
                              Fields
                            </button>
                            <button
                              type="button"
                              onClick={() => removeStudent(s.regNo)}
                              aria-label={`Remove ${s.name}`}
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isEditOpen && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={6} className="px-4 py-4">
                            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs font-bold text-slate-900">
                                  Edit Student &amp; Custom Exercise Details ({s.regNo})
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={rosterExportBusy}
                                    onClick={() => handleExportRosterToSheet()}
                                    className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                                  >
                                    <FileSpreadsheet className="h-3 w-3" />
                                    {rosterExportBusy ? 'Syncing...' : 'Sync Changes to Sheet'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingExerciseRegNo(null)}
                                    className="text-[11px] font-semibold text-slate-600 underline"
                                  >
                                    Done
                                  </button>
                                </div>
                              </div>
                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                                <div className="sm:col-span-4">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Student Name
                                  </label>
                                  <input
                                    type="text"
                                    value={s.name}
                                    onChange={(e) => updateStudentDetails(s.regNo, { name: e.target.value })}
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-5">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Official Email
                                  </label>
                                  <input
                                    type="email"
                                    value={s.email}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, { email: e.target.value.toLowerCase() })
                                    }
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Department / Program
                                  </label>
                                  <input
                                    type="text"
                                    value={s.department}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, {
                                        department: e.target.value,
                                        branchName: resolveStudentBranchName(s.branchName, e.target.value),
                                      })
                                    }
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-4">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Exercise Title
                                  </label>
                                  <input
                                    type="text"
                                    value={s.exerciseTitle}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, { exerciseTitle: e.target.value })
                                    }
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    File Path
                                  </label>
                                  <input
                                    type="text"
                                    value={s.filePath}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, { filePath: e.target.value })
                                    }
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    PR Base Branch
                                  </label>
                                  <input
                                    type="text"
                                    value={s.moduleBranch}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, { moduleBranch: e.target.value })
                                    }
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Assigned Branch
                                  </label>
                                  <input
                                    type="text"
                                    value={s.branchName}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, { branchName: e.target.value })
                                    }
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-6">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Instructions / Summary (optional override)
                                  </label>
                                  <input
                                    type="text"
                                    value={s.customSummary || ''}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, { customSummary: e.target.value })
                                    }
                                    placeholder="Shown above the student code editor"
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-6">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Validation Hint &amp; JSON Store (optional override)
                                  </label>
                                  <div className="flex gap-2">
                                    <input
                                      type="text"
                                      value={s.customJsonStore || ''}
                                      onChange={(e) =>
                                        updateStudentDetails(s.regNo, { customJsonStore: e.target.value })
                                      }
                                      placeholder="Store (e.g., patients)"
                                      className="w-36 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={s.customValidationHint || ''}
                                      onChange={(e) =>
                                        updateStudentDetails(s.regNo, {
                                          customValidationHint: e.target.value,
                                        })
                                      }
                                      placeholder="Validation rule summary"
                                      className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                </div>
                                <div className="sm:col-span-12">
                                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                    Custom Starter Code (optional — overrides default starter template for this student)
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={s.customStarterCode || ''}
                                    onChange={(e) =>
                                      updateStudentDetails(s.regNo, {
                                        customStarterCode: e.target.value,
                                      })
                                    }
                                    placeholder="Leave blank to use repository/preset starter file..."
                                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-[11px]"
                                  />
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                      {isFieldsOpen && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={6} className="px-4 py-4 space-y-3">
                            <FormFieldGuidePanel
                              rollNo={matchedTask ? matchedTask.rollNo : s.rollNo}
                              filePath={s.filePath}
                              exerciseSummary={s.exerciseTitle}
                              exerciseTitle={`${s.name} (${s.regNo}) · ${s.filePath}`}
                              customGuides={s.fieldSpecs}
                              editable
                              onChangeGuides={(next) => {
                                setSpecSyncStatus(null);
                                updateStudentFieldSpecs(s.regNo, next);
                              }}
                              onExportToSheet={(guides) =>
                                handleExportStudentFieldSpecs(s.regNo, guides)
                              }
                              exportBusy={rosterExportBusy}
                              syncStatus={specSyncStatus}
                              onOpenScriptSetup={() => setActiveTab('setup')}
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
                              <span className="text-[11px] text-slate-500">
                                Edits sync to students on any PC once exported to Google Sheets.
                              </span>
                              <button
                                type="button"
                                onClick={() => applyFieldSpecsToSameFile(s)}
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                Copy Field Spec to All Students on {s.filePath}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SUBMISSIONS & RUBRIC EVALUATION */}
      {activeTab === 'submissions' && pdfSubmission && (
        <SubmissionPdfReport
          submission={pdfSubmission}
          repoFiles={refFilesCache}
          onClose={() => setPdfSubId(null)}
        />
      )}

      {activeTab === 'submissions' && !pdfSubmission && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              Inspect student source code and live rendered output, score the {activeMaxTotal}-mark practical rubric, and mark as <strong className="text-slate-900">Evaluated</strong> so students can generate their PDF record.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleRubricEditor}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                  showRubricEditor
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Edit Rubric &amp; Marks ({activeMaxTotal})
              </button>
              {(appsScriptInput || loadLabSettings().appsScriptUrl).trim() && (
                <button
                  type="button"
                  disabled={subSyncBusy}
                  onClick={handleSyncSubmissionsFromSheetOnly}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${subSyncBusy ? 'animate-spin' : ''}`} />
                  {subSyncBusy ? 'Syncing Sheet...' : 'Sync from Sheet'}
                </button>
              )}
              <button
                type="button"
                disabled={subSyncBusy}
                onClick={handlePullGitHubSubmissions}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <GitBranch className="h-3.5 w-3.5" />
                {subSyncBusy ? 'Pulling GitHub...' : 'Pull from GitHub'}
              </button>
              <button
                type="button"
                onClick={exportEvaluationsCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export Gradebook (.csv)
              </button>
            </div>
          </div>

          {showRubricEditor && (
            <form
              onSubmit={handleSaveRubricEditor}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Edit Evaluation Rubric &amp; Max Marks
                  </h2>
                  <p className="text-xs text-slate-600">
                    Customize assessment criteria and marks for evaluations, CSV gradebook exports, and student PDF Lab Records.
                  </p>
                </div>
                <span className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1 font-mono text-xs font-bold text-teal-900">
                  Total Max Marks: {getRubricMaxTotal(draftCriteria)}
                </span>
              </div>

              <div className="space-y-2.5">
                {draftCriteria.map((criterion, index) => (
                  <div
                    key={criterion.id}
                    className="grid grid-cols-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-9">
                      <label
                        className="mb-1 block text-[11px] font-semibold text-slate-600"
                        htmlFor={`draft_label_${criterion.id}`}
                      >
                        Criterion {index + 1} Title
                      </label>
                      <input
                        id={`draft_label_${criterion.id}`}
                        type="text"
                        required
                        value={criterion.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftCriteria((prev) =>
                            prev.map((item, i) => (i === index ? { ...item, label: val } : item))
                          );
                        }}
                        placeholder="e.g., 1. Code Structure & Validations"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        className="mb-1 block text-[11px] font-semibold text-slate-600"
                        htmlFor={`draft_max_${criterion.id}`}
                      >
                        Max Marks
                      </label>
                      <input
                        id={`draft_max_${criterion.id}`}
                        type="number"
                        min={1}
                        max={500}
                        required
                        value={criterion.maxMarks}
                        onChange={(e) => {
                          const num = Math.max(1, Math.round(Number(e.target.value) || 1));
                          setDraftCriteria((prev) =>
                            prev.map((item, i) => (i === index ? { ...item, maxMarks: num } : item))
                          );
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-end justify-end sm:col-span-1 sm:pt-5">
                      <button
                        type="button"
                        disabled={draftCriteria.length <= 1}
                        onClick={() =>
                          setDraftCriteria((prev) => prev.filter((_, i) => i !== index))
                        }
                        title="Remove criterion"
                        className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftCriteria((prev) => [
                        ...prev,
                        {
                          id: `crit_${Date.now().toString(36)}_${prev.length + 1}`,
                          label: `${prev.length + 1}. Custom Assessment Criterion`,
                          maxMarks: 10,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Criterion
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefaultRubric}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Default (50 Marks)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRubricEditor(false)}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save Rubric &amp; Marks
                  </button>
                </div>
              </div>
            </form>
          )}

          {selectedSubmission && (
            <section className="rounded-xl border border-teal-200 bg-white p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Evaluate: {selectedSubmission.studentName} ({selectedSubmission.regNo})
                  </h2>
                  <p className="text-xs text-slate-600">
                    {selectedSubmission.exerciseTitle} · <span className="font-mono">{selectedSubmission.filePath}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSubId(null)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                >
                  Close Evaluator
                </button>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-7">
                  <div className="text-xs font-bold text-slate-800">Submitted Source Code</div>
                  <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
                    <code>{selectedSubmission.sourceCode}</code>
                  </pre>

                  <div className="text-xs font-bold text-slate-800">Live Rendered Output</div>
                  <iframe
                    srcDoc={evalPreviewHtml}
                    sandbox="allow-scripts allow-forms"
                    title="Faculty Submission Preview"
                    className="h-64 w-full rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>

                <form onSubmit={handleSaveEvaluation} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-slate-900">
                      {activeMaxTotal}-Mark Practical Rubric
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftCriteria(rubricCriteria.map((c) => ({ ...c })));
                        setShowRubricEditor(true);
                      }}
                      className="text-[11px] font-semibold text-teal-800 hover:underline"
                    >
                      Edit Criteria
                    </button>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    {rubricCriteria.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2">
                        <label className="font-medium text-slate-700" htmlFor={`rub_${item.id}`}>
                          {item.label} (max {item.maxMarks})
                        </label>
                        <input
                          id={`rub_${item.id}`}
                          type="number"
                          min={0}
                          max={item.maxMarks}
                          value={evalScores[item.id] ?? 0}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(item.maxMarks, Number(e.target.value) || 0)
                            );
                            setEvalScores((prev) => ({ ...prev, [item.id]: val }));
                          }}
                          className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono tabular-nums"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-bold text-slate-900">
                    <span>Total Score</span>
                    <span className="font-mono text-teal-800 tabular-nums">
                      {currentEvalTotal} / {activeMaxTotal}
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="evalStatus">
                      Evaluation Status
                    </label>
                    <select
                      id="evalStatus"
                      value={evalStatus}
                      onChange={(e) => setEvalStatus(e.target.value as 'Evaluated' | 'Needs Revision')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
                    >
                      <option value="Evaluated">Evaluated (Unlock Student PDF)</option>
                      <option value="Needs Revision">Needs Revision</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="evalRemarks">
                      Faculty Remarks
                    </label>
                    <textarea
                      id="evalRemarks"
                      rows={3}
                      value={evalRemarks}
                      onChange={(e) => setEvalRemarks(e.target.value)}
                      placeholder="Write brief feedback or viva remarks..."
                      className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Save Evaluation
                  </button>
                </form>
              </div>
            </section>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Reg No &amp; Student</th>
                  <th className="px-4 py-3">Official Email</th>
                  <th className="px-4 py-3">Exercise Title</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Marks</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No student submissions pushed yet.
                    </td>
                  </tr>
                )}
                {submissions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(sub.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{sub.studentName}</div>
                      <div className="font-mono text-slate-500">{sub.regNo}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{sub.officialEmail}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{sub.exerciseTitle}</div>
                      <div className="font-mono text-[11px] text-slate-500">{sub.filePath}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          sub.status === 'Evaluated'
                            ? 'text-teal-700'
                            : sub.status === 'Needs Revision'
                              ? 'text-amber-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {sub.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                      {sub.status === 'Evaluated'
                        ? `${sub.totalMarks} / ${sub.maxMarks || activeMaxTotal}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {sub.status === 'Evaluated' && (
                          <button
                            type="button"
                            onClick={() => setPdfSubId(sub.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            PDF
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEvaluator(sub)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          {sub.status === 'Evaluated' ? 'Edit Evaluation' : 'Evaluate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PRS & MODULE MERGES */}
      {activeTab === 'prs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Final Module Integration
              </h2>
              <p className="text-xs text-slate-600">
                After merging student Pull Requests into module branches, integrate module-login, module-doctor, and module-patient into main.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleMergeModulesIntoMain}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <GitMerge className="h-3.5 w-3.5" />
              Merge 3 Module Branches → main
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">PR</th>
                  <th className="px-4 py-3">Branch → Target</th>
                  <th className="px-4 py-3">Author</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!githubConfig?.token && localState.pullRequests.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                      No student Pull Requests submitted yet.
                    </td>
                  </tr>
                )}
                {!githubConfig?.token &&
                  localState.pullRequests.map((pr) => (
                    <tr key={pr.number} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-semibold">#{pr.number}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{pr.title}</div>
                        <div className="font-mono text-xs text-slate-500">
                          {pr.headBranch} → {pr.baseBranch}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{pr.author}</td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {pr.status === 'merged' ? (
                          <span className="text-teal-700">Merged</span>
                        ) : (
                          <span className="text-slate-700">Open</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {pr.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => handleResolveAndMergeLocalPr(pr)}
                            className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800"
                          >
                            Approve &amp; Merge
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}

                {githubConfig?.token &&
                  ghPrs.map((pr) => (
                    <tr key={pr.number} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-semibold">#{pr.number}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{pr.title}</div>
                        <div className="font-mono text-xs text-slate-500">
                          {pr.head.ref} → {pr.base.ref}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{pr.user.login}</td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {pr.merged_at ? (
                          <span className="text-teal-700">Merged</span>
                        ) : (
                          <span className="text-slate-700">{pr.state}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {!pr.merged_at && pr.state === 'open' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleMergeGitHubPr(pr)}
                            className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800"
                          >
                            Merge PR
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <LabManualModal
        open={manualOpen}
        role="faculty"
        onClose={() => setManualOpen(false)}
      />
    </div>
  );
};
