/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { GitHubConfig } from '@/src/lib/githubClient';
import {
  RubricCriterion,
  loadLabSettings,
  saveLabSettings,
  savePortalConfigToSheetAndLocal,
  saveRubricCriteria,
} from '@/src/lib/sheetsAndAuth';
import { StudentWorkbench } from '@/src/components/StudentWorkbench';
import { FacultyConsole } from '@/src/components/FacultyConsole';
import { GitHubConnectModal } from '@/src/components/GitHubConnectModal';

type AppRoute = 'student' | 'faculty';

interface ParsedHash {
  route: AppRoute;
  rollNo: number | null;
  owner: string;
  repo: string;
  sheet: string;
  repoUrl: string;
  pmap: Record<string, string> | null;
  pprefix: boolean | null;
  rubric: RubricCriterion[] | null;
  openAt: string | null;
  closeAt: string | null;
  seb: boolean | null;
  sebMode: 'kiosk' | 'fullscreen' | null;
  sebUrl: string | null;
}

function parseHash(hash: string): ParsedHash {
  const withoutHash = hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = withoutHash.split('?');
  const segments = (pathPart || '').split('/').filter(Boolean);
  const first = (segments[0] || '').toLowerCase();
  const route: AppRoute = first === 'faculty' ? 'faculty' : 'student';

  const params = new URLSearchParams(queryPart || '');
  const rollRaw = params.get('roll') || segments[1] || '';
  const rollParsed = parseInt(rollRaw, 10);
  const rollNo =
    !isNaN(rollParsed) && rollParsed >= 1 && rollParsed <= 54 ? rollParsed : null;

  let pmap: Record<string, string> | null = null;
  const rawPmap = params.get('pmap');
  if (rawPmap) {
    try {
      const parsedMap = JSON.parse(rawPmap);
      if (parsedMap && typeof parsedMap === 'object' && !Array.isArray(parsedMap)) {
        pmap = parsedMap as Record<string, string>;
      }
    } catch {
      // ignore invalid pmap query param
    }
  }
  const rawPprefix = params.get('pprefix');
  const pprefix = rawPprefix === '1' ? true : rawPprefix === '0' ? false : null;

  let rubric: RubricCriterion[] | null = null;
  const rawRubric = params.get('rubric');
  if (rawRubric) {
    try {
      const parsedRubric = JSON.parse(rawRubric);
      if (Array.isArray(parsedRubric) && parsedRubric.length > 0) {
        rubric = parsedRubric as RubricCriterion[];
      }
    } catch {
      // ignore invalid rubric query param
    }
  }

  const rawSeb = params.get('seb');
  const seb = rawSeb === '1' ? true : rawSeb === '0' ? false : null;
  const rawSebMode = params.get('sebMode');
  const sebMode =
    rawSebMode === 'kiosk' || rawSebMode === 'fullscreen' ? rawSebMode : null;

  return {
    route,
    rollNo,
    owner: params.get('owner') || '',
    repo: params.get('repo') || '',
    sheet: params.get('sheet') || '',
    repoUrl: params.get('repoUrl') || '',
    pmap,
    pprefix,
    rubric,
    openAt: params.has('openAt') ? params.get('openAt') || '' : null,
    closeAt: params.has('closeAt') ? params.get('closeAt') || '' : null,
    seb,
    sebMode,
    sebUrl: params.has('sebUrl') ? params.get('sebUrl') || '' : null,
  };
}

function syncSettingsFromHash(parsed: ParsedHash): void {
  if (typeof window === 'undefined') return;
  const existing = loadLabSettings();
  const nextRepoUrl =
    parsed.owner && parsed.repo
      ? `https://github.com/${parsed.owner}/${parsed.repo}`
      : parsed.repoUrl || existing.repoUrl;
  const nextSheet = parsed.sheet || existing.appsScriptUrl;
  const nextPmap = parsed.pmap || existing.programRepos;
  const nextPprefix =
    parsed.pprefix !== null ? parsed.pprefix : existing.prefixBranchWithProgram;
  const nextOpenAt = parsed.openAt !== null ? parsed.openAt : existing.portalOpenAt;
  const nextCloseAt = parsed.closeAt !== null ? parsed.closeAt : existing.portalCloseAt;
  const nextSeb = parsed.seb !== null ? parsed.seb : existing.sebEnabled;
  const nextSebMode = parsed.sebMode !== null ? parsed.sebMode : existing.sebWindowMode;
  const nextSebUrl = parsed.sebUrl !== null ? parsed.sebUrl : existing.sebConfigUrl;
  if (
    nextRepoUrl !== existing.repoUrl ||
    nextSheet !== existing.appsScriptUrl ||
    parsed.pmap !== null ||
    parsed.pprefix !== null ||
    parsed.openAt !== null ||
    parsed.closeAt !== null ||
    parsed.seb !== null ||
    parsed.sebMode !== null ||
    parsed.sebUrl !== null
  ) {
    saveLabSettings({
      ...existing,
      repoUrl: nextRepoUrl,
      appsScriptUrl: nextSheet,
      programRepos: nextPmap,
      prefixBranchWithProgram: nextPprefix,
      portalOpenAt: nextOpenAt,
      portalCloseAt: nextCloseAt,
      sebEnabled: nextSeb,
      sebWindowMode: nextSebMode,
      sebConfigUrl: nextSebUrl,
    });
  }
  if (parsed.rubric) {
    saveRubricCriteria(parsed.rubric);
  }
}

export default function App() {
  const [parsed, setParsed] = useState<ParsedHash>(() => {
    if (typeof window === 'undefined') {
      return {
        route: 'student',
        rollNo: null,
        owner: '',
        repo: '',
        sheet: '',
        repoUrl: '',
        pmap: null,
        pprefix: null,
        rubric: null,
        openAt: null,
        closeAt: null,
        seb: null,
        sebMode: null,
        sebUrl: null,
      };
    }
    if (!window.location.hash) {
      window.location.hash = '#/student';
    }
    const init = parseHash(window.location.hash);
    syncSettingsFromHash(init);
    return init;
  });

  const [githubConfig, setGithubConfig] = useState<GitHubConfig | null>(() => {
    if (typeof window === 'undefined') return null;
    const init = parseHash(window.location.hash);
    if (init.owner && init.repo) {
      return { owner: init.owner, repo: init.repo, token: '' };
    }
    return null;
  });
  const [ghModalOpen, setGhModalOpen] = useState<boolean>(false);
  const [facultyLoggedIn, setFacultyLoggedIn] = useState<boolean>(false);
  const [studentLoggedIn, setStudentLoggedIn] = useState<boolean>(false);

  useEffect(() => {
    function handleHashChange() {
      const next = parseHash(window.location.hash);
      syncSettingsFromHash(next);
      setParsed(next);
      if (next.owner && next.repo) {
        setGithubConfig((prev) =>
          prev && prev.owner === next.owner && prev.repo === next.repo
            ? prev
            : { owner: next.owner, repo: next.repo, token: prev?.token || '' }
        );
      }
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const showGitHubButton =
    parsed.route === 'faculty' ? facultyLoggedIn : studentLoggedIn;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
        <span className="font-display text-sm font-bold tracking-tight text-slate-900 sm:text-base lg:text-lg">
          {parsed.route === 'faculty'
            ? 'PatientTracker · Faculty Console'
            : 'BCB52005 Industry Coding Standard with Web Script Automation CA2 Portal'}
        </span>

        {showGitHubButton && (
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setGhModalOpen(true)}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {githubConfig ? `${githubConfig.owner}/${githubConfig.repo}` : 'Connect GitHub'}
            </button>
          </div>
        )}
      </header>

      <main>
        {parsed.route === 'faculty' ? (
          <FacultyConsole
            githubConfig={githubConfig}
            onConnectGitHub={(cfg) => setGithubConfig(cfg)}
            onOpenGitHubModal={() => setGhModalOpen(true)}
            onAuthChange={setFacultyLoggedIn}
          />
        ) : (
          <StudentWorkbench
            urlRollNo={parsed.rollNo}
            githubConfig={githubConfig}
            onConnectGitHub={(cfg) => setGithubConfig(cfg)}
            onOpenGitHubModal={() => setGhModalOpen(true)}
            onAuthChange={setStudentLoggedIn}
          />
        )}
      </main>

      <GitHubConnectModal
        open={ghModalOpen}
        onClose={() => setGhModalOpen(false)}
        config={githubConfig}
        readOnlyRepo={parsed.route === 'student'}
        onConnect={(cfg) => {
          setGithubConfig(cfg);
          if (parsed.route === 'faculty') {
            const existing = loadLabSettings();
            const nextRepoUrl = `https://github.com/${cfg.owner}/${cfg.repo}`;
            saveLabSettings({
              ...existing,
              repoUrl: nextRepoUrl,
            });
            if (existing.appsScriptUrl.trim()) {
              savePortalConfigToSheetAndLocal(
                { repoUrl: nextRepoUrl },
                existing.appsScriptUrl
              ).catch(() => {});
            }
          }
        }}
        onDisconnect={() => setGithubConfig(null)}
      />
    </div>
  );
}
