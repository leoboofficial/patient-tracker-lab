import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  TableProperties,
  Trash2,
} from 'lucide-react';
import {
  ExerciseFormGuide,
  FormFieldSpec,
  getFormGuidesForRoll,
} from '@/src/data/formFieldSpecs';

interface Props {
  rollNo: number;
  filePath?: string;
  exerciseSummary?: string;
  exerciseTitle?: string;
  compact?: boolean;
  customGuides?: ExerciseFormGuide[];
  editable?: boolean;
  onChangeGuides?: (guides: ExerciseFormGuide[]) => void;
  onExportToSheet?: (guides: ExerciseFormGuide[]) => void;
  exportBusy?: boolean;
  syncStatus?: { type: 'success' | 'error'; text: string; needsScriptUpdate?: boolean } | null;
  onOpenScriptSetup?: () => void;
}

export const FormFieldGuidePanel: React.FC<Props> = ({
  rollNo,
  filePath,
  exerciseSummary,
  exerciseTitle,
  compact = false,
  customGuides,
  editable = false,
  onChangeGuides,
  onExportToSheet,
  exportBusy = false,
  syncStatus = null,
  onOpenScriptSetup,
}) => {
  const defaultGuides: ExerciseFormGuide[] = getFormGuidesForRoll(
    rollNo,
    filePath,
    exerciseSummary
  );
  const guides: ExerciseFormGuide[] =
    customGuides && customGuides.length > 0 ? customGuides : defaultGuides;

  function emit(next: ExerciseFormGuide[]) {
    onChangeGuides?.(next);
  }

  function updateGuide(
    guideIdx: number,
    patch: Partial<Pick<ExerciseFormGuide, 'sectionTitle' | 'jsonStore' | 'screenFiles'>>
  ) {
    const next = guides.map((g, i) => (i === guideIdx ? { ...g, ...patch } : g));
    emit(next);
  }

  function updateFieldRow(
    guideIdx: number,
    rowIdx: number,
    patch: Partial<FormFieldSpec>
  ) {
    const next = guides.map((g, i) => {
      if (i !== guideIdx) return g;
      return {
        ...g,
        fields: g.fields.map((f, j) => (j === rowIdx ? { ...f, ...patch } : f)),
      };
    });
    emit(next);
  }

  function addFieldRow(guideIdx: number) {
    const next = guides.map((g, i) => {
      if (i !== guideIdx) return g;
      return {
        ...g,
        fields: [
          ...g.fields,
          {
            fieldLabel: 'New Field',
            jsonKeyOrId: 'fieldKey',
            htmlElement: '<input type="text">',
            validationRule: 'Required.',
          },
        ],
      };
    });
    emit(next);
  }

  function removeFieldRow(guideIdx: number, rowIdx: number) {
    const next = guides.map((g, i) => {
      if (i !== guideIdx) return g;
      return {
        ...g,
        fields: g.fields.filter((_, j) => j !== rowIdx),
      };
    });
    emit(next);
  }

  function addSection() {
    emit([
      ...guides,
      {
        id: `custom_form_${Date.now()}`,
        sectionTitle: `Form ${guides.length + 1}: Custom Form`,
        screenFiles: '',
        jsonStore: 'records',
        fields: [
          {
            fieldLabel: 'Record ID',
            jsonKeyOrId: 'recordId',
            htmlElement: '<input readonly>',
            validationRule: 'Auto-generated ID; read-only.',
          },
        ],
      },
    ]);
  }

  function removeSection(guideIdx: number) {
    if (guides.length <= 1) return;
    emit(guides.filter((_, i) => i !== guideIdx));
  }

  function resetToPreset() {
    emit(
      defaultGuides.map((g) => ({
        ...g,
        fields: g.fields.map((f) => ({ ...f })),
      }))
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TableProperties className="h-4 w-4 text-teal-700" />
          <h3 className="text-xs font-bold text-slate-900">
            Form Elements &amp; Field Specification (Mapped to Your Exercise)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {exerciseTitle && (
            <span className="rounded bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-teal-800">
              {exerciseTitle}
            </span>
          )}
          {editable && (
            <>
              <button
                type="button"
                onClick={addSection}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3 w-3" />
                Add Form Section
              </button>
              <button
                type="button"
                onClick={resetToPreset}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Preset
              </button>
              {onExportToSheet && (
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={() => onExportToSheet(guides)}
                  className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-3 w-3" />
                  {exportBusy ? 'Syncing...' : 'Sync Specs to Sheet'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {syncStatus && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] font-medium ${
            syncStatus.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {syncStatus.type === 'success' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{syncStatus.text}</span>
          </div>
          {syncStatus.needsScriptUpdate && onOpenScriptSetup && (
            <button
              type="button"
              onClick={onOpenScriptSetup}
              className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-red-800 hover:bg-red-100"
            >
              Open Tab 1 (Updated code.js)
            </button>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-600">
        Use these exact <span className="font-mono font-semibold text-slate-800">JSON Key / id</span> names and HTML controls with <span className="font-mono">getData()</span> / <span className="font-mono">saveData()</span> in <span className="font-mono">shared/storage.js</span> so your page integrates seamlessly with the rest of the team.
      </p>

      <div className={compact && !editable ? 'max-h-72 space-y-3 overflow-y-auto pr-1' : 'space-y-4'}>
        {guides.map((guide, guideIdx) => (
          <div
            key={`${guide.id}-${guideIdx}`}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
              {editable ? (
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                  <input
                    type="text"
                    value={guide.sectionTitle}
                    onChange={(e) => updateGuide(guideIdx, { sectionTitle: e.target.value })}
                    aria-label="Form section title"
                    placeholder="Form 3A: Register Patient"
                    className="min-w-[200px] flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-900"
                  />
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <span className="font-mono">JSON Store:</span>
                    <input
                      type="text"
                      value={guide.jsonStore}
                      onChange={(e) => updateGuide(guideIdx, { jsonStore: e.target.value })}
                      aria-label="JSON store name"
                      placeholder="patients"
                      className="w-28 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-teal-800"
                    />
                  </div>
                  {guides.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSection(guideIdx)}
                      aria-label="Remove form section"
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <FileCode2 className="h-3.5 w-3.5 text-teal-700" />
                    <span>{guide.sectionTitle}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-600">
                    JSON Store: <strong className="text-teal-800">{guide.jsonStore}</strong>
                  </div>
                </>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
                    <th className="px-3 py-2">Field Label</th>
                    <th className="px-3 py-2">JSON Key / id</th>
                    <th className="px-3 py-2">HTML Input Element</th>
                    <th className="px-3 py-2">Validation &amp; Behavior Rule</th>
                    {editable && <th className="px-2 py-2 text-right">Row</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {guide.fields.map((f, rowIdx) => (
                    <tr key={`${guide.id}-${rowIdx}`} className="align-top hover:bg-slate-50/60">
                      {editable ? (
                        <>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={f.fieldLabel}
                              onChange={(e) =>
                                updateFieldRow(guideIdx, rowIdx, { fieldLabel: e.target.value })
                              }
                              aria-label="Field Label"
                              className="w-full min-w-[120px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-900"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={f.jsonKeyOrId}
                              onChange={(e) =>
                                updateFieldRow(guideIdx, rowIdx, { jsonKeyOrId: e.target.value })
                              }
                              aria-label="JSON Key or id"
                              className="w-full min-w-[120px] rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-teal-800"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={f.htmlElement}
                              onChange={(e) =>
                                updateFieldRow(guideIdx, rowIdx, { htmlElement: e.target.value })
                              }
                              aria-label="HTML Input Element"
                              className="w-full min-w-[140px] rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-700"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={f.validationRule}
                              onChange={(e) =>
                                updateFieldRow(guideIdx, rowIdx, { validationRule: e.target.value })
                              }
                              aria-label="Validation and Behavior Rule"
                              className="w-full min-w-[200px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => removeFieldRow(guideIdx, rowIdx)}
                              aria-label="Remove field row"
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                            {f.fieldLabel}
                          </td>
                          <td className="px-3 py-2 font-mono text-teal-800">
                            <code className="rounded bg-teal-50 px-1.5 py-0.5">{f.jsonKeyOrId}</code>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700">
                            {f.htmlElement}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {f.validationRule}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editable && (
              <div className="border-t border-slate-200 bg-slate-50 px-3 py-2">
                <button
                  type="button"
                  onClick={() => addFieldRow(guideIdx)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" />
                  Add Field Row
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
