import { useState } from 'react'
import { Eye, EyeOff, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { GRAPH_COLORS, inkColor } from '../engine/colors'
import { compileExpression } from '../engine/graph/parser'
import { defaultGraphView, graphParams } from '../engine/graph/plot'
import type { Dash, GraphElement, GraphExpression, Theme } from '../engine/types'
import { createId } from '../lib/ids'
import { useI18n } from '../lib/i18n'

interface GraphPanelProps {
  graph: GraphElement
  theme: Theme
  onUpdate: (graph: GraphElement) => void
  onClose: () => void
}

const DASHES: Dash[] = ['solid', 'dashed', 'dotted']

const DASH_LABELS = {
  solid: 'graph.dashSolid',
  dashed: 'graph.dashDashed',
  dotted: 'graph.dashDotted',
} as const

export function GraphPanel({ graph, theme, onUpdate, onClose }: GraphPanelProps) {
  const { t } = useI18n()
  const [focusId, setFocusId] = useState<string | null>(null)

  const updateExpression = (id: string, patch: Partial<GraphExpression>) => {
    onUpdate({
      ...graph,
      expressions: graph.expressions.map((expression) =>
        expression.id === id ? { ...expression, ...patch } : expression,
      ),
    })
  }

  const addExpression = () => {
    const id = createId()
    const color = GRAPH_COLORS[graph.expressions.length % GRAPH_COLORS.length]
    onUpdate({
      ...graph,
      expressions: [
        ...graph.expressions,
        {
          id,
          input: '',
          color,
          dash: 'solid',
          visible: true,
          width: 2.2,
        },
      ],
    })
    setFocusId(id)
  }

  const removeExpression = (id: string) => {
    onUpdate({
      ...graph,
      expressions: graph.expressions.filter((expression) => expression.id !== id),
    })
  }

  const params = graphParams(graph)

  return (
    <aside className="dock graph-panel" aria-label={t('graph.panelTitle')}>
      <div className="dock-head">
        <div>
          <h2 className="dock-title">{t('graph.title')}</h2>
          <p className="dock-subtitle">{t('graph.hint')}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('graph.close')}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      <div className="dock-body">
        {graph.expressions.length === 0 ? (
          <p className="dock-empty">{t('graph.empty')}</p>
        ) : (
          <ul className="expression-list">
            {graph.expressions.map((expression, index) => {
              const compiled = compileExpression(expression.input)
              const error = compiled.ok ? null : compiled.error
              const errorId = `graph-error-${expression.id}`
              return (
                <li key={expression.id} className="expression">
                  <div className="expression-row">
                    <button
                      type="button"
                      className="expression-color"
                      aria-label={t('graph.color')}
                      title={t('graph.color')}
                      onClick={() => {
                        const position = GRAPH_COLORS.indexOf(expression.color)
                        const next = GRAPH_COLORS[(position + 1) % GRAPH_COLORS.length]
                        updateExpression(expression.id, { color: next })
                      }}
                    >
                      <span
                        className="expression-swatch"
                        style={{ background: inkColor(theme, expression.color) }}
                      />
                    </button>
                    <div className="expression-input-wrap">
                      <span className="expression-prefix" aria-hidden="true">
                        {index + 1}
                      </span>
                      <input
                        className="expression-input"
                        value={expression.input}
                        placeholder={t('graph.placeholder')}
                        aria-label={t('graph.expression', { index: index + 1 })}
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? errorId : undefined}
                        autoFocus={focusId === expression.id}
                        spellCheck={false}
                        onChange={(event) =>
                          updateExpression(expression.id, { input: event.target.value })
                        }
                      />
                    </div>
                    <button
                      type="button"
                      className="expression-icon"
                      aria-label={t('graph.dash')}
                      title={t(DASH_LABELS[expression.dash])}
                      onClick={() => {
                        const next = DASHES[(DASHES.indexOf(expression.dash) + 1) % DASHES.length]
                        updateExpression(expression.id, { dash: next })
                      }}
                    >
                      <span className={`dash-preview dash-preview-${expression.dash}`} />
                    </button>
                    <button
                      type="button"
                      className="expression-icon"
                      aria-label={expression.visible ? t('graph.hidden') : t('graph.visible')}
                      aria-pressed={!expression.visible}
                      title={expression.visible ? t('graph.hidden') : t('graph.visible')}
                      onClick={() => updateExpression(expression.id, { visible: !expression.visible })}
                    >
                      {expression.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                    </button>
                    <button
                      type="button"
                      className="expression-icon expression-remove"
                      aria-label={t('graph.remove')}
                      title={t('graph.remove')}
                      onClick={() => removeExpression(expression.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  {error ? (
                    <p className="expression-error" id={errorId} role="alert">
                      {t('graph.error', { message: error })}
                    </p>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}

        <button type="button" className="add-expression" onClick={addExpression}>
          <Plus size={16} aria-hidden="true" />
          {t('graph.add')}
        </button>

        {params.length > 0 ? (
          <section className="param-section">
            <div className="param-head">
              <h3 className="settings-heading">{t('graph.params')}</h3>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  const next = { ...graph.params }
                  for (const name of params) next[name] = 1
                  onUpdate({ ...graph, params: next })
                }}
              >
                {t('graph.resetParams')}
              </button>
            </div>
            {params.map((name) => {
              const value = graph.params[name] ?? 1
              return (
                <label className="param-row" key={name}>
                  <span className="param-name">{name}</span>
                  <input
                    type="range"
                    min={-5}
                    max={5}
                    step={0.05}
                    value={value}
                    aria-label={`${t('graph.params')} ${name}`}
                    onChange={(event) =>
                      onUpdate({
                        ...graph,
                        params: { ...graph.params, [name]: Number(event.target.value) },
                      })
                    }
                  />
                  <span className="param-value">{value.toFixed(2)}</span>
                </label>
              )
            })}
          </section>
        ) : null}

        <section className="graph-footer">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onUpdate({ ...graph, view: defaultGraphView(), params: {} })}
          >
            <RotateCcw size={14} aria-hidden="true" />
            {t('graph.resetView')}
          </button>
          <p className="dock-hint">{t('graph.help')}</p>
        </section>
      </div>
    </aside>
  )
}
