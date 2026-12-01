import React, { useMemo } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import {
  SubmissionRecord,
  getRubricMaxTotal,
  loadRubricCriteria,
} from '@/src/lib/sheetsAndAuth';
import { buildSandboxedPreviewHtml } from '@/src/lib/sandboxPreview';

interface Props {
  submission: SubmissionRecord;
  repoFiles: Record<string, string>;
  onClose: () => void;
}

export const SubmissionPdfReport: React.FC<Props> = ({
  submission,
  repoFiles,
  onClose,
}) => {
  const previewHtml = useMemo(() => {
    const folder = submission.filePath.split('/')[0];
    const role: 'Admin' | 'Clerk' | 'Doctor' | 'Patient' =
      folder === 'doctor' ? 'Doctor' : folder === 'patient' ? 'Patient' : 'Admin';
    return buildSandboxedPreviewHtml(
      submission.filePath,
      submission.sourceCode,
      repoFiles,
      role
    );
  }, [submission, repoFiles]);

  const rubricCriteria = useMemo(() => {
    if (submission.rubricCriteriaSnapshot && submission.rubricCriteriaSnapshot.length > 0) {
      return submission.rubricCriteriaSnapshot;
    }
    return loadRubricCriteria();
  }, [submission.rubricCriteriaSnapshot]);

  const maxTotal = useMemo(() => {
    return submission.maxMarks && submission.maxMarks > 0
      ? submission.maxMarks
      : getRubricMaxTotal(rubricCriteria);
  }, [submission.maxMarks, rubricCriteria]);

  const rubricRows = rubricCriteria.map((c) => {
    const legacyMap = submission.rubric as unknown as Record<string, number>;
    const score =
      submission.rubricScores?.[c.id] !== undefined
        ? Number(submission.rubricScores[c.id]) || 0
        : Number(legacyMap?.[c.id]) || 0;
    return { label: c.label, max: c.maxMarks, score };
  });

  return (
    <div className="mx-auto max-w-[980px] px-6 py-6">
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Lab Workspace
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          <Printer className="h-3.5 w-3.5" />
          Print / Save as PDF
        </button>
      </div>

      {/* PAGE 1: Official Cover Front Page */}
      <article className="cover-page-print mb-8 flex min-h-[980px] flex-col justify-between rounded-xl border border-slate-200 bg-white px-10 py-14 text-center print:mb-0 print:rounded-none print:border-0">
        <div className="flex justify-center pt-4">
          <img
            src="./assets/hits-header-logo.jpg"
            alt="Hindustan Institute of Technology & Science (Deemed to be University)"
            className="h-auto w-full max-w-[520px] object-contain"
          />
        </div>

        <div className="my-auto space-y-14 py-10">
          <div className="space-y-3 text-sm font-semibold tracking-wide text-slate-900 sm:text-base">
            <div>SUBJECT NAME : INDUSTRY CODING STANDARD WITH WEB SCRIPT AUTOMATION</div>
            <div>SUBJECT CODE : BCB52005</div>
          </div>

          <div className="space-y-3 text-base font-bold tracking-wide text-slate-900 sm:text-lg">
            <div>CONTINUOUS ASSESSMENT-2</div>
            <div>ANSWER SHEET</div>
          </div>

          <div className="space-y-2.5 pt-4 text-base font-bold tracking-wide text-slate-900 sm:text-lg">
            <div className="uppercase">{submission.studentName}</div>
            <div className="font-mono uppercase">{submission.regNo}</div>
          </div>
        </div>

        <div className="pb-2 text-sm font-semibold tracking-wider text-slate-900">
          DEC-2026
        </div>
      </article>

      {/* PAGE 2+: Evaluation Rubric, Source Code & Output */}
      <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-8 print:rounded-none print:border-0 print:p-2">
        <div className="border-b border-slate-200 pb-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-teal-800">
            MCA Practical Lab Record · PatientTracker HTML5 / CSS3 / JS
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {submission.exerciseTitle}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Submitted on {new Date(submission.timestamp).toLocaleString()} · Status:{' '}
            <strong className="text-slate-900">{submission.status}</strong>
          </p>
        </div>

        <section>
          <h2 className="mb-2.5 text-sm font-bold text-slate-900">Student &amp; Repository Details</h2>
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
            <div>
              <span className="text-slate-500">Student Name:</span>{' '}
              <strong className="text-slate-900">{submission.studentName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Reg No:</span>{' '}
              <strong className="font-mono text-slate-900">{submission.regNo}</strong>
            </div>
            <div>
              <span className="text-slate-500">Official Email:</span>{' '}
              <strong className="text-slate-900">{submission.officialEmail}</strong>
            </div>
            <div>
              <span className="text-slate-500">Department:</span>{' '}
              <strong className="text-slate-900">{submission.department}</strong>
            </div>
            <div>
              <span className="text-slate-500">Assigned Branch:</span>{' '}
              <strong className="font-mono text-teal-800">{submission.branchName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Assigned File:</span>{' '}
              <strong className="font-mono text-slate-900">{submission.filePath}</strong>
            </div>
            <div className="sm:col-span-2">
              <span className="text-slate-500">Repository URL:</span>{' '}
              <strong className="font-mono text-slate-900">{submission.repoUrl}</strong>
            </div>
          </div>
        </section>

        <section>
          <h2 className="mb-2.5 text-sm font-bold text-slate-900">
            Faculty Evaluation Rubric (Total: {submission.totalMarks} / {maxTotal})
          </h2>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="px-4 py-2.5">Rubric Criterion</th>
                  <th className="px-4 py-2.5 text-right">Max Marks</th>
                  <th className="px-4 py-2.5 text-right">Awarded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rubricRows.map((row) => (
                  <tr key={row.label}>
                    <td className="px-4 py-2 text-slate-800">{row.label}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-500">
                      {row.max}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-bold tabular-nums text-slate-900">
                      {row.score}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td className="px-4 py-2.5 text-slate-900">Total Marks Awarded</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">{maxTotal}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-teal-800">
                    {submission.totalMarks} / {maxTotal}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {submission.facultyRemarks && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
              <strong className="text-slate-900">Faculty Remarks:</strong> {submission.facultyRemarks}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-2.5 text-sm font-bold text-slate-900">
            Submitted Source Code ({submission.filePath})
          </h2>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            <code>{submission.sourceCode}</code>
          </pre>
        </section>

        <section className="break-inside-avoid">
          <h2 className="mb-2.5 text-sm font-bold text-slate-900">
            Rendered Program Output
          </h2>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <iframe
              srcDoc={previewHtml}
              sandbox="allow-scripts allow-forms"
              title="Submitted Program Output"
              className="h-[420px] w-full border-0 bg-slate-50"
            />
          </div>
        </section>

        <section className="break-inside-avoid border-t border-slate-200 pt-6">
          <div className="grid grid-cols-1 gap-6 text-xs text-slate-700 sm:grid-cols-3">
            <div>
              <div className="mb-8 font-semibold text-slate-900">Student Signature</div>
              <div className="border-t border-slate-400 pt-1 text-[11px] text-slate-500">
                {submission.studentName} ({submission.regNo})
              </div>
            </div>
            <div>
              <div className="mb-8 font-semibold text-slate-900">Date of Record Submission</div>
              <div className="border-t border-slate-400 pt-1 text-[11px] text-slate-500">
                {new Date().toLocaleDateString()}
              </div>
            </div>
            <div>
              <div className="mb-8 font-semibold text-slate-900">Faculty Evaluator Signature</div>
              <div className="border-t border-slate-400 pt-1 text-[11px] text-slate-500">
                Verified ({submission.totalMarks} / {maxTotal})
              </div>
            </div>
          </div>
        </section>
      </article>
    </div>
  );
};
