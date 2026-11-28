// Settings (Figma «10 — الإعدادات», phone «M12 — الإعدادات»). Desktop: section nav beside the cards.
// Phone: a grouped list (M12); each row opens that section's card on its own.
// Only controls that work are interactive. Notifications and integrations have no backend yet, so they
// are listed as "not available yet" instead of showing toggles or connect buttons that do nothing.
import { ChevronRight, LogOut, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PrivacyPolicyModal } from '../../components/PrivacyPolicyModal';
import { TermsModal } from '../../components/TermsModal';
import { useFirebase } from '../../context/FirebaseContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useTheme, type ThemePreference } from '../../context/ThemeContext';
import { clearGuestBusinessStorage } from '../../hooks/useBusinessRecords';
import { useOnboardingProfile, type BusinessType, type TeamSize } from '../../hooks/useOnboardingProfile';
import { GUEST_TASKS_CLEARED_EVENT, GUEST_TASKS_STORAGE_KEY } from '../../hooks/useTasks';
import { Button, Chip, IconBack, Switch, TextField } from '../../ui';
import { LimitsCard } from '../dauob/LimitsCard';
import {
  SETTINGS_SECTIONS,
  activeLimitCount,
  draftChanges,
  draftFrom,
  initialOf,
  isDraftDirty,
  type SettingsDraft,
  type SettingsSection,
} from './settingsModel';

export interface SettingsScreenProps {
  /** 'guest' or the Firebase uid; keys the business details and Dauob's limits. */
  ownerKey: string | null;
  /** Section to open (and scroll to) when the page is shown, e.g. 'security' from the account menu. */
  initialSection?: { section: SettingsSection; key: number } | null;
  onBack: () => void;
}

const BUSINESS_TYPES: BusinessType[] = ['design', 'consulting', 'tech', 'ecommerce', 'services', 'other'];
const TEAM_SIZES: TeamSize[] = ['solo', 'small', 'medium', 'large'];
// Figma order, start to end: light, dark, automatic.
const THEMES: ThemePreference[] = ['light', 'dark', 'system'];
const INTEGRATIONS = [
  { id: 'gmail', glyph: 'G' },
  { id: 'calendar', glyph: '31' },
  { id: 'whatsapp', glyph: 'W' },
  { id: 'zatca', glyph: 'Z' },
] as const;
const NOTIFICATIONS = ['morning', 'approvals', 'payments', 'monthly'] as const;

const sectionId = (s: SettingsSection) => `settings-${s}`;

export function SettingsScreen({ ownerKey, initialSection, onBack }: SettingsScreenProps) {
  const { lang, setLang, t } = useLanguage();
  const S = t.settings;
  const { theme, setTheme } = useTheme();
  const prefs = usePreferences();
  const { user, isGuest, signOutUser, updateDisplayName, deleteAccountAndData } = useFirebase();
  const guest = isGuest && !user;
  const { profile, save: saveProfile } = useOnboardingProfile(ownerKey);

  const saved = useMemo(() => draftFrom(user?.displayName, profile), [user?.displayName, profile]);
  const [draft, setDraft] = useState<SettingsDraft>(saved);
  useEffect(() => setDraft(saved), [saved]);
  const dirty = isDraftDirty(draft, saved);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // Phone (M12): null shows the grouped list, otherwise that section on its own.
  const [phoneSection, setPhoneSection] = useState<SettingsSection | null>(null);
  const [activeSection, setActiveSection] = useState<SettingsSection>('account');
  const [policyOpen, setPolicyOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [confirm, setConfirm] = useState<'delete' | 'clear' | 'exitGuest' | null>(null);
  const [deleting, setDeleting] = useState(false);

  const displayName = guest ? t.header.guestName : user?.displayName || user?.email || t.header.accountFallback;
  const email = user?.email ?? '';

  const openSection = (section: SettingsSection) => {
    setActiveSection(section);
    const phone = window.matchMedia?.('(max-width: 599px)').matches;
    if (phone) {
      setPhoneSection(section);
      window.scrollTo({ top: 0 });
      return;
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(sectionId(section))?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  };

  // Opened at a given section (account menu → Privacy & security).
  useEffect(() => {
    if (initialSection) openSection(initialSection.section);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSection?.key]);

  // Section nav follows the scroll: the topmost card in the upper part of the viewport is active.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveSection(visible.target.getAttribute('data-section') as SettingsSection);
      },
      { rootMargin: '0px 0px -60% 0px' },
    );
    SETTINGS_SECTIONS.forEach((s) => {
      const el = document.getElementById(sectionId(s));
      if (el) observer.observe(el);
    });
    // The last cards can't reach the top of the viewport: at the bottom of the page the last section is active.
    const onScroll = () => {
      const doc = document.documentElement;
      if (window.innerHeight + window.scrollY >= doc.scrollHeight - 4) setActiveSection(SETTINGS_SECTIONS[SETTINGS_SECTIONS.length - 1]);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const handleSave = async () => {
    const changes = draftChanges(draft, saved);
    setSaving(true);
    setNotice(null);
    if (changes.business) {
      saveProfile({ ...profile, businessName: draft.businessName.trim(), businessType: draft.businessType, teamSize: draft.teamSize });
    }
    const nameOk = changes.name && !guest ? await updateDisplayName(draft.displayName) : true;
    setSaving(false);
    setNotice(nameOk ? { tone: 'ok', text: S.saved } : { tone: 'error', text: S.saveFailed });
  };

  const handleCancel = () => {
    setDraft(saved);
    setNotice(null);
  };

  const clearGuestData = () => {
    try {
      window.localStorage.removeItem(GUEST_TASKS_STORAGE_KEY);
    } catch {
      // Storage unavailable: nothing to clear.
    }
    clearGuestBusinessStorage();
    window.dispatchEvent(new Event(GUEST_TASKS_CLEARED_EVENT));
    setConfirm(null);
    setNotice({ tone: 'ok', text: t.privacyModal.clearedGuestDataMsg });
  };

  const deleteAccount = async () => {
    setConfirm(null);
    setDeleting(true);
    setNotice(null);
    const result = await deleteAccountAndData();
    setDeleting(false);
    if (!result.ok && result.error) setNotice({ tone: 'error', text: result.error });
  };

  const signOut = () => (guest ? setConfirm('exitGuest') : void signOutUser());

  // Each card is shown on phones only when its section is open (M12 list → section).
  const card = (section: SettingsSection, children: ReactNode, extra = '') => (
    <section
      id={sectionId(section)}
      data-section={section}
      aria-labelledby={`${sectionId(section)}-title`}
      className={`scroll-mt-[var(--space-6)] rounded-card bg-surface-raised p-[var(--space-5)] min-[600px]:p-[var(--space-6)] ${phoneSection === section ? '' : 'max-[599px]:hidden'} ${extra}`}
    >
      {children}
    </section>
  );

  const cardHeader = (section: SettingsSection, subtitle: string) => (
    <div className="flex flex-col gap-[var(--space-1)] pb-[var(--space-2)]">
      <h2 id={`${sectionId(section)}-title`} className="font-display text-[18px] font-semibold leading-tight text-ink">
        {S.sections[section]}
      </h2>
      <p className="font-body text-[13px] text-ink-muted">{subtitle}</p>
    </div>
  );

  const actions = (
    <div className="flex flex-wrap items-center gap-[var(--space-2)]">
      <Button onClick={() => void handleSave()} disabled={!dirty || saving}>
        {saving ? S.saving : S.save}
      </Button>
      <button
        type="button"
        onClick={handleCancel}
        disabled={!dirty || saving}
        className="daab-focus-ring min-h-[var(--size-control)] rounded-pill px-[var(--space-5)] font-body text-[length:var(--text-size-body)] font-medium text-ink disabled:cursor-not-allowed disabled:text-ink-muted"
      >
        {S.cancel}
      </button>
    </div>
  );

  const typeLabel = (type: BusinessType | null) => (type ? t.onboarding.business.types[type].title : S.business.notSet);

  return (
    <div className="flex flex-col gap-[var(--space-4)] min-[600px]:gap-[var(--space-6)]">
      {/* Header. Phone: back + large title (M12). From 600px: title and subtitle with save / cancel (10). */}
      <header className="flex flex-col gap-[var(--space-4)] min-[600px]:flex-row min-[600px]:flex-wrap min-[600px]:items-end min-[600px]:justify-between">
        <button
          type="button"
          onClick={() => (phoneSection ? setPhoneSection(null) : onBack())}
          aria-label={S.back}
          title={S.back}
          className="daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center self-start rounded-pill bg-surface-raised text-ink min-[600px]:hidden"
        >
          <IconBack size={22} />
        </button>
        <div className="flex min-w-0 flex-col gap-[6px]">
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[32px]">
            <span className={phoneSection ? 'min-[600px]:hidden' : 'hidden'}>{phoneSection ? S.sections[phoneSection] : ''}</span>
            <span className={phoneSection ? 'max-[599px]:hidden' : ''}>{S.title}</span>
          </h1>
          <p className="font-body text-[15px] text-ink-muted max-[599px]:hidden">{S.subtitle}</p>
        </div>
        <div className="max-[599px]:hidden">{actions}</div>
      </header>

      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-field px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] font-medium ${
            notice.tone === 'error' ? 'bg-danger-bg text-danger' : 'bg-success-bg text-success'
          }`}
        >
          {notice.text}
        </p>
      )}

      {/* Phone list (M12). */}
      {!phoneSection && (
        <PhoneList
          displayName={displayName}
          subtitle={guest ? S.account.guestRole : email}
          initial={initialOf(guest ? '' : displayName)}
          photoUrl={user?.photoURL ?? null}
          rows={{
            business: typeLabel(profile.businessType),
            theme: t.theme[theme],
            language: S.preferences.languageNames[lang],
            calendar: prefs.calendarType === 'hijri' ? S.preferences.hijri : S.preferences.gregorian,
            limits: S.phone.limitsValue(activeLimitCount(profile)),
          }}
          onOpen={openSection}
          onSignOut={signOut}
          signOutLabel={guest ? S.security.exitGuest : S.security.signOut}
        />
      )}

      <div className="flex items-start gap-[var(--space-6)]">
        {/* Section nav (Figma «Section nav»), from 900px. */}
        <nav aria-label={S.sectionsLabel} className="sticky top-[var(--space-6)] w-[260px] shrink-0 rounded-card bg-surface-raised p-[var(--space-3)] max-[899px]:hidden">
          <ul className="flex flex-col gap-[var(--space-1)]">
            {SETTINGS_SECTIONS.map((s) => (
              <li key={s}>
                <a
                  href={`#${sectionId(s)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    openSection(s);
                  }}
                  aria-current={activeSection === s ? 'true' : undefined}
                  className={`daab-focus-ring flex min-h-[var(--size-control)] items-center rounded-[14px] px-[14px] font-body text-[14px] font-medium transition-colors motion-reduce:transition-none ${
                    activeSection === s ? 'bg-tint text-on-tint' : 'text-ink hover:bg-surface'
                  }`}
                >
                  {S.sections[s]}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-4)]">
          {/* Account (Figma «Profile»). */}
          {card(
            'account',
            <div className="flex flex-col gap-[var(--space-5)]">
              <h2 id={`${sectionId('account')}-title`} className="sr-only">{S.sections.account}</h2>
              <div className="flex items-center gap-[var(--space-4)]">
                <Avatar initial={initialOf(guest ? '' : displayName)} photoUrl={user?.photoURL ?? null} size={64} />
                <div className="min-w-0">
                  <p className="truncate font-display text-[18px] font-semibold text-ink">{displayName}</p>
                  <p className="font-body text-[13px] text-ink-muted">{guest ? S.account.guestRole : S.account.ownerRole}</p>
                </div>
              </div>
              {guest ? (
                <p className="font-body text-[14px] text-ink-muted">{S.account.guestHint}</p>
              ) : (
                <div className="grid grid-cols-1 gap-[var(--space-4)] min-[900px]:grid-cols-2">
                  <TextField
                    label={S.account.nameLabel}
                    value={draft.displayName}
                    onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                    autoComplete="name"
                    maxLength={80}
                  />
                  <TextField label={S.account.emailLabel} value={email} readOnly ltrValue />
                </div>
              )}
            </div>,
          )}

          {/* Business: the onboarding answers (08a), editable here. */}
          {card(
            'business',
            <div className="flex flex-col gap-[var(--space-4)]">
              {cardHeader('business', S.business.subtitle)}
              <TextField
                label={S.business.nameLabel}
                value={draft.businessName}
                onChange={(e) => setDraft({ ...draft, businessName: e.target.value })}
                placeholder={t.onboarding.business.namePlaceholder}
                maxLength={80}
              />
              <fieldset className="flex flex-col gap-[var(--space-2)]">
                <legend className="pb-[var(--space-2)] font-body text-[length:var(--text-size-label)] font-medium text-ink">{S.business.typeLabel}</legend>
                <div className="flex flex-wrap gap-[var(--space-2)]">
                  {BUSINESS_TYPES.map((type) => (
                    <Chip key={type} selected={draft.businessType === type} onClick={() => setDraft({ ...draft, businessType: type })}>
                      {t.onboarding.business.types[type].title}
                    </Chip>
                  ))}
                </div>
              </fieldset>
              <fieldset className="flex flex-col gap-[var(--space-2)]">
                <legend className="pb-[var(--space-2)] font-body text-[length:var(--text-size-label)] font-medium text-ink">{S.business.teamLabel}</legend>
                <div className="flex flex-wrap gap-[var(--space-2)]">
                  {TEAM_SIZES.map((size) => (
                    <Chip key={size} selected={draft.teamSize === size} onClick={() => setDraft({ ...draft, teamSize: size })}>
                      <bdi>{t.onboarding.business.teamSizes[size]}</bdi>
                    </Chip>
                  ))}
                </div>
              </fieldset>
              <p className="font-body text-[12px] text-ink-muted">{S.business.deviceNote}</p>
            </div>,
          )}

          {/* Save / cancel for the two cards above, on phones. */}
          {(phoneSection === 'account' || phoneSection === 'business') && <div className="min-[600px]:hidden">{actions}</div>}

          {/* Preferences. */}
          {card(
            'preferences',
            <div className="flex flex-col">
              {cardHeader('preferences', S.preferences.subtitle)}
              <PrefRow title={S.preferences.theme} hint={S.preferences.themeHint}>
                <Segmented label={S.preferences.theme} value={theme} options={THEMES.map((v) => ({ value: v, label: t.theme[v] }))} onChange={setTheme} />
              </PrefRow>
              <PrefRow title={S.preferences.language}>
                <Segmented
                  label={S.preferences.language}
                  value={lang}
                  options={[
                    { value: 'ar', label: S.preferences.languageNames.ar, lang: 'ar' },
                    { value: 'en', label: S.preferences.languageNames.en, lang: 'en' },
                  ]}
                  onChange={setLang}
                />
              </PrefRow>
              <PrefRow title={S.preferences.calendar}>
                <Segmented
                  label={S.preferences.calendar}
                  value={prefs.calendarType}
                  options={[
                    { value: 'gregorian', label: S.preferences.gregorian },
                    { value: 'hijri', label: S.preferences.hijri },
                  ]}
                  onChange={prefs.setCalendarType}
                />
              </PrefRow>
              <PrefRow title={S.preferences.clock} hint={S.preferences.clockHint}>
                <Segmented
                  label={S.preferences.clock}
                  value={prefs.clockFormat}
                  options={[
                    { value: '12h', label: S.preferences.format12h },
                    { value: '24h', label: S.preferences.format24h },
                  ]}
                  onChange={prefs.setClockFormat}
                />
              </PrefRow>
              <PrefRow title={S.preferences.showClock} id="pref-clock">
                <Switch checked={prefs.showClock} onChange={prefs.setShowClock} aria-labelledby="pref-clock" />
              </PrefRow>
              <PrefRow title={S.preferences.showSeconds} id="pref-seconds" last>
                <Switch checked={prefs.showSeconds} onChange={prefs.setShowSeconds} aria-labelledby="pref-seconds" />
              </PrefRow>
            </div>,
          )}

          {/* Dauob: the same Limits card as the Dauob page. */}
          <div
            id={sectionId('dauob')}
            data-section="dauob"
            className={`scroll-mt-[var(--space-6)] ${phoneSection === 'dauob' ? '' : 'max-[599px]:hidden'}`}
          >
            <LimitsCard ownerKey={ownerKey} />
          </div>

          {/* Notifications: no delivery backend yet. */}
          {card(
            'notifications',
            <div className="flex flex-col">
              {cardHeader('notifications', S.notifications.subtitle)}
              {NOTIFICATIONS.map((id, i) => (
                <PrefRow key={id} title={S.notifications.items[id].title} hint={S.notifications.items[id].hint} last={i === NOTIFICATIONS.length - 1}>
                  <NotAvailable label={S.notAvailable} />
                </PrefRow>
              ))}
              <p className="pt-[var(--space-2)] font-body text-[13px] text-ink-muted">{S.notifications.note}</p>
            </div>,
          )}

          {/* Integrations: none can be connected yet. */}
          {card(
            'integrations',
            <div className="flex flex-col">
              {cardHeader('integrations', S.integrations.subtitle)}
              {INTEGRATIONS.map(({ id, glyph }, i) => (
                <div key={id} className={`flex items-center gap-[14px] py-[14px] ${i === INTEGRATIONS.length - 1 ? '' : 'border-b border-line'}`}>
                  <span aria-hidden="true" className="flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-field bg-surface font-display text-[17px] font-bold text-ink" dir="ltr">
                    {glyph}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[15px] font-semibold text-ink">{S.integrations.items[id].name}</p>
                    <p className="font-body text-[13px] text-ink-muted">{S.integrations.items[id].hint}</p>
                  </div>
                  <NotAvailable label={S.notAvailable} />
                </div>
              ))}
              <p className="pt-[var(--space-2)] font-body text-[13px] text-ink-muted">{S.integrations.note}</p>
            </div>,
          )}

          {/* Privacy & security. */}
          {card(
            'security',
            <div className="flex flex-col">
              {cardHeader('security', S.security.subtitle)}
              <PrefRow title={S.security.aiTitle} hint={S.security.aiHint} id="sec-ai">
                <Switch
                  checked={prefs.aiConsent === 'granted'}
                  onChange={(next) => prefs.setAiConsent(next ? 'granted' : 'declined')}
                  aria-labelledby="sec-ai"
                />
              </PrefRow>
              <RowButton title={S.security.policy} hint={S.security.policyHint} onClick={() => setPolicyOpen(true)} />
              <RowButton title={S.security.terms} hint={S.security.termsHint} onClick={() => setTermsOpen(true)} />
              <button
                type="button"
                onClick={signOut}
                className="daab-focus-ring flex min-h-[var(--size-control)] items-center gap-[var(--space-3)] rounded-field py-[14px] text-start font-body text-[15px] font-medium text-danger"
              >
                <LogOut size={18} aria-hidden="true" className="rtl:-scale-x-100" />
                {guest ? S.security.exitGuest : S.security.signOut}
              </button>
            </div>,
          )}

          {/* Danger zone: delete the account (signed in) or clear this device's guest data. */}
          <section
            aria-labelledby="settings-danger-title"
            className={`flex flex-col gap-[var(--space-4)] rounded-card border border-danger bg-surface-raised p-[var(--space-5)] min-[600px]:flex-row min-[600px]:items-center min-[600px]:p-[var(--space-6)] ${phoneSection === 'security' ? '' : 'max-[599px]:hidden'}`}
          >
            <div className="min-w-0 flex-1">
              <h2 id="settings-danger-title" className="font-display text-[15px] font-semibold text-danger">
                {guest ? S.danger.clearTitle : S.danger.deleteTitle}
              </h2>
              <p className="font-body text-[13px] text-ink-muted">{guest ? S.danger.clearBody : S.danger.deleteBody}</p>
            </div>
            <button
              type="button"
              onClick={() => setConfirm(guest ? 'clear' : 'delete')}
              disabled={deleting}
              className="daab-focus-ring inline-flex min-h-[var(--size-control)] shrink-0 items-center justify-center self-start rounded-pill border border-danger bg-surface-raised px-[var(--space-5)] font-body text-[15px] font-medium text-danger disabled:cursor-not-allowed min-[600px]:self-auto"
            >
              {deleting ? t.privacyModal.deletingBtn : guest ? S.danger.clearButton : S.danger.deleteButton}
            </button>
          </section>
        </div>
      </div>

      <PrivacyPolicyModal open={policyOpen} onClose={() => setPolicyOpen(false)} />
      <TermsModal open={termsOpen} onClose={() => setTermsOpen(false)} />
      <ConfirmDialog
        open={confirm === 'delete'}
        title={S.danger.deleteTitle}
        body={S.danger.deleteConfirmBody(email || t.privacyModal.signedInUserFallback)}
        confirmLabel={t.privacyModal.confirmDeleteBtn}
        cancelLabel={S.cancel}
        closeAriaLabel={t.privacyModal.closeAria}
        onConfirm={() => void deleteAccount()}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'clear'}
        title={t.privacyModal.clearGuestConfirmTitle}
        body={t.privacyModal.clearGuestConfirmBody}
        confirmLabel={t.privacyModal.clearGuestConfirmAction}
        cancelLabel={S.cancel}
        closeAriaLabel={t.privacyModal.closeAria}
        onConfirm={clearGuestData}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'exitGuest'}
        title={t.header.guestExitConfirmTitle}
        body={t.header.guestExitConfirmBody}
        confirmLabel={t.header.guestExitConfirmAction}
        destructive={false}
        icon={<LogOut size={26} className="rtl:-scale-x-100" />}
        cancelLabel={S.cancel}
        closeAriaLabel={t.privacyModal.closeAria}
        onConfirm={() => {
          setConfirm(null);
          void signOutUser();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function Avatar({ initial, photoUrl, size }: { initial: string; photoUrl: string | null; size: 52 | 64 }) {
  const box = size === 64 ? 'size-[64px] text-[26px]' : 'size-[52px] text-[20px]';
  if (photoUrl) {
    return <img src={photoUrl} alt="" referrerPolicy="no-referrer" className={`${box} shrink-0 rounded-pill object-cover`} />;
  }
  return (
    <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center rounded-pill bg-brand font-display font-bold text-on-brand`}>
      {initial || <UserRound size={size === 64 ? 28 : 22} />}
    </span>
  );
}

/** One preference row: title (and hint) at the start, its control at the end. */
function PrefRow({ title, hint, id, last = false, children }: { title: string; hint?: string; id?: string; last?: boolean; children: ReactNode }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-x-[var(--space-4)] gap-y-[var(--space-2)] py-[var(--space-4)] ${last ? '' : 'border-b border-line'}`}>
      <div className="min-w-[180px] flex-1">
        <p id={id} className="font-body text-[15px] font-medium text-ink">{title}</p>
        {hint && <p className="font-body text-[13px] text-ink-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function RowButton({ title, hint, onClick }: { title: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="daab-focus-ring flex min-h-[var(--size-control)] items-center gap-[var(--space-4)] rounded-field border-b border-line py-[var(--space-4)] text-start"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-body text-[15px] font-medium text-ink">{title}</span>
        <span className="block font-body text-[13px] text-ink-muted">{hint}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-ink-muted rtl:-scale-x-100" />
    </button>
  );
}

function NotAvailable({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-pill bg-surface px-[var(--space-3)] py-[var(--space-1)] font-body text-[13px] font-medium text-ink-muted">
      {label}
    </span>
  );
}

/** Figma «Segmented»: chips on a surface pill; the selected one is filled with ink. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; lang?: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 gap-[var(--space-1)] rounded-pill bg-surface p-[var(--space-1)]">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            lang={o.lang}
            onClick={() => onChange(o.value)}
            className={`daab-focus-ring relative inline-flex h-[var(--size-chip)] items-center justify-center rounded-pill px-[var(--space-4)] font-body text-[14px] font-medium whitespace-nowrap transition-colors motion-reduce:transition-none before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] ${
              selected ? 'bg-ink text-surface-raised' : 'text-ink hover:bg-surface-raised'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

interface PhoneListProps {
  displayName: string;
  subtitle: string;
  initial: string;
  photoUrl: string | null;
  rows: { business: string; theme: string; language: string; calendar: string; limits: string };
  onOpen: (section: SettingsSection) => void;
  onSignOut: () => void;
  signOutLabel: string;
}

/** Phone list (M12): profile card, grouped rows that open each section, sign out and the version. */
function PhoneList({ displayName, subtitle, initial, photoUrl, rows, onOpen, onSignOut, signOutLabel }: PhoneListProps) {
  const { t } = useLanguage();
  const S = t.settings;
  const group = (label: string, items: { title: string; value?: string; section: SettingsSection }[]) => (
    <div className="flex flex-col gap-[var(--space-3)]">
      <h2 className="font-body text-[13px] font-medium text-ink-muted">{label}</h2>
      <ul className="rounded-[22px] bg-surface-raised px-[18px] py-[var(--space-1)]">
        {items.map((item, i) => (
          <li key={item.title} className={i === items.length - 1 ? '' : 'border-b border-line'}>
            <button type="button" onClick={() => onOpen(item.section)} className="daab-focus-ring flex min-h-[var(--size-control)] w-full items-center gap-[10px] rounded-field py-[var(--space-3)] text-start">
              <span className="min-w-0 flex-1 font-body text-[14px] font-medium text-ink">{item.title}</span>
              {item.value && <span className="shrink-0 font-body text-[13px] text-ink-muted">{item.value}</span>}
              <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-ink-muted rtl:-scale-x-100" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="flex flex-col gap-[var(--space-4)] min-[600px]:hidden">
      <button type="button" onClick={() => onOpen('account')} className="daab-focus-ring flex items-center gap-[var(--space-3)] rounded-[22px] bg-surface-raised p-[var(--space-4)] text-start">
        <Avatar initial={initial} photoUrl={photoUrl} size={52} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-[16px] font-semibold text-ink">{displayName}</span>
          <span className="block truncate font-body text-[13px] text-ink-muted" dir="auto">{subtitle}</span>
        </span>
        <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-ink-muted rtl:-scale-x-100" />
      </button>

      {group(S.sections.account, [
        { title: S.sections.business, value: rows.business, section: 'business' },
        { title: S.sections.security, section: 'security' },
      ])}
      {group(S.sections.preferences, [
        { title: S.preferences.theme, value: rows.theme, section: 'preferences' },
        { title: S.preferences.language, value: rows.language, section: 'preferences' },
        { title: S.preferences.calendar, value: rows.calendar, section: 'preferences' },
      ])}
      {group(S.phone.dauobGroup, [
        { title: S.phone.limits, value: rows.limits, section: 'dauob' },
        { title: S.sections.notifications, value: S.notAvailable, section: 'notifications' },
        { title: S.sections.integrations, value: S.notAvailable, section: 'integrations' },
      ])}

      <button type="button" onClick={onSignOut} className="daab-focus-ring flex min-h-[var(--size-control)] items-center rounded-[22px] bg-surface-raised px-[18px] py-[var(--space-3)] text-start font-body text-[14px] font-medium text-danger">
        {signOutLabel}
      </button>
      <p className="text-center font-body text-[12px] text-ink-muted">{S.phone.version}</p>
    </div>
  );
}
