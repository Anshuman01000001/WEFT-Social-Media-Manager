import { it, expect, vi, beforeEach } from 'vitest'
import {
  accessToken,
  base64url,
  gmail,
  messageBody,
  messageTitle,
  rawMessage,
  resetToken,
  type Letter,
} from '../gmail'
import type { Env } from '../env'

function letter(overrides: Partial<Letter> = {}): Letter {
  return {
    id: 'abc',
    recipient: 'to@example.com',
    type: 'step_overdue',
    workflow: 'Weekly drop',
    step: 'Write the captions',
    deadline: 1798488000000,
    attempts: 0,
    ...overrides,
  }
}

function env(overrides: Partial<Env> = {}): Env {
  return {
    MAIL_FROM: 'from@example.com',
    GMAIL_CLIENT_ID: 'client-id',
    GMAIL_CLIENT_SECRET: 'client-secret',
    GMAIL_REFRESH_TOKEN: 'refresh-token',
    ...overrides,
  } as Env
}

function decode(raw: string): string {
  const padded = raw.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

beforeEach(() => {
  resetToken()
  vi.unstubAllGlobals()
})

it('names the letter by what happened', () => {
  expect(messageTitle('test')).toBe('Test email')
  expect(messageTitle('run_started')).toBe('Workflow started')
  expect(messageTitle('step_overdue')).toBe('Step overdue')
})

it('puts the workflow, the step and the deadline in the body', () => {
  const body = messageBody(letter())
  expect(body).toContain('Step overdue')
  expect(body).toContain('Weekly drop')
  expect(body).toContain('Write the captions')
  expect(body).toContain(new Date(1798488000000).toISOString())
})

it('leaves out what is not there', () => {
  const body = messageBody(letter({ workflow: null, step: null, deadline: null }))
  expect(body).toBe('Step overdue')
})

it('encodes base64url without padding', () => {
  expect(base64url(new TextEncoder().encode('??>>'))).toBe('Pz8-Pg')
  expect(base64url(new TextEncoder().encode(''))).toBe('')
})

it('builds a raw message Gmail can read', () => {
  const raw = decode(rawMessage('from@example.com', letter()))
  expect(raw).toContain('To: to@example.com')
  expect(raw).toContain('From: from@example.com')
  expect(raw).toContain('Subject: WEFT · Step overdue')
  expect(raw).toContain('Message-ID: <weft-abc@weft.local>')
  expect(raw).toContain('\r\n\r\n')
  expect(
    raw.endsWith(
      'Step overdue\nWeekly drop\nWrite the captions\n' + new Date(1798488000000).toISOString(),
    ),
  ).toBe(true)
})

it('trades the refresh token for an access token', async () => {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetchMock)

  expect(await accessToken(env(), 1000)).toBe('access-1')
  const body = fetchMock.mock.calls[0]?.[1]?.body as URLSearchParams
  expect(body.get('grant_type')).toBe('refresh_token')
  expect(body.get('refresh_token')).toBe('refresh-token')
})

it('trims the credentials, because a pasted newline looks like a wrong client', async () => {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetchMock)

  await accessToken(
    env({
      GMAIL_CLIENT_ID: 'client-id\n',
      GMAIL_CLIENT_SECRET: ' client-secret ',
      GMAIL_REFRESH_TOKEN: 'refresh-token\n',
    }),
    1000,
  )
  const body = fetchMock.mock.calls[0]?.[1]?.body as URLSearchParams
  expect(body.get('client_id')).toBe('client-id')
  expect(body.get('client_secret')).toBe('client-secret')
  expect(body.get('refresh_token')).toBe('refresh-token')
})

it('keeps the access token until it is nearly expired', async () => {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetchMock)

  await accessToken(env(), 1000)
  await accessToken(env(), 2000)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('sends the letter through the Gmail API', async () => {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    if (String(url).includes('oauth2')) {
      return new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ id: 'sent-1' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)

  await gmail(env())(letter(), 1000)

  const send = fetchMock.mock.calls.find((call) => String(call[0]).includes('messages/send'))
  expect(send).toBeDefined()
  const init = send?.[1]
  expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer access-1')
  const payload = JSON.parse(init?.body as string)
  expect(decode(payload.raw)).toContain('To: to@example.com')
})

it('says why Gmail refused the message', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, _init?: RequestInit) => {
      if (String(url).includes('oauth2')) {
        return new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response('{"error":{"message":"Invalid recipient"}}', { status: 400 })
    }),
  )

  await expect(gmail(env())(letter(), 1000)).rejects.toThrow(/Gmail refused the message: 400/)
})

it('will not send without the credentials or a recipient', async () => {
  await expect(gmail(env({ GMAIL_REFRESH_TOKEN: '' }))(letter(), 1000)).rejects.toThrow(
    'Mail unavailable',
  )
  await expect(gmail(env())(letter({ recipient: null }), 1000)).rejects.toThrow('Mail unavailable')
})
