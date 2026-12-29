/**
 * The strings the main process shows on its own: the tray menu and the
 * desktop notifications.
 *
 * The renderer translates its own screens. These are the ones only the main
 * process can show, so it keeps its own copy in both languages and is told
 * which one to use.
 */

export type Language = 'en' | 'pt'

interface Texts {
  /** The tray line under the app name: how many workflows are running. */
  running: (count: number) => string
  open: string
  pause: string
  quit: string
  /** The body of a desktop notification when a workflow starts. */
  started: string
  /** The body of a desktop notification when a step is overdue. */
  overdue: (step: string) => string
}

const english: Texts = {
  running: (count) => count + ' running workflow' + (count === 1 ? '' : 's'),
  open: 'Open WEFT',
  pause: 'Pause desktop notifications',
  quit: 'Quit WEFT',
  started: 'Workflow started.',
  overdue: (step) => step + ' is overdue.',
}

const portuguese: Texts = {
  running: (count) => count + (count === 1 ? ' fluxo ativo' : ' fluxos ativos'),
  open: 'Abrir o WEFT',
  pause: 'Pausar as notificações',
  quit: 'Sair do WEFT',
  started: 'Fluxo iniciado.',
  overdue: (step) => step + ' está atrasado.',
}

let current: Language = 'en'

/** Choose the language the main process speaks. */
export function setLanguage(language: Language): void {
  current = language
}

/** The main process's strings, in the chosen language. */
export function text(): Texts {
  return current === 'pt' ? portuguese : english
}
