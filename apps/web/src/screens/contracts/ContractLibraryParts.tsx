// Saved clauses and templates inside the contract form. No Figma frame yet: built from the form's own
// sections, chips and confirm dialog.
import { Bookmark, BookmarkCheck, X } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useLanguage } from '../../context/LanguageContext';
import { Button, Chip, TextField } from '../../ui';
import {
  applyTemplate,
  hasTemplateContent,
  isClauseSaved,
  LIBRARY_LIMITS,
  removeClause,
  removeTemplate,
  saveClause,
  saveTemplate,
  type ClauseBody,
  type ContractLibrary,
  type SavedTemplate,
} from '../../utils/contractLibrary';
import type { ContractFormState } from './contractFormModel';

interface LibraryProps {
  library: ContractLibrary;
  save: (next: ContractLibrary) => boolean;
}

const libraryId = () => `lib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

function SavedChip({ label, addLabel, removeLabel, onAdd, onRemove }: { label: string; addLabel: string; removeLabel: string; onAdd: () => void; onRemove: () => void }) {
  return (
    <span className="inline-flex max-w-full items-center">
      <Chip onClick={onAdd} aria-label={addLabel}>
        <span className="max-w-[220px] truncate" dir="auto">{label}</span>
      </Chip>
      <button type="button" onClick={onRemove} aria-label={removeLabel} className="daab-focus-ring flex size-[44px] items-center justify-center rounded-pill text-ink-muted hover:text-danger">
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  );
}

function RemoveDialog({ name, onConfirm, onCancel }: { name: string | null; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useLanguage();
  const L = t.contractForm.library;
  return (
    <ConfirmDialog
      open={name !== null}
      title={L.removeTitle}
      body={L.removeBody(name ?? '')}
      confirmLabel={L.removeConfirm}
      cancelLabel={L.keep}
      closeAriaLabel={L.keep}
      destructive
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

export function SavedTemplates({ library, save, form, newId, onApply }: LibraryProps & { form: ContractFormState; newId: (prefix: string) => string; onApply: (patch: Partial<ContractFormState>) => void }) {
  const { t } = useLanguage();
  const L = t.contractForm.library;
  const [replacing, setReplacing] = useState<SavedTemplate | null>(null);
  const [removing, setRemoving] = useState<SavedTemplate | null>(null);
  const [note, setNote] = useState('');
  const apply = (template: SavedTemplate) => {
    onApply(applyTemplate(form, template, newId));
    setNote(L.applied(template.name));
    setReplacing(null);
  };

  if (library.templates.length === 0) return null;
  return (
    <section aria-labelledby="contract-templates-title" className="flex flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <h2 id="contract-templates-title" className="font-display text-[20px] font-semibold text-ink">{L.templatesTitle}</h2>
      <p className="font-body text-[13px] leading-[1.7] text-ink-muted">{L.templatesHint}</p>
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        {library.templates.map((template) => (
          <SavedChip
            key={template.id}
            label={template.name}
            addLabel={L.use(template.name)}
            removeLabel={L.remove(template.name)}
            onAdd={() => (hasTemplateContent(form) ? setReplacing(template) : apply(template))}
            onRemove={() => setRemoving(template)}
          />
        ))}
      </div>
      <p role="status" className="font-body text-[13px] text-success empty:hidden">{note}</p>
      <ConfirmDialog
        open={replacing !== null}
        title={L.replaceTitle}
        body={L.replaceBody(replacing?.name ?? '')}
        confirmLabel={L.replaceConfirm}
        cancelLabel={L.keep}
        closeAriaLabel={L.keep}
        onConfirm={() => replacing && apply(replacing)}
        onCancel={() => setReplacing(null)}
      />
      <RemoveDialog
        name={removing?.name ?? null}
        onConfirm={() => {
          if (removing) save(removeTemplate(library, removing.id));
          setRemoving(null);
          setNote('');
        }}
        onCancel={() => setRemoving(null)}
      />
    </section>
  );
}

export function SavedClauses({ library, save, onAdd }: LibraryProps & { onAdd: (clause: ClauseBody) => void }) {
  const { t } = useLanguage();
  const L = t.contractForm.library;
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);

  if (library.clauses.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-[var(--space-2)]">
      <span className="font-body text-[13px] text-ink-muted">{L.savedClauses}</span>
      {library.clauses.map(({ id, title, content, clauseType }) => (
        <SavedChip
          key={id}
          label={title}
          addLabel={L.use(title)}
          removeLabel={L.remove(title)}
          onAdd={() => onAdd({ title, content, clauseType })}
          onRemove={() => setRemoving({ id, title })}
        />
      ))}
      <RemoveDialog
        name={removing?.title ?? null}
        onConfirm={() => {
          if (removing) save(removeClause(library, removing.id));
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}

export function SaveClauseButton({ library, save, clause }: LibraryProps & { clause: ClauseBody }) {
  const { t } = useLanguage();
  const L = t.contractForm.library;
  const [problem, setProblem] = useState('');
  const saved = isClauseSaved(library, clause);
  const Icon = saved ? BookmarkCheck : Bookmark;
  const label = saved ? L.clauseSaved(clause.title) : L.saveClause(clause.title);
  return (
    <>
      <button
        type="button"
        disabled={saved || !clause.title.trim() || !clause.content.trim()}
        aria-label={label}
        title={label}
        onClick={() => {
          const next = saveClause(library, clause, libraryId());
          setProblem(!next ? L.clausesFull(LIBRARY_LIMITS.clauses) : save(next) ? '' : L.failed);
        }}
        className={`daab-focus-ring flex size-[44px] items-center justify-center rounded-field ${saved ? 'text-success' : 'text-ink-muted hover:text-ink disabled:opacity-30'}`}
      >
        <Icon size={16} aria-hidden="true" />
      </button>
      {problem && <span role="alert" className="font-body text-[12px] text-danger">{problem}</span>}
    </>
  );
}

export function SaveTemplate({ library, save, form }: LibraryProps & { form: ContractFormState }) {
  const { t } = useLanguage();
  const L = t.contractForm.library;
  const [name, setName] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = () => {
    const next = saveTemplate(library, name, form, libraryId());
    if (!next) return setNote({ ok: false, text: L.templatesFull(LIBRARY_LIMITS.templates) });
    if (!save(next)) return setNote({ ok: false, text: L.failed });
    setNote({ ok: true, text: L.templateSaved(name.trim()) });
    setName('');
  };
  return (
    <section aria-labelledby="contract-save-template-title" className="flex flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <h2 id="contract-save-template-title" className="font-display text-[20px] font-semibold text-ink">{L.saveTitle}</h2>
      <p className="font-body text-[13px] leading-[1.7] text-ink-muted">{L.saveHint}</p>
      <form
        className="flex flex-col gap-[var(--space-3)] min-[600px]:flex-row min-[600px]:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) submit();
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField label={L.nameLabel} value={name} maxLength={LIBRARY_LIMITS.name} onChange={(e) => setName(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary" disabled={!name.trim()}>{L.saveAction}</Button>
      </form>
      {note && <p role={note.ok ? 'status' : 'alert'} className={`font-body text-[13px] ${note.ok ? 'text-success' : 'text-danger'}`}>{note.text}</p>}
    </section>
  );
}
