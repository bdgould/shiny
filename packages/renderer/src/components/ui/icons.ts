/**
 * Icon geometry on a 24px grid, drawn with a 1.75 stroke and round joins.
 * Each entry is a list of SVG child elements: [tag, attributes].
 */
export type IconShape = [tag: 'path' | 'circle' | 'rect' | 'ellipse', attrs: Record<string, string>]

const p = (d: string): IconShape => ['path', { d }]
const c = (cx: number, cy: number, r: number): IconShape => [
  'circle',
  { cx: String(cx), cy: String(cy), r: String(r) },
]

export const ICONS = {
  close: [p('M18 6 6 18'), p('M6 6l12 12')],
  plus: [p('M12 5v14'), p('M5 12h14')],
  check: [p('M20 6 9 17l-5-5')],
  'chevron-right': [p('m9 18 6-6-6-6')],
  'chevron-down': [p('m6 9 6 6 6-6')],
  'chevron-up': [p('m18 15-6-6-6 6')],
  trash: [
    p('M3 6h18'),
    p('M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6'),
    p('M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'),
    p('M10 11v6'),
    p('M14 11v6'),
  ],
  pencil: [p('M12 20h9'), p('M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z')],
  plug: [p('M12 22v-5'), p('M9 8V2'), p('M15 8V2'), p('M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z')],
  refresh: [
    p('M3 12a9 9 0 0 1 15-6.7L21 8'),
    p('M21 3v5h-5'),
    p('M21 12a9 9 0 0 1-15 6.7L3 16'),
    p('M3 21v-5h5'),
  ],
  eye: [p('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z'), c(12, 12, 3)],
  'eye-off': [
    p('M9.9 4.2A10.9 10.9 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-2.2 3.2'),
    p('M6.6 6.6A18.5 18.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6'),
    p('M2 2l20 20'),
    p('M9.9 9.9a3 3 0 1 0 4.2 4.2'),
  ],
  alert: [
    p('M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z'),
    p('M12 9v4'),
    p('M12 17h.01'),
  ],
  info: [c(12, 12, 10), p('M12 16v-4'), p('M12 8h.01')],
  'x-circle': [c(12, 12, 10), p('m15 9-6 6'), p('m9 9 6 6')],
  'check-circle': [c(12, 12, 10), p('m8.5 12.5 2.5 2.5 4.5-5.5')],
  file: [p('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z'), p('M14 2v6h6')],
  message: [p('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z')],
  sliders: [
    p('M4 21v-7'),
    p('M4 10V3'),
    p('M12 21v-9'),
    p('M12 8V3'),
    p('M20 21v-5'),
    p('M20 12V3'),
    p('M1 14h6'),
    p('M9 8h6'),
    p('M17 16h6'),
  ],
  tag: [
    p(
      'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z'
    ),
    p('M7.5 7.5h.01'),
  ],
  indent: [p('M21 6H3'), p('M21 12H9'), p('M21 18H9'), p('m3 10 3 2.5L3 15')],
  database: [
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3' }],
    p('M3 5v14a9 3 0 0 0 18 0V5'),
    p('M3 12a9 3 0 0 0 18 0'),
  ],
  sparkles: [
    p(
      'M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3Z'
    ),
  ],
  search: [c(11, 11, 8), p('m21 21-4.3-4.3')],
  list: [p('M8 6h13'), p('M8 12h13'), p('M8 18h13'), p('M3 6h.01'), p('M3 12h.01'), p('M3 18h.01')],
  box: [
    p(
      'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z'
    ),
    p('m3.3 7 8.7 5 8.7-5'),
    p('M12 22V12'),
  ],
  link: [
    p('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'),
    p('M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'),
  ],
  zap: [p('M13 2 3 14h9l-1 8 10-12h-9l1-8z')],
  book: [p('M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20')],
  target: [c(12, 12, 10), c(12, 12, 6), c(12, 12, 2)],
  download: [p('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'), p('M7 10l5 5 5-5'), p('M12 15V3')],
  copy: [
    ['rect', { x: '9', y: '9', width: '13', height: '13', rx: '2' }],
    p('M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'),
  ],
  'pop-out': [
    p('M15 3h6v6'),
    p('M10 14 21 3'),
    p('M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'),
  ],
  play: [p('M6 3l14 9-14 9V3z')],
  send: [p('M22 2 11 13'), p('M22 2l-7 20-4-9-9-4 20-7z')],
  wrench: [
    p(
      'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z'
    ),
  ],
} satisfies Record<string, IconShape[]>

export type IconName = keyof typeof ICONS
