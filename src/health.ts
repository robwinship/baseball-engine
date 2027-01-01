export interface DocumentStatus {
  id: string
  title: string
  url: string
  season: string | null
  linkOnly: boolean
  rules: number
  ok: boolean
  error: string | null
  lastSuccess: string
  changed: string
  /** Identify the content and how it was read, so the next run can tell what changed. */
  hash: string
  method: string
}

export interface StatusFile {
  runAt: string
  documents: DocumentStatus[]
}

const REASONS: Record<string, string> = {
  LINK_MISSING: 'The link is no longer on the source page.',
  LINK_AMBIGUOUS: 'More than one link has this name.',
  NOT_FOUND: 'The file was not found.',
  FORBIDDEN: 'The source refused access.',
  AUTH_REQUIRED: 'The source now asks for a sign-in.',
  RATE_LIMITED: 'The source asked us to slow down.',
  TRANSIENT_ERROR: 'The source could not be reached.',
  UNEXPECTED_CONTENT: 'The source returned something other than a PDF.',
  SPLIT_FAILED: 'The layout changed and could not be read safely.',
  RULE_COUNT_DROP: 'Far fewer rules were found than before.',
  NOT_CHECKED: 'Not included in the last check.',
}

export const reason = (code: string | null) => REASONS[code ?? ''] ?? 'It could not be processed.'
