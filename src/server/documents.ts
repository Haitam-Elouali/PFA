import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import {
  AFFECTATION_STATUS_LABELS,
  CATEGORY_LABELS,
  DONATION_STATUS_LABELS,
  OPERATION_LABELS,
  formatDate,
  formatDateTime,
  type Donation,
  type Need,
  type Operation,
  type Stats,
} from '../shared/types'

const PINE = rgb(0.059, 0.239, 0.18)
const CLAY = rgb(0.761, 0.357, 0.227)
const INK = rgb(0.082, 0.125, 0.102)
const MUTED = rgb(0.471, 0.51, 0.435)
const RULE = rgb(0.894, 0.867, 0.808)

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN = 46

/**
 * The standard PDF fonts only cover WinAnsi, so typographic punctuation is
 * folded to its ASCII equivalent before drawing.
 */
function safe(value: string): string {
  const replacements: Record<string, string> = {
    '‘': "'",
    '’': "'",
    '“': '"',
    '”': '"',
    '–': '-',
    '—': '-',
    '…': '...',
    'œ': 'oe',
    'Œ': 'OE',
    '€': 'EUR',
    '\u00a0': ' ',
  }
  return value.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, (char) => replacements[char] ?? '')
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = safe(text).split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines.length > 0 ? lines : ['']
}

export function receiptNumber(donation: Donation): string {
  const year = new Date(donation.receivedAt ?? donation.createdAt).getFullYear()
  return `MS-${year}-${String(donation.id).padStart(5, '0')}`
}

type Frame = {
  pdf: PDFDocument
  page: PDFPage
  regular: PDFFont
  bold: PDFFont
  y: number
}

async function newFrame(): Promise<Frame> {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  page.drawRectangle({ x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT, color: rgb(1, 1, 1) })
  return { pdf, page, regular, bold, y: PAGE_HEIGHT - MARGIN }
}

function band(frame: Frame, title: string, subtitle: string, badge?: string): void {
  const { page, bold, regular } = frame
  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 108, width: PAGE_WIDTH, height: 108, color: PINE })
  page.drawText(safe(title), { x: MARGIN, y: PAGE_HEIGHT - 52, size: 20, font: bold, color: rgb(1, 1, 1) })
  page.drawText(safe(subtitle), {
    x: MARGIN,
    y: PAGE_HEIGHT - 72,
    size: 9,
    font: regular,
    color: rgb(0.878, 0.914, 0.867),
  })
  if (badge) {
    const width = bold.widthOfTextAtSize(safe(badge), 10)
    page.drawText(safe(badge), {
      x: PAGE_WIDTH - MARGIN - width,
      y: PAGE_HEIGHT - 56,
      size: 10,
      font: bold,
      color: rgb(0.851, 0.643, 0.255),
    })
  }
  frame.y = PAGE_HEIGHT - 144
}

function section(frame: Frame, title: string): void {
  const { page, bold } = frame
  page.drawText(safe(title.toUpperCase()), {
    x: MARGIN,
    y: frame.y,
    size: 8.5,
    font: bold,
    color: CLAY,
  })
  page.drawLine({
    start: { x: MARGIN, y: frame.y - 6 },
    end: { x: PAGE_WIDTH - MARGIN, y: frame.y - 6 },
    thickness: 0.7,
    color: RULE,
  })
  frame.y -= 22
}

function fact(frame: Frame, label: string, value: string, x = MARGIN, width = 240): void {
  const { page, regular, bold } = frame
  page.drawText(safe(label), { x, y: frame.y, size: 8, font: regular, color: MUTED })
  for (const line of wrap(value, bold, 11, width)) {
    frame.y -= 15
    page.drawText(line, { x, y: frame.y + 2, size: 11, font: bold, color: INK })
  }
  frame.y -= 9
}

async function save(frame: Frame): Promise<Uint8Array> {
  return frame.pdf.save()
}

function footer(frame: Frame, note: string): void {
  const { page, regular } = frame
  page.drawLine({
    start: { x: MARGIN, y: 62 },
    end: { x: PAGE_WIDTH - MARGIN, y: 62 },
    thickness: 0.7,
    color: RULE,
  })
  page.drawText(safe(note), { x: MARGIN, y: 48, size: 7.5, font: regular, color: MUTED })
  page.drawText('MadrassaSolidarité - document genere automatiquement', {
    x: MARGIN,
    y: 36,
    size: 7.5,
    font: regular,
    color: MUTED,
  })
}

/**
 * Receipt for a donation: it lists only the quantities really received, per
 * affectation, with the beneficiary structure and the confirmation date.
 */
export async function buildReceiptPdf(input: {
  donation: Donation
  need: Need | null
  operations: Operation[]
}): Promise<Uint8Array> {
  const { donation, operations } = input
  const frame = await newFrame()
  band(frame, 'MadrassaSolidarité', 'Plateforme de gestion et de distribution des dons', `RECU ${receiptNumber(donation)}`)

  section(frame, 'Donateur')
  fact(frame, 'Nom du donateur', donation.donorName)
  fact(frame, 'Région déclarée', donation.donorRegion || 'Non renseignée')

  section(frame, 'Don')
  fact(frame, 'Matériel', donation.item)
  fact(frame, 'Catégorie', CATEGORY_LABELS[donation.categoryId] ?? donation.categoryId)
  fact(frame, 'Quantité proposée', `${donation.quantity} unite(s)`)
  fact(frame, 'Quantité retirée', `${donation.withdrawnQuantity} unite(s)`)
  fact(frame, 'Quantité réservée', `${donation.reservedQuantity} unite(s) en attente de décision`)
  fact(frame, 'Quantité acceptée (engagée)', `${donation.acceptedQuantity} unite(s)`)
  fact(frame, 'Quantité distribuée', `${donation.distributedQuantity} unite(s)`)
  fact(frame, 'Quantité réellement reçue', `${donation.receivedQuantity} unite(s)`)
  fact(frame, 'Statut du don', DONATION_STATUS_LABELS[donation.status])

  section(frame, 'Structures destinataires et réceptions')
  const receivedAffectations = donation.affectations.filter((entry) => entry.dateReception !== null)
  if (receivedAffectations.length === 0) {
    fact(frame, 'Structure', 'Aucune réception confirmée')
  } else {
    for (const affectation of receivedAffectations) {
      const quantity = `${affectation.quantityReceived ?? 0} unite(s) recue(s) sur ${affectation.quantityAccepted ?? affectation.quantityProposed} acceptee(s)`
      const detail = `${affectation.needTitle} : ${quantity}, reception confirmee le ${formatDateTime(affectation.dateReception!)}`
      fact(frame, `Structure - ${affectation.needOwnerName}`, detail, MARGIN, 420)
      if (affectation.noteReception)
        fact(frame, 'Note de réception', affectation.noteReception, MARGIN, 420)
    }
  }
  fact(
    frame,
    'Dernière réception confirmée le',
    donation.receivedAt ? formatDateTime(donation.receivedAt) : 'En attente de confirmation',
  )

  section(frame, 'Traçabilité')
  const { page, regular, bold } = frame
  for (const operation of operations) {
    if (frame.y < 130) break
    page.drawText(formatDate(operation.createdAt), {
      x: MARGIN,
      y: frame.y,
      size: 8.5,
      font: regular,
      color: MUTED,
    })
    page.drawText(safe(OPERATION_LABELS[operation.type]), {
      x: MARGIN + 86,
      y: frame.y,
      size: 9.5,
      font: bold,
      color: INK,
    })
    const detail = [operation.actorName, operation.location].filter(Boolean).join(' - ')
    page.drawText(safe(detail), {
      x: MARGIN + 210,
      y: frame.y,
      size: 9,
      font: regular,
      color: MUTED,
    })
    frame.y -= 15
    if (operation.note) {
      for (const line of wrap(operation.note, regular, 8.5, 400).slice(0, 2)) {
        page.drawText(line, { x: MARGIN + 86, y: frame.y, size: 8.5, font: regular, color: MUTED })
        frame.y -= 11
      }
    }
    frame.y -= 4
  }

  footer(
    frame,
    `Reçu ${receiptNumber(donation)} - ce document atteste de la réception du matériel listé ci-dessus.`,
  )
  return save(frame)
}

/** Aggregate report (totals, categories, regions, structures) as a PDF. */
export async function buildSynthesisPdf(stats: Stats, scopeLabel: string): Promise<Uint8Array> {
  const frame = await newFrame()
  band(frame, 'Rapport de synthèse', `Périmètre : ${scopeLabel}`, formatDate(Date.now()))
  const { page, regular, bold } = frame

  section(frame, 'Indicateurs clés')
  const kpis: [string, number][] = [
    ['Demandes totales', stats.needsTotal],
    ['Demandes ouvertes', stats.needsOpen],
    ['Demandes satisfaites', stats.needsSatisfied],
    ['Unités demandées', stats.requestedQuantity],
    ['Unités proposées', stats.proposedQuantity],
    ['Unités réservées', stats.reservedQuantity],
    ['Unités acceptées', stats.acceptedQuantity],
    ['Unités distribuées', stats.distributedQuantity],
    ['Unités réceptionnées', stats.receivedQuantity],
    ['Dons enregistrés', stats.donationsCount],
    ['Dons en attente', stats.donationsPending],
  ]
  let column = 0
  const startY = frame.y
  for (const [label, value] of kpis) {
    const x = MARGIN + column * 168
    const y = startY - Math.floor(column / 3) * 34
    page.drawText(safe(label), { x, y, size: 8, font: regular, color: MUTED })
    page.drawText(String(value), { x, y: y - 14, size: 15, font: bold, color: PINE })
    column += 1
    if (column === 3) column = 0
  }
  frame.y = startY - Math.ceil(kpis.length / 3) * 34 - 6

  const table = (
    title: string,
    columns: { label: string; x: number; align?: 'right' }[],
    rows: string[][],
  ) => {
    if (frame.y < 150) return
    section(frame, title)
    for (const col of columns) {
      page.drawText(safe(col.label), {
        x: col.align === 'right' ? PAGE_WIDTH - MARGIN - 60 + col.x : MARGIN + col.x,
        y: frame.y,
        size: 7.5,
        font: bold,
        color: MUTED,
      })
    }
    frame.y -= 13
    for (const row of rows.slice(0, 12)) {
      row.forEach((cell, index) => {
        const col = columns[index]!
        const content = safe(cell).slice(0, 46)
        page.drawText(content, {
          x: col.align === 'right' ? PAGE_WIDTH - MARGIN - 60 + col.x : MARGIN + col.x,
          y: frame.y,
          size: 9,
          font: index === 0 ? bold : regular,
          color: index === 0 ? INK : MUTED,
        })
      })
      frame.y -= 13
    }
    frame.y -= 10
  }

  table(
    'Dons par catégorie',
    [{ label: 'Catégorie', x: 0 }, { label: 'Dons', x: 250 }, { label: 'Unités acceptées', x: 330, align: 'right' }],
    stats.byCategory.map((entry) => [
      CATEGORY_LABELS[entry.categoryId] ?? entry.categoryId,
      String(entry.count),
      String(entry.quantity),
    ]),
  )
  table(
    'Demandes par région',
    [
      { label: 'Région', x: 0 },
      { label: 'Demandes', x: 250 },
      { label: 'Demandé', x: 320, align: 'right' },
      { label: 'Reçu', x: 390, align: 'right' },
    ],
    stats.byRegion.map((entry) => [
      entry.region,
      String(entry.needs),
      String(entry.requested),
      String(entry.received),
    ]),
  )
  table(
    'Structures bénéficiaires',
    [
      { label: 'Structure', x: 0 },
      { label: 'Demandes', x: 250 },
      { label: 'Demandé', x: 320, align: 'right' },
      { label: 'Reçu', x: 390, align: 'right' },
    ],
    stats.byStructure.map((entry) => [
      entry.organisation || entry.name,
      String(entry.needs),
      String(entry.requested),
      String(entry.received),
    ]),
  )

  footer(frame, `Rapport genere le ${formatDateTime(Date.now())} - perimetre : ${scopeLabel}.`)
  return save(frame)
}

function csvCell(value: string | number): string {
  const raw = String(value)
  // Guards against spreadsheet formula injection in an exported cell.
  const guarded = /^[=+\-@]/.test(raw) ? `'${raw}` : raw
  return /[";\n\r]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded
}

function csv(rows: (string | number)[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`
}

export function donationsCsv(donations: Donation[]): string {
  const rows: (string | number)[][] = [
    [
      'N° de don',
      'Date de proposition',
      'Donateur',
      'Région du donateur',
      'Matériel',
      'Catégorie',
      'Quantité proposée',
      'Quantité retirée',
      'Quantité réservée',
      'Quantité acceptée',
      'Quantité distribuée',
      'Quantité reçue',
      'Quantité disponible',
      'Statut',
      'Demande souhaitée',
      'Structure bénéficiaire',
      'Réception confirmée le',
    ],
  ]
  for (const donation of donations) {
    rows.push([
      donation.id,
      formatDate(donation.createdAt),
      donation.donorName,
      donation.donorRegion,
      donation.item,
      CATEGORY_LABELS[donation.categoryId] ?? donation.categoryId,
      donation.quantity,
      donation.withdrawnQuantity,
      donation.reservedQuantity,
      donation.acceptedQuantity,
      donation.distributedQuantity,
      donation.receivedQuantity,
      donation.availableQuantity,
      DONATION_STATUS_LABELS[donation.status],
      donation.needTitle ?? 'Non rattaché',
      donation.affectations.map((entry) => entry.needOwnerName).join(' / ') || '',
      donation.receivedAt ? formatDateTime(donation.receivedAt) : '',
    ])
  }
  return csv(rows)
}

export function synthesisCsv(stats: Stats): string {
  const rows: (string | number)[][] = [
    [
      'Type',
      'Libellé',
      'Demandes',
      'Quantité demandée',
      'Quantité proposée',
      'Quantité réservée',
      'Quantité acceptée',
      'Quantité distribuée',
      'Quantité reçue',
      'Dons',
    ],
    [
      'Synthèse',
      'Plateforme',
      stats.needsTotal,
      stats.requestedQuantity,
      stats.proposedQuantity,
      stats.reservedQuantity,
      stats.acceptedQuantity,
      stats.distributedQuantity,
      stats.receivedQuantity,
      stats.donationsCount,
    ],
  ]
  for (const entry of stats.byCategory) {
    rows.push([
      'Catégorie',
      CATEGORY_LABELS[entry.categoryId] ?? entry.categoryId,
      '',
      '',
      '',
      '',
      entry.quantity,
      '',
      '',
      entry.count,
    ])
  }
  for (const entry of stats.byRegion) {
    rows.push(['Région', entry.region, entry.needs, entry.requested, '', '', '', '', entry.received, ''])
  }
  for (const entry of stats.byStructure) {
    rows.push([
      'Structure',
      entry.organisation || entry.name,
      entry.needs,
      entry.requested,
      '',
      '',
      '',
      '',
      entry.received,
      '',
    ])
  }
  return csv(rows)
}

export { AFFECTATION_STATUS_LABELS }
