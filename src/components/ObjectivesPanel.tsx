import { useState } from 'react';
import {
  Check,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { Course, LearningObjective } from '../types';
import { getObjectivesProgress, makeSafeId } from '../lib/utils';
import { apiUrl } from '../lib/api';

interface ObjectivesPanelProps {
  course: Course;
  onUpdateObjectives: (next: LearningObjective[]) => void;
  onJumpToLesson: (lessonId: string) => void;
  onNotify: (msg: string, variant?: 'info' | 'success' | 'warn' | 'error') => void;
}

export function ObjectivesPanel({
  course,
  onUpdateObjectives,
  onJumpToLesson,
  onNotify,
}: ObjectivesPanelProps) {
  const objectives = Array.isArray(course.objectives) ? course.objectives : [];
  const progress = getObjectivesProgress(course);

  const [generating, setGenerating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formUnderstand, setFormUnderstand] = useState('');
  const [formOutcome, setFormOutcome] = useState('');
  const [formLessonId, setFormLessonId] = useState(course.lessons[0]?.id || '');

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const resp = await fetch(apiUrl('/api/course/objectives'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: course.title,
          channel: course.channel,
          description: course.description || '',
          lessons: course.lessons.map((l) => ({
            id: l.id,
            module: l.module,
            title: l.title,
            description: l.description,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !Array.isArray(data.objectives)) {
        onNotify(data.message || 'Could not generate objectives right now.', 'error');
        return;
      }
      onUpdateObjectives(data.objectives);
      onNotify(`Generated ${data.objectives.length} learning objectives.`, 'success');
    } catch {
      onNotify('Network error while generating objectives.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const resetForm = () => {
    setFormTitle('');
    setFormDesc('');
    setFormUnderstand('');
    setFormOutcome('');
    setFormLessonId(course.lessons[0]?.id || '');
    setAdding(false);
    setEditingId(null);
  };

  const handleSaveNew = () => {
    if (!formTitle.trim()) return;
    const lesson = course.lessons.find((l) => l.id === formLessonId);
    const next: LearningObjective[] = [
      ...objectives,
      {
        id: makeSafeId('obj'),
        title: formTitle.trim(),
        description: formDesc.trim(),
        understand: formUnderstand.trim(),
        outcome: formOutcome.trim(),
        module: lesson?.module || course.lessons[0]?.module || 'Module 1',
        lessonId: lesson?.id || '',
        completed: false,
      },
    ];
    onUpdateObjectives(next);
    resetForm();
  };

  const startEdit = (obj: LearningObjective) => {
    setEditingId(obj.id);
    setFormTitle(obj.title);
    setFormDesc(obj.description);
    setFormUnderstand(obj.understand);
    setFormOutcome(obj.outcome);
    setFormLessonId(obj.lessonId);
  };

  const handleSaveEdit = (id: string) => {
    if (!formTitle.trim()) return;
    const lesson = course.lessons.find((l) => l.id === formLessonId);
    const next = objectives.map((o) =>
      o.id === id
        ? {
            ...o,
            title: formTitle.trim(),
            description: formDesc.trim(),
            understand: formUnderstand.trim(),
            outcome: formOutcome.trim(),
            module: lesson?.module || o.module,
            lessonId: formLessonId,
          }
        : o
    );
    onUpdateObjectives(next);
    resetForm();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-xs mb-1 font-mono tabular-nums">
            <span className="font-semibold text-accent">
              {progress.done}/{progress.total} objectives completed
            </span>
            <span className="text-muted">{progress.pct}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
            <div className="h-full bg-accent rounded-full transition-all duration-300" style={{ width: `${progress.pct}%` }} />
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="px-3 py-1.5 rounded-xl bg-accent-soft text-accent text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{objectives.length ? 'Regenerate' : 'Generate Objectives'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setAdding(true);
            }}
            className="px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {adding && (
        <div className="rounded-2xl surface-elevated border border-theme p-3.5 flex flex-col gap-2">
          <input
            type="text"
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            placeholder="Objective title (e.g. Understand Python Functions)"
            className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs font-semibold focus-accent"
          />
          <textarea
            value={formDesc}
            onChange={(e) => setFormDesc(e.target.value)}
            rows={2}
            placeholder="Detailed explanation..."
            className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs focus-accent"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={formUnderstand}
              onChange={(e) => setFormUnderstand(e.target.value)}
              placeholder="What you should understand"
              className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs focus-accent"
            />
            <input
              type="text"
              value={formOutcome}
              onChange={(e) => setFormOutcome(e.target.value)}
              placeholder="Expected outcome"
              className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs focus-accent"
            />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <select
              value={formLessonId}
              onChange={(e) => setFormLessonId(e.target.value)}
              className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs focus-accent max-w-[240px]"
            >
              {course.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <button type="button" onClick={resetForm} className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs">
                Cancel
              </button>
              <button type="button" onClick={handleSaveNew} className="px-3 py-1.5 rounded-xl bg-accent text-xs font-semibold">
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {objectives.length === 0 && !adding ? (
        <div className="rounded-2xl surface-elevated border border-theme p-7 text-center flex flex-col items-center gap-2.5">
          <Target className="w-6 h-6 text-muted opacity-45" />
          <p className="text-xs font-semibold">Learning objectives haven’t been generated yet</p>
          <p className="text-[11px] text-muted max-w-sm leading-relaxed">
            Chapterly can build concrete learning objectives from this video’s description, chapters, and lesson outline.
          </p>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="mt-1 px-4 py-2 rounded-2xl bg-accent text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Generate Objectives</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {objectives.map((obj) => {
            const linked = course.lessons.find((l) => l.id === obj.lessonId);
            if (editingId === obj.id) {
              return (
                <div key={obj.id} className="rounded-2xl surface-elevated border border-accent/40 p-3.5 flex flex-col gap-2">
                  <input
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs font-semibold focus-accent"
                  />
                  <textarea
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    rows={2}
                    className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs focus-accent"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={formUnderstand}
                      onChange={(e) => setFormUnderstand(e.target.value)}
                      placeholder="What to understand"
                      className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs focus-accent"
                    />
                    <input
                      type="text"
                      value={formOutcome}
                      onChange={(e) => setFormOutcome(e.target.value)}
                      placeholder="Expected outcome"
                      className="px-3 py-1.5 rounded-xl surface-card border border-theme text-xs focus-accent"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button type="button" onClick={resetForm} className="p-1.5 rounded-lg surface-card border border-theme">
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(obj.id)}
                      className="px-3 py-1.5 rounded-lg bg-accent text-xs font-semibold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              );
            }
            return (
              <div
                key={obj.id}
                className={`rounded-2xl border p-4 transition ${
                  obj.completed ? 'surface-elevated/55 border-theme opacity-85' : 'surface-elevated border-theme'
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateObjectives(
                        objectives.map((x) => (x.id === obj.id ? { ...x, completed: !x.completed } : x))
                      )
                    }
                    aria-label={obj.completed ? 'Mark objective incomplete' : 'Mark objective complete'}
                    className={`mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition ${
                      obj.completed ? 'bg-accent border-transparent text-white' : 'border-theme hover:border-accent'
                    }`}
                  >
                    {obj.completed && <Check className="w-3 h-3" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className={`text-sm font-semibold ${obj.completed ? 'line-through text-muted' : ''}`}>
                        {obj.title}
                      </h4>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(obj)}
                          className="p-1 rounded-lg text-muted hover:text-primary"
                          aria-label="Edit objective"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateObjectives(objectives.filter((x) => x.id !== obj.id))}
                          className="p-1 rounded-lg text-muted hover:text-rose-500"
                          aria-label="Delete objective"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {obj.description && (
                      <p className="text-xs text-muted mt-1 leading-relaxed">{obj.description}</p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2.5 text-[11px]">
                      {obj.understand && (
                        <div className="rounded-xl surface-card border border-theme p-2.5">
                          <span className="font-semibold text-primary block mb-0.5">Understand</span>
                          <span className="text-muted leading-snug">{obj.understand}</span>
                        </div>
                      )}
                      {obj.outcome && (
                        <div className="rounded-xl surface-card border border-theme p-2.5">
                          <span className="font-semibold text-accent block mb-0.5">Expected Outcome</span>
                          <span className="text-muted leading-snug">{obj.outcome}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-2.5 text-[11px]">
                      {obj.module && <span className="text-muted">{obj.module}</span>}
                      {linked && (
                        <button
                          type="button"
                          onClick={() => onJumpToLesson(linked.id)}
                          className="font-semibold text-accent hover:underline"
                        >
                          Go to lesson: {linked.title}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
