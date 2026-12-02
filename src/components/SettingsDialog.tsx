import type { ReactNode } from 'react'
import { Brush, Crosshair, Grid2x2, Languages, Moon, MousePointer2, Sun } from 'lucide-react'
import type { CursorStyle, GridStyle, Locale, Settings, Theme } from '../engine/types'
import { useI18n } from '../lib/i18n'
import { Dialog } from './Dialog'

interface SettingsDialogProps {
  open: boolean
  settings: Settings
  onClose: () => void
  onChange: (patch: Partial<Settings>) => void
  onShortcuts: () => void
}

export function SettingsDialog({ open, settings, onClose, onChange, onShortcuts }: SettingsDialogProps) {
  const { t } = useI18n()

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('settings.title')}
      closeLabel={t('common.close')}
      width={560}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {t('common.done')}
        </button>
      }
    >
      <section className="settings-section">
        <h3 className="settings-heading">{t('settings.appearance')}</h3>
        <div className="settings-row">
          <div className="settings-label">
            <Sun size={17} aria-hidden="true" />
            <span>{t('settings.theme')}</span>
          </div>
          <Segmented<Theme>
            label={t('settings.theme')}
            value={settings.theme}
            options={[
              {
                value: 'light',
                label: t('settings.light'),
                icon: <Sun size={15} aria-hidden="true" />,
              },
              {
                value: 'dark',
                label: t('settings.dark'),
                icon: <Moon size={15} aria-hidden="true" />,
              },
            ]}
            onChange={(theme) => onChange({ theme })}
          />
        </div>
        <div className="settings-row">
          <div className="settings-label">
            <Languages size={17} aria-hidden="true" />
            <span>{t('settings.language')}</span>
          </div>
          <Segmented<Locale>
            label={t('settings.language')}
            value={settings.locale}
            options={[
              { value: 'en', label: t('settings.english') },
              { value: 'ru', label: t('settings.russian') },
            ]}
            onChange={(locale) => onChange({ locale })}
          />
        </div>
        <div className="settings-row">
          <div className="settings-label">
            <Grid2x2 size={17} aria-hidden="true" />
            <span>{t('settings.newBoardGrid')}</span>
          </div>
          <Segmented<GridStyle>
            label={t('settings.newBoardGrid')}
            value={settings.grid}
            options={[
              { value: 'grid', label: t('editor.gridGrid') },
              { value: 'dots', label: t('editor.gridDots') },
              { value: 'plain', label: t('editor.gridPlain') },
            ]}
            onChange={(grid) => onChange({ grid })}
          />
        </div>
        <div className="settings-row">
          <div className="settings-label">
            <Brush size={17} aria-hidden="true" />
            <span>{t('settings.cursor')}</span>
          </div>
          <Segmented<CursorStyle>
            label={t('settings.cursor')}
            value={settings.cursor}
            options={[
              {
                value: 'system',
                label: t('settings.cursorSystem'),
                icon: <MousePointer2 size={15} aria-hidden="true" />,
              },
              {
                value: 'crosshair',
                label: t('settings.cursorCrosshair'),
                icon: <Crosshair size={15} aria-hidden="true" />,
              },
              {
                value: 'brush',
                label: t('settings.cursorBrush'),
                icon: <Brush size={15} aria-hidden="true" />,
              },
            ]}
            onChange={(cursor) => onChange({ cursor })}
          />
        </div>
      </section>

      <section className="settings-section">
        <h3 className="settings-heading">{t('settings.shortcuts')}</h3>
        <button type="button" className="settings-link-row" onClick={onShortcuts}>
          <span>{t('shortcuts.title')}</span>
          <span className="kbd-hint">?</span>
        </button>
      </section>

      <section className="settings-section">
        <h3 className="settings-heading">{t('settings.about')}</h3>
        <p className="settings-about">{t('settings.aboutBody')}</p>
        <p className="settings-version">{t('settings.version', { version: '1.1.0' })}</p>
      </section>

      <section className="settings-section">
        <h3 className="settings-heading">{t('settings.privacy')}</h3>
        <p className="settings-about">{t('settings.privacyBody')}</p>
      </section>
    </Dialog>
  )
}

interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="segmented-item"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  )
}
