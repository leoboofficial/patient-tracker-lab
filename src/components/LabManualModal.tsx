import React from 'react';
import { BookOpen, Download, X } from 'lucide-react';
import { getRubricMaxTotal, loadRubricCriteria } from '@/src/lib/sheetsAndAuth';

interface Props {
  open: boolean;
  role: 'faculty' | 'student';
  onClose: () => void;
}

const FACULTY_SECTIONS = [
  {
    heading: 'Part 1: GitHub Repository & Faculty PAT Setup',
    steps: [
      {
        title: 'Step 01 — Create Central / Program Lab Repository on GitHub',
        items: [
          'Sign in to your Faculty GitHub account at https://github.com.',
          'Create a repository (empty or with README — e.g., BCA52005-CA2-ODD-SEM-26-27 or PatientTracker-MCA), or create it directly via Connect GitHub Repo → Create New Faculty Repo.',
        ],
      },
      {
        title: 'Step 02 — Generate Faculty Classic PAT (repo + workflow Scopes)',
        items: [
          'Go to GitHub.com → Profile picture → Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token (classic).',
          'Set a Note (e.g., PatientTracker Faculty Admin) and Expiration.',
          'Check the top-level "repo" scope AND the "workflow" scope (needed to push .github/workflows/ci.yml), then copy the generated token (ghp_...).',
        ],
      },
      {
        title: 'Step 03 — Invite Students as Collaborators',
        items: [
          'Open your lab repository (or GitHub Organization) → Settings → Collaborators → Add people.',
          'Add each student’s GitHub username or email with Write access and instruct them to accept the collaboration invite before pushing.',
        ],
      },
    ],
  },
  {
    heading: 'Part 2: Faculty Console Execution Flow (#/faculty)',
    steps: [
      {
        title: 'Step 01 — Open Faculty Portal & Sign In',
        items: [
          'Open <App-URL>/#/faculty and sign in (default: faculty / Admin@123).',
          'Use Change Password in the top bar (or Forgot Password? with email OTP verification) to set a new password and Official Faculty Email.',
        ],
      },
      {
        title: 'Step 02 — Configure Repo Link, GitHub Secret & Google Sheet Relay (Tab 1)',
        items: [
          'Under 1. Repo & Sheet Setup, enter the default Student Lab GitHub Repository URL, optional Program-to-Repo mappings (e.g., MCA-BDA, MCA-GenAI), branch prefix toggle, optional Student Portal Opening & Closing Date/Time schedule (calendar + time), and Google Apps Script Web App URL.',
          'Cross-PC Lab Synchronization (Recommended): Add VITE_APPS_SCRIPT_URL (your Apps Script /exec URL) in your GitHub Repository → Settings → Secrets and variables → Actions and re-deploy GitHub Pages. Every college lab computer will then connect to your Google Sheet automatically without relying on browser cache or URL parameters.',
          'When you click Save Lab Settings, your GitHub Repository Link, Program mappings, branch prefix, and Open/Close schedule are stored in the Google Sheet (portal_settings tab) so students signing in on any computer automatically receive the Repository Link in Read-Only mode.',
          'Expand Google Sheet Apps Script Code (code.js — students + submission + rubric + portal_settings + OTP) anytime to Copy or Download code.js for Apps Script deployment (re-deploy a New version after updating). Click Sync Students from Sheet to load your class roster, or Copy Student Portal URL to share a direct #/student link.',
        ],
      },
      {
        title: 'Step 03 — Connect Faculty PAT & Initialize Starter Repo + Branches (One-Time Setup)',
        items: [
          'Click Connect GitHub Repo in the top header, enter owner/repo and your Faculty Classic PAT (ghp_...), and connect (status switches from Local Lab Sandbox mode to PAT connected — writes directly to GitHub).',
          'Click Initialize Starter Repo & 3 Branches — even on an empty GitHub repository, this creates main, commits starter files, and creates module-login, module-doctor, and module-patient.',
          'Single-Time Per Repository: Once initialized on GitHub, you do NOT need to re-initialize on future logins or after session expiry — simply reconnect your PAT via Connect GitHub Repo when returning.',
        ],
      },
      {
        title: 'Step 04 — Register Students & Mapped Branches (Tab 2)',
        items: [
          'Under 2. Students & Exercise Mapping, add students (Email, RegNo, Name, Program/Dept, Exercise 01–54), use Bulk Paste CSV, or Sync Students from Sheet.',
          'Optionally click Create Mapped Student Branches on Tab 1 to pre-create all stu-XX-... branches (otherwise each student’s branch is auto-created on their first push).',
        ],
      },
      {
        title: 'Step 05 — Customize Rubric, Sync Submissions & Evaluate (Tab 3)',
        items: [
          'Under 3. Submissions & Rubric, click Edit Rubric & Marks to rename/add/remove criteria, change max marks, or reset to the default 50-mark rubric (syncs to the Google Sheet rubric tab).',
          'Use Sync from Sheet to mirror current Google Sheet rows cleanly (rows deleted in Google Sheets stay removed), or use Pull from GitHub to pull code directly from student branches & Pull Requests (including cross-repo fork PRs).',
          'Click Evaluate / Edit Evaluation on any row to inspect Source Code and Live Rendered Output, score each active rubric criterion, add Faculty Remarks, set Status to Evaluated (Unlock Student PDF) or Needs Revision, and save.',
          'Click PDF on evaluated rows to view/print the student’s Hard-Copy Lab Record PDF (with HITS Cover Front Page), or click Export Gradebook (.csv) for dynamic rubric marks.',
        ],
      },
      {
        title: 'Step 06 — Review PRs & Merge Module Branches → main (Tab 4)',
        items: [
          'Under 4. PRs & Module Merges, review student Pull Requests and click Merge PR (or review diffs and merge on GitHub) to merge into module-login, module-doctor, and module-patient.',
          'At the end of the lab, click Merge 3 Module Branches → main to integrate all 3 module branches into main.',
        ],
      },
    ],
  },
];

const STUDENT_SECTIONS = [
  {
    heading: 'Part 1: Step 1 — GitHub Collaboration & PAT Setup (Before First Push)',
    steps: [
      {
        title: 'Step 1 — Accept Collaboration Invite from Staff',
        items: [
          'Go to GitHub → Profile → Organization (or check your Email / GitHub Notification Bell) → accept the collaboration invite from your faculty/staff.',
        ],
      },
      {
        title: 'Steps for Collaboration and Fork',
        items: [
          '1. Open your profile menu. Click your profile picture in the top-right corner of GitHub.',
          '2. Go to your organizations. Click Your organizations (or Organizations) from the dropdown menu.',
          '3. Select the organization. Look for the organization showing a pending invite and click its name to open its page.',
          "4. Accept the invitation. Click Join (or Accept invitation) in the banner at the top of the organization page. GitHub will then load the organization's main page.",
          '5. Open the repository. Click the Repositories tab on the organization page, then click the name of the repository you want to copy.',
          '6. Start the fork. Click Fork in the top-right corner of the repository page (next to Watch and Star).',
          '7. Select your personal account. On the "Create a new fork" page, click the Owner dropdown menu and choose your personal GitHub username so the copy is saved to your own account.',
          '8. Create the fork. Keep the default repository name (or rename it if needed) and click the green Create fork button at the bottom.',
        ],
      },
      {
        title: 'Step 2 — Open Fine-Grained Personal Access Tokens',
        items: [
          'Go to GitHub.com → Profile picture → Settings → Developer settings → Personal access tokens → Fine-grained tokens → mention any token name.',
        ],
      },
      {
        title: 'Step 3 — Select Faculty Lab Repository Access',
        items: [
          'Under Repository access → select Only select repositories and choose your faculty’s lab repository.',
        ],
      },
      {
        title: 'Step 4 — Grant Permissions & Generate Token (Plus Classic PAT Option)',
        items: [
          'Under Repository permissions → choose Contents = Read and write, choose Pull requests = Read and write → generate token (copy the token link/value).',
          'Classic PAT (Recommended for Organization / Faculty Repositories): Open GitHub Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token (classic). Check the top-level repo scope (generating a ghp_... token) and paste it into the portal.',
          'Tip: Once your faculty has initialized the starter repository, a Classic PAT (ghp_... with repo scope) can also submit via automatic fork + cross-repository Pull Request even while waiting for collaborator access. (An uninitialized 0-commit repo requires faculty initialization or accepted collaborator access first.)',
        ],
      },
    ],
  },
  {
    heading: 'Part 2: Student Execution Flow (#/student)',
    steps: [
      {
        title: 'Step 01 — Sign In to Student Lab Portal',
        items: [
          'Open the BCB52005 Industry Coding Standard with Web Script Automation CA2 Portal (#/student) on any college lab computer and enter your Official Email (e.g., 26SP217XXXX@student.hindustanuniv.ac.in) and Registration Number (no PIN required).',
          'The portal automatically syncs your student profile, portal schedule, and faculty GitHub Repository Link from the configured Google Sheet (via VITE_APPS_SCRIPT_URL or shared link). If your account is not listed in the Google Sheet students tab, contact your faculty.',
        ],
      },
      {
        title: 'Step 02 — Verify Read-Only Mapping & Connect PAT',
        items: [
          'Verify your auto-mapped, read-only Program / Department, Mapped Student Branch (stu-XX-...), and Faculty GitHub Repository Link (automatically loaded in Read-Only mode from the Google Sheet).',
          'Paste your GitHub PAT (kept in browser memory only; or leave blank for Local Sandbox mode) and click Connect PAT & Open Exercise Editor.',
        ],
      },
      {
        title: 'Step 03 — Code Assigned Exercise, Save Code Draft & Update CONTRIBUTORS.txt',
        items: [
          'Write your HTML5/CSS3/JS code in the Step 1 editor tab (copy/paste is disabled; check the read-only shared/storage.js tab and Form Elements & Field Guide panel for data keys and fields).',
          'Click Save Code (or press Ctrl+S / Cmd+S) anytime to save your current code, CONTRIBUTORS.txt, and commit summary to browser storage (also auto-saved on sign-out or tab close) so you can resume right where you left off after logging back in.',
          'In Step 2 below the editor, enter your Roll Number / RegNo and click Add Roll No to CONTRIBUTORS.txt.',
        ],
      },
      {
        title: 'Step 04 — Test & Verify Output in Local Sandbox (Step 3)',
        items: [
          'Choose the required Role in Live Output (Admin / Clerk / Doctor / Patient) and click Run & Verify in Local Sandbox to preview and verify your page before pushing.',
        ],
      },
      {
        title: 'Step 05 — Auto Git Push & Open PR (Step 4)',
        items: [
          'The conventional commit prefix (feat:, fix:, or style:) is auto-selected and read-only based on your branch and status.',
          'Enter a short commit summary and click Auto Git Push & Open PR → your module branch. The portal re-checks collaborator access, pushes your assigned file + CONTRIBUTORS.txt, opens/updates your Pull Request, and syncs to the Faculty Google Sheet.',
          'If your PAT is read-only and the faculty repository is not initialized yet, your code draft and submission are auto-saved and you can click Save Backup to Faculty Sheet while waiting for faculty initialization or collaborator invite acceptance.',
          'If your faculty set an Opening and Closing Date/Time schedule, code editing, Save Code, GitHub push/PR, and saving to the Faculty Google Sheet are only active within that timeframe (outside the window, the editor becomes read-only while evaluated PDF reports remain viewable).',
          'If a remote conflict is detected, use the side-by-side Conflict Resolver (Use My Version & Push, Keep Remote Version, or Merge Both Lines).',
        ],
      },
      {
        title: 'Step 06 — Print Hard-Copy Lab Record PDF (Locked Until Evaluated)',
        items: [
          'Inside the Exercise Editor workspace (after connecting your PAT), Generate PDF Report starts read-only/locked (Awaiting Evaluation) and unlocks automatically once faculty grades and marks your submission Evaluated (click Check Status to refresh).',
          'Once enabled, click Generate PDF Report (or View & Print Lab Record PDF) → Print / Save as PDF. Your PDF includes the official Hindustan Institute of Technology & Science Front Page (BCB52005 Continuous Assessment-2), source code, live output verification, rubric marks breakdown, faculty remarks, and verification signature block.',
        ],
      },
    ],
  },
];

export const LabManualModal: React.FC<Props> = ({ open, role, onClose }) => {
  if (!open) return null;

  const isFaculty = role === 'faculty';
  const sections = isFaculty ? FACULTY_SECTIONS : STUDENT_SECTIONS;
  const activeRubric = loadRubricCriteria();
  const activeMaxTotal = getRubricMaxTotal(activeRubric);
  const pdfHref = isFaculty
    ? './manuals/Faculty_Lab_Manual.pdf'
    : './manuals/Student_Lab_Manual.pdf';
  const pdfName = isFaculty
    ? 'PatientTracker_Faculty_Manual.pdf'
    : 'PatientTracker_Student_Manual.pdf';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manualModalTitle"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-teal-700" />
            <div>
              <h2 id="manualModalTitle" className="text-base font-bold text-slate-900">
                {isFaculty ? 'Faculty Lab Manual' : 'Student Lab Manual'}
              </h2>
              <p className="text-xs text-slate-500">
                GitHub PAT Setup, Step-by-Step Execution Flow &amp; {activeMaxTotal}-Mark Rubric
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={pdfHref}
              download={pdfName}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close manual"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs text-slate-700">
          {sections.map((sec) => (
            <section key={sec.heading} className="space-y-3">
              <h3 className="rounded-lg bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-900">
                {sec.heading}
              </h3>
              <div className="space-y-3">
                {sec.steps.map((step) => (
                  <div
                    key={step.title}
                    className="rounded-lg border border-slate-200 bg-white p-3.5"
                  >
                    <div className="font-bold text-slate-900">{step.title}</div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                      {step.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ))}

          <section className="space-y-2.5">
            <h3 className="rounded-lg bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-900">
              {activeMaxTotal}-Mark Practical Rubric Reference
            </h3>
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                    <th className="px-4 py-2">Criterion</th>
                    <th className="px-4 py-2 text-right">Max Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeRubric.map((criterion) => (
                    <tr key={criterion.id}>
                      <td className="px-4 py-2 text-slate-800">{criterion.label}</td>
                      <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-teal-800">
                        {criterion.maxMarks}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
