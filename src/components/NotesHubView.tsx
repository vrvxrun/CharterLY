import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Download,
  Heading2,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Plus,
  Redo2,
  Search,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import { Course, RichNoteDoc } from '../types';
import {
  buildWorkspaceMarkdown,
  downloadTextFile,
  formatRelativeTime,
  getLocalDateKey,
  htmlToPlainText,
  makeSafeId,
  sanitizeNoteHtml,
} from '../lib/utils';

interface NotesHubViewProps {
  courses: Course[];
  richNotes: RichNoteDoc[];
  onCreateNote: (note: RichNoteDoc) => void;
  onUpdateNote: (note: RichNoteDoc) => void;
  onDeleteNote: (noteId: string) => void;
  onJumpToCourse: (courseId: string, lessonId?: string, sec?: number | null) => void;
}

export function NotesHubView({
  courses,
  richNotes,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onJumpToCourse,
}: NotesHubViewProps) {
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string>(richNotes[0]?.id || '');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const editorRef = useRef<HTMLDivElement>(null);
  const loadedIdRef = useRef<string>('');
  const saveTimerRef = useRef<number | null>(null);

  const sortedNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...richNotes]
      .filter((n) => {
        if (courseFilter !== 'all' && n.courseId !== courseFilter) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          htmlToPlainText(n.html).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [richNotes, search, courseFilter]);

  const activeNote = useMemo(
    () => richNotes.find((n) => n.id === selectedId) || sortedNotes[0] || null,
    [richNotes, selectedId, sortedNotes]
  );

  // Sync editor DOM strictly when switching to a DIFFERENT note (never fighting the cursor while typing)
  useEffect(() => {
    if (!activeNote) {
      loadedIdRef.current = '';
      if (editorRef.current) editorRef.current.innerHTML = '';
      return;
    }
    if (activeNote.id !== selectedId) setSelectedId(activeNote.id);
    if (editorRef.current && loadedIdRef.current !== activeNote.id) {
      editorRef.current.innerHTML = sanitizeNoteHtml(activeNote.html);
      loadedIdRef.current = activeNote.id;
    }
  }, [activeNote, selectedId]);

  const commitHtml = (nextHtml: string, immediate = false) => {
    if (!activeNote) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const run = () => {
      onUpdateNote({
        ...activeNote,
        html: sanitizeNoteHtml(nextHtml),
        updatedAt: Date.now(),
      });
      setSaveState('saved');
    };
    if (immediate) run();
    else saveTimerRef.current = window.setTimeout(run, 400);
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleNewNote = () => {
    const now = Date.now();
    const note: RichNoteDoc = {
      id: makeSafeId('rn'),
      title: 'Untitled Note',
      html: '',
      courseId: courseFilter !== 'all' ? courseFilter : '',
      lessonId: '',
      timestampSec: null,
      createdAt: now,
      updatedAt: now,
    };
    onCreateNote(note);
    setSelectedId(note.id);
    setTimeout(() => {
      editorRef.current?.focus();
    }, 30);
  };

  const execCmd = (cmd: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    try {
      document.execCommand(cmd, false, value);
      commitHtml(editorRef.current.innerHTML, true);
    } catch {
      // ignore unsupported command
    }
  };

  const linkedCourse = activeNote ? courses.find((c) => c.id === activeNote.courseId) || null : null;

  return (
    <main className="page-enter flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 flex flex-col">
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[calc(100vh-120px)]">
        {/* Left Panel: Notes List */}
        <aside className="lg:col-span-4 xl:col-span-3 rounded-3xl surface-card border p-3.5 flex flex-col gap-3 min-h-[260px]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-tight">Notes</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `chapterly-notes-${getLocalDateKey()}.md`,
                    buildWorkspaceMarkdown(courses, richNotes),
                    'text/markdown'
                  )
                }
                className="p-1.5 rounded-xl surface-elevated border border-theme text-muted hover:text-primary"
                title="Export all notes"
                aria-label="Export all notes"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNewNote}
                className="px-3 py-1.5 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs focus-accent"
            />
          </div>

          {courses.length > 0 && (
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              aria-label="Filter notes by course"
              className="w-full px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs focus-accent"
            >
              <option value="all">All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}

          <div className="flex-1 overflow-y-auto flex flex-col gap-1.5 pr-0.5 max-h-[540px]">
            {sortedNotes.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted px-3">
                No notes yet. Click <strong>New</strong> to open a fresh page.
              </div>
            ) : (
              sortedNotes.map((n) => {
                const selected = activeNote?.id === n.id;
                const snippet = htmlToPlainText(n.html).slice(0, 72) || 'Empty note';
                return (
                  <div
                    key={n.id}
                    className={`group rounded-2xl p-3 border transition flex items-start gap-2 ${
                      selected
                        ? 'bg-accent-soft border-accent/25'
                        : 'surface-elevated/60 border-theme hover:border-accent/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(n.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="text-xs font-semibold truncate">{n.title || 'Untitled Note'}</div>
                      <p className="text-[11px] text-muted truncate mt-0.5">{snippet}</p>
                      <span className="text-[10px] text-muted mt-1 block">
                        {formatRelativeTime(n.updatedAt)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(n.id)}
                      className="p-1 rounded-lg text-muted opacity-0 group-hover:opacity-100 hover:text-rose-500 transition shrink-0"
                      title="Delete note"
                      aria-label="Delete note"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Workspace: Open Desktop Notepad */}
        <section className="lg:col-span-8 xl:col-span-9 rounded-3xl surface-card border flex flex-col overflow-hidden">
          {!activeNote ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-3">
              <h3 className="text-lg font-semibold">Open Notepad Workspace</h3>
              <p className="text-xs text-muted max-w-sm leading-relaxed">
                Capture structured study notes with bold, italics, highlights, headings, and lists — automatically saved and linked to your courses.
              </p>
              <button
                type="button"
                onClick={handleNewNote}
                className="mt-2 px-5 py-2.5 rounded-2xl bg-accent text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Create Your First Note</span>
              </button>
            </div>
          ) : (
            <>
              {/* Minimal Formatting Toolbar */}
              <div className="px-4 sm:px-6 py-2.5 border-b border-theme flex flex-wrap items-center justify-between gap-2 surface-elevated/40">
                <div className="flex items-center flex-wrap gap-0.5">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('bold')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Bold"
                    aria-label="Bold"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('italic')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Italic"
                    aria-label="Italic"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('underline')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Underline"
                    aria-label="Underline"
                  >
                    <Underline className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const sel = window.getSelection();
                      if (!sel || sel.isCollapsed) return;
                      const range = sel.getRangeAt(0);
                      const mark = document.createElement('mark');
                      try {
                        range.surroundContents(mark);
                        if (editorRef.current) commitHtml(editorRef.current.innerHTML, true);
                      } catch {
                        execCmd('hiliteColor', 'rgba(250, 204, 21, 0.35)');
                      }
                    }}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Highlight"
                    aria-label="Highlight"
                  >
                    <Highlighter className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-px h-4 bg-black/10 dark:bg-white/10 mx-1" />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('formatBlock', '<h2>')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Heading"
                    aria-label="Heading"
                  >
                    <Heading2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('insertUnorderedList')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Bullet list"
                    aria-label="Bullet list"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('insertOrderedList')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Numbered list"
                    aria-label="Numbered list"
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-px h-4 bg-black/10 dark:bg-white/10 mx-1" />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('undo')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Undo"
                    aria-label="Undo"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => execCmd('redo')}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    title="Redo"
                    aria-label="Redo"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-muted">
                  <span>{saveState === 'saving' ? 'Saving...' : 'Saved'}</span>
                  <span>·</span>
                  <span>Edited {formatRelativeTime(activeNote.updatedAt)}</span>
                </div>
              </div>

              {/* Spacious Writing Area */}
              <div className="flex-1 overflow-y-auto px-6 sm:px-10 py-6 flex flex-col gap-4">
                <input
                  type="text"
                  value={activeNote.title}
                  onChange={(e) =>
                    onUpdateNote({
                      ...activeNote,
                      title: e.target.value,
                      updatedAt: Date.now(),
                    })
                  }
                  placeholder="Note title..."
                  className="text-2xl sm:text-3xl font-bold tracking-tight bg-transparent focus:outline-none w-full"
                />

                {/* Optional Course / Lesson association */}
                <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-theme">
                  <select
                    value={activeNote.courseId}
                    onChange={(e) =>
                      onUpdateNote({
                        ...activeNote,
                        courseId: e.target.value,
                        lessonId: '',
                        updatedAt: Date.now(),
                      })
                    }
                    className="px-3 py-1 rounded-full surface-elevated border border-theme text-[11px] font-medium focus-accent"
                  >
                    <option value="">No course linked</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  {linkedCourse && (
                    <>
                      <select
                        value={activeNote.lessonId}
                        onChange={(e) =>
                          onUpdateNote({
                            ...activeNote,
                            lessonId: e.target.value,
                            updatedAt: Date.now(),
                          })
                        }
                        className="px-3 py-1 rounded-full surface-elevated border border-theme text-[11px] font-medium focus-accent max-w-[220px]"
                      >
                        <option value="">Entire course</option>
                        {linkedCourse.lessons.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          onJumpToCourse(linkedCourse.id, activeNote.lessonId || undefined, activeNote.timestampSec)
                        }
                        className="text-[11px] font-semibold text-accent hover:underline"
                      >
                        Open course
                      </button>
                    </>
                  )}
                </div>

                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  data-placeholder="Start writing your notes..."
                  onInput={(e) => commitHtml((e.currentTarget as HTMLDivElement).innerHTML)}
                  onBlur={(e) => commitHtml((e.currentTarget as HTMLDivElement).innerHTML, true)}
                  className="notepad-editor text-[15px] flex-1"
                />
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
