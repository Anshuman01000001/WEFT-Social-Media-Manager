import { it, expect } from 'vitest'
import { setLanguage, text } from './text'

it('speaks English by default', () => {
  setLanguage('en')
  expect(text().open).toBe('Open WEFT')
  expect(text().quit).toBe('Quit WEFT')
  expect(text().running(1)).toBe('1 running workflow')
  expect(text().running(3)).toBe('3 running workflows')
  expect(text().started).toBe('Workflow started.')
  expect(text().overdue('Write the captions')).toContain('is overdue.')
})

it('speaks Portuguese when it is told to', () => {
  setLanguage('pt')
  expect(text().open).toBe('Abrir o WEFT')
  expect(text().quit).toBe('Sair do WEFT')
  expect(text().running(1)).toBe('1 fluxo ativo')
  expect(text().running(3)).toBe('3 fluxos ativos')
  expect(text().started).toBe('Fluxo iniciado.')
  expect(text().overdue('Escrever as legendas')).toBe('Escrever as legendas está atrasado.')
})
