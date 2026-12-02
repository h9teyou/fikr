import { useI18n } from '../lib/i18n'
import { SHORTCUT_GROUPS, formatShortcut } from '../lib/hotkeys'
import { Dialog } from './Dialog'

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n()

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('shortcuts.title')}
      closeLabel={t('common.close')}
      width={680}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {t('common.done')}
        </button>
      }
    >
      <div className="shortcut-grid">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} className="shortcut-group">
            <h3 className="settings-heading">{t(group.title)}</h3>
            <dl className="shortcut-list">
              {group.items.map((item) => (
                <div key={`${group.title}-${item.label}-${item.keys}`} className="shortcut-row">
                  <dt>{t(item.label)}</dt>
                  <dd>
                    <kbd>{formatShortcut(item.keys)}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="shortcut-hint">{t('shortcuts.hint')}</p>
    </Dialog>
  )
}
