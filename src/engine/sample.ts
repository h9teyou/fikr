import type { Board, Element, GridStyle } from './types'
import { createId } from '../lib/ids'

export function createBlankBoard(id: string, grid: GridStyle, title = 'Untitled board'): Board {
  const now = Date.now()
  return {
    id: id || createId(),
    title,
    createdAt: now,
    updatedAt: now,
    elements: [],
    view: { x: 0, y: 0, zoom: 1 },
    grid,
    version: 1,
  }
}

export function createWelcomeBoard(id: string, grid: GridStyle = 'grid'): Board {
  const now = Date.now()
  const elements: Element[] = [
    {
      id: createId(),
      type: 'text',
      x: 80,
      y: 74,
      w: 620,
      h: 62,
      text: 'Welcome to Fikr',
      size: 48,
      color: 'ink',
    },
    {
      id: createId(),
      type: 'text',
      x: 82,
      y: 146,
      w: 540,
      h: 30,
      text: 'A quiet canvas for mathematics.',
      size: 21,
      color: 'blue',
    },
    {
      id: createId(),
      type: 'text',
      x: 82,
      y: 216,
      w: 470,
      h: 110,
      text:
        'Pick up the pen on the left and write anywhere.\n' +
        'Hold Shift for a straight line. Ctrl + wheel to zoom.\n' +
        'Double-click a graph to change its formula.',
      size: 17,
      color: 'ink',
    },
    {
      id: createId(),
      type: 'text',
      x: 82,
      y: 412,
      w: 430,
      h: 58,
      text: 'Try the pen, then try a graph.',
      size: 22,
      color: 'teal',
    },
    {
      id: createId(),
      type: 'stroke',
      points: [
        { x: 86, y: 474, pressure: 0.5 },
        { x: 140, y: 486, pressure: 0.58 },
        { x: 214, y: 482, pressure: 0.6 },
        { x: 288, y: 472, pressure: 0.56 },
        { x: 358, y: 462, pressure: 0.5 },
        { x: 412, y: 454, pressure: 0.38 },
      ],
      color: 'teal',
      width: 4,
      tool: 'pen',
    },
    {
      id: createId(),
      type: 'shape',
      shape: 'arrow',
      x: 438,
      y: 464,
      w: 118,
      h: -48,
      color: 'teal',
      width: 3,
      fill: false,
    },
    {
      id: createId(),
      type: 'graph',
      x: 608,
      y: 198,
      w: 480,
      h: 370,
      expressions: [
        {
          id: createId(),
          input: 'sin(x)',
          color: 'blue',
          dash: 'solid',
          visible: true,
          width: 2.4,
        },
        {
          id: createId(),
          input: '0.5x',
          color: 'red',
          dash: 'dashed',
          visible: true,
          width: 2,
        },
      ],
      view: { xMin: -6.5, xMax: 6.5, yMin: -4, yMax: 4 },
      params: {},
    },
    {
      id: createId(),
      type: 'text',
      x: 82,
      y: 530,
      w: 470,
      h: 80,
      text: 'Everything saves itself.\nPress ? to see every shortcut.',
      size: 15,
      color: 'ink',
    },
  ]

  return {
    id: id || createId(),
    title: 'Welcome',
    createdAt: now,
    updatedAt: now,
    elements,
    view: { x: 96, y: 84, zoom: 0.92 },
    grid,
    version: 1,
  }
}
