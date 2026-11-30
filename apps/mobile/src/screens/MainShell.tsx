// The signed-in shell: floating tab bar (Figma «Tab bar») and the add sheet (M17).
// Sections that are not ported yet say so.
import { FileSpreadsheet, FileText, ListTodo, Upload, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Task, TaskInput } from '../../../web/src/types/task';
import { useGuestRecords } from '../data';
import { approveReminder } from '../reminder';
import { useLanguage } from '../i18n';
import { APP_STRINGS } from '../strings';
import { radius, useColors } from '../theme';
import { Button, Txt } from '../ui';
import { IconContracts, IconDauob, IconHome, IconInvoices, IconTasks } from '../ui/icons';
import { Contracts } from './Contracts';
import { Home } from './Home';
import { Invoices } from './Invoices';
import { TaskForm } from './TaskForm';
import { Tasks } from './Tasks';

type Section = 'home' | 'tasks' | 'contracts' | 'invoices' | 'dauob';
type Page = Section | 'notifications' | 'settings';

const TABS = [
  { id: 'home', Icon: IconHome },
  { id: 'tasks', Icon: IconTasks },
  { id: 'contracts', Icon: IconContracts },
  { id: 'invoices', Icon: IconInvoices },
  { id: 'dauob', Icon: IconDauob },
] as const;

const ADD_ITEMS = [
  { kind: 'task', Icon: ListTodo },
  { kind: 'contract', Icon: FileText },
  { kind: 'invoice', Icon: FileSpreadsheet },
  { kind: 'import', Icon: Upload },
] as const;

function AddSheet({ open, onClose, onSelect }: { open: boolean; onClose: () => void; onSelect: (kind: string) => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { t, lang } = useLanguage();
  const copy = t.business;
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)', direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
        <Pressable accessibilityLabel={t.privacyModal.closeAria} onPress={onClose} style={{ flex: 1, alignSelf: 'stretch' }} />
        <View style={{ width: '100%', maxWidth: 430, backgroundColor: colors['surface-raised'], borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, paddingHorizontal: 20, paddingBottom: insets.bottom + 34, gap: 16 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 }}>
            <Txt accessibilityRole="header" display weight="bold" size={20}>{copy.quickAddTitle}</Txt>
            <Pressable accessibilityRole="button" accessibilityLabel={t.privacyModal.closeAria} onPress={onClose} style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
              <X size={20} color={colors.ink} />
            </Pressable>
          </View>
          <View style={{ gap: 2 }}>
            {ADD_ITEMS.map(({ kind, Icon }) => {
              const item = copy.quickAddItems[kind];
              const first = kind === 'task';
              const isImport = kind === 'import';
              return (
                <View key={kind}>
                  {isImport && <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: 12, marginVertical: 6 }} />}
                  <Pressable accessibilityRole="button" onPress={() => onSelect(kind)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 18, backgroundColor: first ? colors.surface : 'transparent' }}>
                    <View style={{ width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: isImport ? colors.sidebar : first ? colors['surface-raised'] : colors.surface }}>
                      <Icon size={22} strokeWidth={1.6} color={isImport ? colors['on-dark'] : colors.ink} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt display weight="semibold" size={16}>{item.title}</Txt>
                      <Txt size={13} color="ink-muted" line={1.5}>{item.desc}</Txt>
                    </View>
                    {isImport && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.tint, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
                        <IconDauob size={14} color={colors['on-tint']} />
                        <Txt size={12} weight="medium" color="on-tint">{t.ui.nav.dauob}</Txt>
                      </View>
                    )}
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function MainShell({ onRestart }: { onRestart: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t, setLang } = useLanguage();
  const S = APP_STRINGS[lang];
  const { records, setTasks, saveContract, deleteContract, saveInvoice, deleteInvoice } = useGuestRecords();
  const [invoiceRequest, setInvoiceRequest] = useState<{ openId?: string; create?: boolean }>({});
  const [contractRequest, setContractRequest] = useState<{ openId?: string; create?: boolean }>({});
  const [fullscreen, setFullscreen] = useState(false);
  // undefined: closed · null: adding · a task: editing.
  const [form, setForm] = useState<Task | null | undefined>(undefined);
  const [undo, setUndo] = useState<{ key: number; message: string; run: () => void } | null>(null);
  const [page, setPage] = useState<Page>('home');
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ key: number; text: string } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  // Android's back button returns to Home before it leaves the app.
  useEffect(() => {
    if (Platform.OS !== 'android' || page === 'home' || fullscreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage('home');
      return true;
    });
    return () => sub.remove();
  }, [page, fullscreen]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 5000); // the guide's undo window
    return () => clearTimeout(timer);
  }, [undo]);

  const saveTask = (input: TaskInput) => {
    const now = Date.now();
    setTasks((tasks) =>
      form
        ? tasks.map((task) => (task.id === form.id ? { ...task, ...input, updatedAtMs: now } : task))
        : [{ ...input, id: `guest-${now}-${tasks.length}`, ownerId: 'guest-local-user', completed: false, createdAtMs: now, updatedAtMs: now }, ...tasks],
    );
    setForm(undefined);
  };
  const setCompleted = (id: string, completed: boolean) => setTasks((tasks) => tasks.map((task) => (task.id === id ? { ...task, completed, updatedAtMs: Date.now() } : task)));
  const toggleTask = (task: Task) => {
    setCompleted(task.id, !task.completed);
    if (!task.completed) setUndo({ key: Date.now(), message: t.taskRow.markCompletedAria(task.title), run: () => setCompleted(task.id, false) });
  };
  const deleteTask = (task: Task) => {
    setTasks((tasks) => tasks.filter((other) => other.id !== task.id));
    setUndo({ key: Date.now(), message: `${t.workspace.deletedPrefix} «${task.title}»`, run: () => setTasks((tasks) => [task, ...tasks]) });
  };

  const toast = (text: string) => setNotice({ key: Date.now(), text });
  const showSoon = () => toast(S.comingSoon);
  const offerUndo = (message: string, run: () => void) => setUndo({ key: Date.now(), message, run });
  const addTasks = (inputs: TaskInput[]) => {
    const now = Date.now();
    const created = inputs.map((input, i) => ({ ...input, id: `guest-${now}-c${i}`, ownerId: 'guest-local-user', completed: false, createdAtMs: now, updatedAtMs: now }));
    setTasks((tasks) => [...created, ...tasks]);
    return () => setTasks((tasks) => tasks.filter((task) => !created.some((c) => c.id === task.id)));
  };
  const openInvoice = (request: { openId?: string; create?: boolean }) => {
    setInvoiceRequest(request);
    setPage('invoices');
  };
  const openContract = (id: string) => {
    setContractRequest({ openId: id });
    setPage('contracts');
  };
  const barBottom = Math.max(24, insets.bottom + 8);

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      {page === 'contracts' ? (
        records && (
          <Contracts
            records={records}
            saveContract={saveContract}
            deleteContract={deleteContract}
            addTasks={addTasks}
            toast={toast}
            offerUndo={offerUndo}
            onSoon={showSoon}
            onOpenInvoice={(id) => openInvoice({ openId: id })}
            openId={contractRequest.openId}
            createRequest={contractRequest.create}
            onRequestHandled={() => setContractRequest({})}
            onFullscreen={setFullscreen}
            tabBarSpace={barBottom + 96}
          />
        )
      ) : page === 'invoices' ? (
        records && (
          <Invoices
            records={records}
            saveInvoice={saveInvoice}
            deleteInvoice={deleteInvoice}
            addTasks={addTasks}
            toast={toast}
            offerUndo={offerUndo}
            openId={invoiceRequest.openId}
            createRequest={invoiceRequest.create}
            onRequestHandled={() => setInvoiceRequest({})}
            onOpenContract={openContract}
            onFullscreen={setFullscreen}
            tabBarSpace={barBottom + 96}
          />
        )
      ) : (
      <ScrollView
        key={page}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: barBottom + 96 }}
        keyboardShouldPersistTaps="handled"
      >
        {page === 'home' ? (
          records && (
            <Home
              records={records}
              initial={Array.from(t.header.guestName)[0] ?? ''}
              onAdd={() => setAdding(true)}
              onNotifications={() => setPage('notifications')}
              onAccount={() => setPage('settings')}
              onSoon={showSoon}
              onOpenContract={openContract}
              onOpenInvoice={(id) => openInvoice({ openId: id })}
              onOpenInvoices={() => setPage('invoices')}
              onApproveReminder={(invoice, mail) => approveReminder(invoice, mail, { t, saveInvoice, addTasks, offerUndo })}
            />
          )
        ) : page === 'tasks' ? (
          records && <Tasks tasks={records.tasks} onNew={() => setForm(null)} onEdit={setForm} onToggle={toggleTask} onDelete={deleteTask} onSoon={showSoon} />
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
            <Txt display weight="bold" size={24} center>{page === 'notifications' ? t.ui.topBar.notifications : t.ui.nav[page]}</Txt>
            <Txt center color="ink-muted">{S.comingSoon}</Txt>
            {page === 'settings' && (
              <>
                <Button label={lang === 'ar' ? 'English' : 'العربية'} onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} />
                <Button variant="ghost" label={S.restart} onPress={onRestart} />
              </>
            )}
          </View>
        )}
      </ScrollView>
      )}

      {notice && (
        <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 20, right: 20, bottom: barBottom + 80, backgroundColor: colors.tint, borderRadius: 14, padding: 14 }}>
          <Txt size={13} color="on-tint" center>{notice.text}</Txt>
        </View>
      )}

      {undo && (
        <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 20, right: 20, bottom: barBottom + 80, backgroundColor: colors['surface-raised'], borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Txt size={13} numberOfLines={1} style={{ flex: 1 }}>{undo.message}</Txt>
          <Pressable accessibilityRole="button" onPress={() => { undo.run(); setUndo(null); }} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Txt size={13} weight="semibold" color="brand-text">{t.workspace.undo}</Txt>
          </Pressable>
        </View>
      )}

      {!fullscreen && (
      <View
        accessibilityRole="tablist"
        accessibilityLabel={t.ui.nav.ariaLabel}
        style={{ position: 'absolute', left: 20, right: 20, bottom: barBottom, height: 68, borderRadius: radius.pill, backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10 }}
      >
        {TABS.map(({ id, Icon }) => {
          const active = page === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              aria-selected={active}
              accessibilityLabel={t.ui.nav[id]}
              onPress={() => setPage(id)}
              style={{ width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? colors.brand : 'transparent' }}
            >
              <Icon color={active ? colors['on-brand'] : colors['on-dark-muted']} />
            </Pressable>
          );
        })}
      </View>
      )}

      <AddSheet
        open={adding}
        onClose={() => setAdding(false)}
        onSelect={(kind) => {
          setAdding(false);
          if (kind === 'task') setForm(null);
          else if (kind === 'contract') {
            setContractRequest({ create: true });
            setPage('contracts');
          } else if (kind === 'invoice') openInvoice({ create: true });
          else showSoon();
        }}
      />
      {form !== undefined && records && <TaskForm task={form} records={records} onSave={saveTask} onClose={() => setForm(undefined)} />}
    </View>
  );
}
