import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  Clock,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import { useTheme, type ThemePreference } from '../context/ThemeContext';
import { formatFullLocalizedDate, formatLiveClockParts } from '../types/task';
import { LanguageSwitch } from './LanguageSwitch';
import { ResponsiveModal } from './ResponsiveModal';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenPrivacyAccount: () => void;
}

const THEME_OPTIONS: ThemePreference[] = ['light', 'dark', 'system'];

export function SettingsModal({
  open,
  onClose,
  onOpenPrivacyAccount,
}: SettingsModalProps) {
  const { lang, t } = useLanguage();
  const { theme, setTheme } = useTheme();
  const {
    calendarType,
    setCalendarType,
    clockFormat,
    setClockFormat,
    showClock,
    setShowClock,
    showSeconds,
    setShowSeconds,
  } = usePreferences();
  const [previewNow, setPreviewNow] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    setPreviewNow(new Date());
    const tickTimer = window.setInterval(() => {
      setPreviewNow(new Date());
    }, 1000);
    return () => window.clearInterval(tickTimer);
  }, [open]);

  const gregorianPreview = formatFullLocalizedDate(previewNow, lang, 'gregorian');
  const hijriPreview = formatFullLocalizedDate(previewNow, lang, 'hijri');
  const clock12Preview = formatLiveClockParts(previewNow, lang, '12h', showSeconds);
  const clock24Preview = formatLiveClockParts(previewNow, lang, '24h', showSeconds);

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      titleId="settings-modal-title"
      title={t.settingsModal.title}
      closeAriaLabel={t.settingsModal.closeAria}
      icon={
        <SlidersHorizontal
          className="w-5 h-5 text-[var(--accent-text)] shrink-0"
          aria-hidden="true"
        />
      }
    >
      <div className="space-y-6">
        <section aria-labelledby="settings-calendar-heading" className="space-y-3">
          <div>
            <h3
              id="settings-calendar-heading"
              className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2"
            >
              <CalendarDays className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>{t.settingsModal.calendarHeading}</span>
            </h3>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {t.settingsModal.calendarSubtitle}
            </p>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            role="radiogroup"
            aria-label={t.settingsModal.calendarHeading}
          >
            <button
              type="button"
              role="radio"
              aria-checked={calendarType === 'gregorian'}
              onClick={() => setCalendarType('gregorian')}
              className={`daab-focus-ring text-start p-3.5 rounded-xl border transition-colors motion-reduce:transition-none min-h-[44px] ${
                calendarType === 'gregorian'
                  ? 'bg-[var(--accent)]/10 border-[var(--accent)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-sidebar)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{t.settingsModal.gregorian}</span>
                <span
                  aria-hidden="true"
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    calendarType === 'gregorian'
                      ? 'border-[var(--accent)]'
                      : 'border-[var(--border-strong)]'
                  }`}
                >
                  {calendarType === 'gregorian' && (
                    <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                  )}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-muted)] leading-relaxed">
                {gregorianPreview}
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={calendarType === 'hijri'}
              onClick={() => setCalendarType('hijri')}
              className={`daab-focus-ring text-start p-3.5 rounded-xl border transition-colors motion-reduce:transition-none min-h-[44px] ${
                calendarType === 'hijri'
                  ? 'bg-[var(--accent)]/10 border-[var(--accent)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-sidebar)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{t.settingsModal.hijri}</span>
                <span
                  aria-hidden="true"
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    calendarType === 'hijri'
                      ? 'border-[var(--accent)]'
                      : 'border-[var(--border-strong)]'
                  }`}
                >
                  {calendarType === 'hijri' && (
                    <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                  )}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-muted)] leading-relaxed">
                {hijriPreview}
              </p>
            </button>
          </div>
        </section>

        <section
          aria-labelledby="settings-clock-heading"
          className="space-y-3 pt-4 border-t border-[var(--border-subtle)]"
        >
          <div>
            <h3
              id="settings-clock-heading"
              className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2"
            >
              <Clock className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>{t.settingsModal.clockHeading}</span>
            </h3>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {t.settingsModal.clockSubtitle}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] min-h-[44px]">
            <span className="text-sm font-medium text-[var(--text-primary)]">
              {t.settingsModal.showClockLabel}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={showClock}
              aria-label={t.settingsModal.showClockLabel}
              onClick={() => setShowClock(!showClock)}
              className="daab-focus-ring min-w-[48px] min-h-[44px] inline-flex items-center justify-center shrink-0 rounded-xl"
            >
              <span
                className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                  showClock
                    ? 'bg-[var(--accent)] border-[var(--accent)]'
                    : 'bg-[var(--bg-input)] border-[var(--border-strong)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full transition-transform duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                    showClock
                      ? 'bg-white shadow-sm translate-x-[22px] rtl:-translate-x-[22px]'
                      : 'bg-[#90a1b9] translate-x-[3px] rtl:-translate-x-[3px]'
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] min-h-[44px]">
            <span className="text-sm font-medium text-[var(--text-primary)]">
              {t.settingsModal.showSecondsLabel}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={showSeconds}
              aria-label={t.settingsModal.showSecondsLabel}
              onClick={() => setShowSeconds(!showSeconds)}
              className="daab-focus-ring min-w-[48px] min-h-[44px] inline-flex items-center justify-center shrink-0 rounded-xl"
            >
              <span
                className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                  showSeconds
                    ? 'bg-[var(--accent)] border-[var(--accent)]'
                    : 'bg-[var(--bg-input)] border-[var(--border-strong)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full transition-transform duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                    showSeconds
                      ? 'bg-white shadow-sm translate-x-[22px] rtl:-translate-x-[22px]'
                      : 'bg-[#90a1b9] translate-x-[3px] rtl:-translate-x-[3px]'
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--text-muted)]">
              {t.settingsModal.clockFormatLabel}
            </span>
            <div
              role="radiogroup"
              aria-label={t.settingsModal.clockFormatLabel}
              className="relative grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]"
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-1 bottom-1 start-1 w-[calc((100%-1rem)/2)] rounded-lg bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] transition-transform duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                  clockFormat === '24h'
                    ? 'translate-x-[calc(100%+0.5rem)] rtl:translate-x-[calc(-100%-0.5rem)]'
                    : 'translate-x-0'
                }`}
              />
              <button
                type="button"
                role="radio"
                aria-checked={clockFormat === '12h'}
                onClick={() => setClockFormat('12h')}
                className={`daab-focus-ring relative z-10 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-medium min-h-[44px] transition-colors duration-[var(--dur-fast)] motion-reduce:transition-none ${
                  clockFormat === '12h'
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{t.settingsModal.format12h}</span>
                <span dir="ltr" className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {clock12Preview.timeText} {clock12Preview.period}
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={clockFormat === '24h'}
                onClick={() => setClockFormat('24h')}
                className={`daab-focus-ring relative z-10 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-medium min-h-[44px] transition-colors duration-[var(--dur-fast)] motion-reduce:transition-none ${
                  clockFormat === '24h'
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{t.settingsModal.format24h}</span>
                <span dir="ltr" className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {clock24Preview.timeText}
                </span>
              </button>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="settings-appearance-heading"
          className="space-y-3 pt-4 border-t border-[var(--border-subtle)]"
        >
          <div>
            <h3
              id="settings-appearance-heading"
              className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2"
            >
              <Palette className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>{t.settingsModal.appearanceHeading}</span>
            </h3>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {t.settingsModal.appearanceDescription}
            </p>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--text-muted)]">
              {t.settingsModal.themeLabel}
            </span>
            <div
              role="radiogroup"
              aria-label={t.settingsModal.themeLabel}
              className="relative grid grid-cols-3 gap-2 p-1 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]"
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-1 bottom-1 start-1 w-[calc((100%-1.5rem)/3)] rounded-lg bg-[var(--bg-surface-hover)] transition-transform duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                  theme === 'dark'
                    ? 'translate-x-[calc(100%+0.5rem)] rtl:translate-x-[calc(-100%-0.5rem)]'
                    : theme === 'system'
                      ? 'translate-x-[calc(200%+1rem)] rtl:translate-x-[calc(-200%-1rem)]'
                      : 'translate-x-0'
                }`}
              />
              {THEME_OPTIONS.map((option) => {
                const selected = theme === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme(option)}
                    className={`daab-focus-ring relative z-10 px-3 py-2 text-xs sm:text-sm rounded-lg min-h-[44px] whitespace-nowrap transition-colors duration-[var(--dur-fast)] motion-reduce:transition-none ${
                      selected
                        ? 'text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] font-medium'
                    }`}
                  >
                    {t.theme[option]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] min-h-[44px]">
            <span className="text-sm font-medium text-[var(--text-primary)]">
              {t.settingsModal.languageLabel}
            </span>
            <LanguageSwitch />
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPrivacyAccount();
            }}
            className="daab-focus-ring w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors motion-reduce:transition-none min-h-[44px] text-start"
          >
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {t.settingsModal.privacyAccountLink}
                </div>
                <div className="text-xs text-[var(--text-muted)] truncate">
                  {t.settingsModal.privacyAccountSubtitle}
                </div>
              </div>
            </div>
            <ChevronRight
              className="w-4 h-4 text-[var(--text-muted)] rtl:rotate-180 shrink-0"
              aria-hidden="true"
            />
          </button>
        </section>
      </div>
    </ResponsiveModal>
  );
}
