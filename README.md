# BCB52005 Industry Coding Standard with Web Script Automation — CA2 Portal

A GitHub-integrated HTML5, CSS3, and JavaScript practical lab portal for **PatientTracker MCA** (`#/student`) and the **Faculty Lab Console** (`#/faculty`), backed by GitHub REST API branching/Pull Requests and Google Sheets (via Google Apps Script) for cross-computer classroom synchronization.

---

## Portals & Entry Routes

- **Student Lab Portal (`#/student`)** — `BCB52005 Industry Coding Standard with Web Script Automation CA2 Portal`
  - Sign in with **Official Email** and **Registration Number (RegNo)** verified against the Google Sheet `students` tab.
  - Program / Department, Mapped Student Branch, Faculty GitHub Repository Link, and Conventional Commit prefix (`feat:`, `fix:`, `style:`) are auto-mapped in **Read-Only** mode.
  - Inspect your mapped **Form Elements & Field Specification** (`Field Label`, `JSON Key / id`, `HTML Input Element`, `Validation & Behavior Rule`) and read-only `shared/storage.js` API reference.
  - Write code in the distraction-free editor (copy/cut/paste disabled), test live output in the sandboxed preview iframe, append your Roll No / RegNo to `CONTRIBUTORS.txt`, **Save to Google Sheet** anytime for cross-computer resume, and click **Auto Git Push & Open PR** (automatically creates a fork + PR if using a Classic PAT with `repo` scope on an external repository).
  - Enforces Faculty-configured **Portal Opening & Closing Date/Time** windows automatically.
  - Generates a printable **Lab Record PDF** once evaluated by faculty.

- **Faculty Console (`#/faculty`)** — `PatientTracker · Faculty Console`
  - **1. Repo & Sheet Setup:** Connect the GitHub repository, configure Program/Department repository mappings, set the Student Portal Opening & Closing Date/Time calendar window, download starter/solution ZIPs, initialize starter files + 3 module branches (`module-login`, `module-doctor`, `module-patient`), pre-create student branches, and copy the Google Apps Script (`code.js`) template.
  - **2. Students & Exercise Mapping:** Add or bulk-import students (`Reg No`, `Official Email`, `Name`, `Dept`) mapped to Preset PatientTracker Exercises (`01–54`) or **Custom Project Exercises** (custom file path, PR base branch, assigned branch, JSON store, summary, starter code). Edit **Form Elements & Field Specification** per student or copy specs across students on the same file, and use **Export Exercises to Google Sheet** / **Sync from Google Sheet**.
  - **3. Submissions & Rubric Evaluation:** Pull submissions from Google Sheet or GitHub branches, inspect source code and live rendered output side-by-side, customize evaluation rubric criteria & max marks, score submissions, and mark **Evaluated** or **Needs Revision**.
  - **4. Module PRs & Merge:** Review and merge student Pull Requests into module branches or `main` (supports both GitHub REST API and Local Lab mode).

---

## Google Sheets & Apps Script Setup (`VITE_APPS_SCRIPT_URL`)

To synchronize all college lab computers without relying on browser cache:

1. Open **Faculty Console (`#/faculty`) → 1. Repo & Sheet Setup** and copy the **`code.js`** Google Apps Script template.
2. Open your Google Sheet → **Extensions → Apps Script**, paste `code.js`, and save.
3. Click **Deploy → Manage deployments → Edit → Version: New version → Deploy** with:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. Copy the `/exec` Web App URL and add it as a GitHub Repository Secret:
   - **GitHub Repo → Settings → Secrets and variables → Actions → New repository secret**
   - Name: `VITE_APPS_SCRIPT_URL`
   - Value: `https://script.google.com/macros/s/.../exec`

### Google Sheet Tabs Used

| Sheet Tab | Purpose | Key Columns |
| :--- | :--- | :--- |
| `students` | Roster, exercise mapping, custom starter code & Form Field Specs | `Email`, `RegNo`, `Name`, `Department`, `RollNo`, `Exercise Title`, `File Path`, `Module Branch`, `Assigned Branch`, `Starter Code`, `Summary & Validation`, `Field Spec Json` |
| `submission` | Student code backups, timestamps, evaluation status & rubric scores | `Timestamp`, `Official Email`, `Reg No`, `Student Name`, `Exercise Title`, `Status`, `Source Code`, `Total Marks`, `Faculty Remarks`, `Branch`, `File Path`, `Rubric Json` |
| `rubric` | Customizable practical evaluation rubric criteria & weights | `Criterion ID`, `Criterion Title`, `Max Marks`, `Order` |
| `portal_settings` | Synced repository URL, per-program repo map, branch prefix & open/close schedule | `Setting Key`, `Value`, `Updated At` |

---

## GitHub Pages Deployment

The workflow in `.github/workflows/deploy-pages.yml` automatically builds and deploys the portal to **GitHub Pages** on every push to `main`, injecting `${{ secrets.VITE_APPS_SCRIPT_URL || vars.VITE_APPS_SCRIPT_URL }}` into the Vite production bundle.

---

## Local Development

### Prerequisites
- Node.js 20+

### Setup & Commands

```bash
npm install
```

Create a local `.env` file based on `.env.example` if testing Google Sheets sync locally:

```env
VITE_APPS_SCRIPT_URL="https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec"
```

Run the development server on port `3000`:

```bash
npm run dev
```

Type-check and build for production:

```bash
npm run lint
npm run build
```

---

## Project Structure

- `src/App.tsx` — Hash router (`#/student`, `#/faculty`), URL parameter sync, and GitHub connection modal.
- `src/components/StudentWorkbench.tsx` — Student login, Read-Only repo/branch connector, code sandbox, `Save to Google Sheet`, `CONTRIBUTORS.txt` step, and Git Push / Fork PR workflow.
- `src/components/FacultyConsole.tsx` — Faculty authentication (password + OTP reset), 4-tab console for Repo/Sheet setup, Student/Custom Exercise mapping, Rubric evaluation, and PR merges.
- `src/components/FormFieldGuidePanel.tsx` — Interactive & read-only Form Elements & Field Specification viewer/editor.
- `src/components/LabManualModal.tsx` — Interactive & downloadable Student and Faculty lab guides (`public/manuals/Student_Lab_Manual.pdf`, `public/manuals/Faculty_Lab_Manual.pdf`).
- `src/lib/sheetsAndAuth.ts` — Google Sheets Apps Script integration, `APPS_SCRIPT_TEMPLATE`, student verification, portal time-window enforcement, and rubric helpers.
- `src/lib/githubClient.ts` — GitHub REST API client for repo initialization, branching, file commits, conflict detection, forks, and Pull Requests.
- `src/data/tasks54.ts` & `src/data/formFieldSpecs.ts` — 54 preset PatientTracker HTML5/CSS3/JS exercises and field specifications.
