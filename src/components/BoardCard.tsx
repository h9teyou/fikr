import { Copy, ImageDown, Pencil, Trash2 } from 'lucide-react'
import type { BoardMeta } from '../engine/types'
import { useI18n } from '../lib/i18n'
import { Menu } from './Menu'

interface BoardCardProps {
  board: BoardMeta
  onOpen: () => void
  onRename: () => void
  onDuplicate: () => void
  onDelete: () => void
  onExport: () => void
}

export function BoardCard({ board, onOpen, onRename, onDuplicate, onDelete, onExport }: BoardCardProps) {
  const { t, formatEdited } = useI18n()

  return (
    <article className="board-card">
      <div className="board-preview" aria-hidden="true">
        {board.thumb ? (
          <img src={board.thumb} alt="" draggable={false} />
        ) : (
          <div className={`board-placeholder board-placeholder-${board.grid}`}>
            <span>Fikr</span>
          </div>
        )}
      </div>
      <button
        type="button"
        className="board-open"
        onClick={onOpen}
        aria-label={t('home.openBoard', { title: board.title })}
      />
      <div className="board-meta">
        <h3 className="board-title" title={board.title}>
          {board.title}
        </h3>
        <p className="board-edited">{formatEdited(board.updatedAt)}</p>
      </div>
      <div className="board-actions">
        <Menu
          label={t('home.menu')}
          className="board-menu"
          buttonClassName="icon-btn board-menu-btn"
          items={[
            {
              id: 'rename',
              label: t('common.rename'),
              icon: <Pencil size={16} />,
              onSelect: onRename,
            },
            {
              id: 'duplicate',
              label: t('home.duplicate'),
              icon: <Copy size={16} />,
              onSelect: onDuplicate,
            },
            {
              id: 'export',
              label: t('home.export'),
              icon: <ImageDown size={16} />,
              onSelect: onExport,
            },
            {
              id: 'delete',
              label: t('common.delete'),
              icon: <Trash2 size={16} />,
              danger: true,
              onSelect: onDelete,
            },
          ]}
        />
      </div>
    </article>
  )
}
