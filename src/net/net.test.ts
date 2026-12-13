/** LAN play: permissions + a host and two phones over the in-memory transport. */
import { describe, expect, it } from 'vitest'
import { showcase } from '../engine/testkit'
import { usePlayer } from '../player/store'
import { useClient } from './client'
import { useHost } from './host'
import { checkClientAction } from './permissions'
import { memoryHub, newRoomCode, normalizeCode } from './transport'

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('permissions', () => {
  const adv = showcase()
  usePlayer.getState().start(adv, { seed: 1, mode: 'dm' })
  const run = usePlayer.getState().run!
  it('players act only for their own characters; story moves are proposals when approval is on', () => {
    expect(checkClientAction(run, [], { type: 'useItem', characterId: 'brann', itemId: 'torch' }, true)).toMatchObject({ ok: false })
    expect(checkClientAction(run, ['mira'], { type: 'useItem', characterId: 'brann', itemId: 'torch' }, true)).toMatchObject({ ok: false })
    expect(checkClientAction(run, ['brann'], { type: 'useItem', characterId: 'brann', itemId: 'torch' }, true)).toEqual({ ok: true, propose: false })
    expect(checkClientAction(run, ['brann'], { type: 'takeChoice', choiceId: 'x', actorIds: ['brann'] }, true)).toEqual({ ok: true, propose: true })
    expect(checkClientAction(run, ['brann'], { type: 'takeChoice', choiceId: 'x', actorIds: ['brann'] }, false)).toEqual({ ok: true, propose: false })
    expect(checkClientAction(run, ['brann'], { type: 'takeChoice', choiceId: 'x', actorIds: ['mira'] }, false)).toMatchObject({ ok: false })
    expect(checkClientAction(run, ['brann'], { type: 'advanceBeat' }, false)).toMatchObject({ ok: false })
    expect(checkClientAction(run, ['brann'], { type: 'dmJump', groupId: 'g1', nodeId: 'start', runOnEnter: true }, false)).toMatchObject({ ok: false })
    expect(checkClientAction(run, ['brann'], { type: 'combatAct', actorId: 'brann', act: 'defend' }, true)).toEqual({ ok: true, propose: false })
  })
  it('room codes are 6 readable characters', () => {
    const c = newRoomCode()
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    expect(normalizeCode(' ab-c12 3x ')).toBe('ABC123')
  })
})

describe('hosted session', () => {
  it('join, claim, propose → approve, direct actions, rejections, kick', async () => {
    const hub = memoryHub()
    usePlayer.getState().start(showcase(), { seed: 1, mode: 'dm' })
    await useHost.getState().start({ code: 'TEST42', transport: hub.connect() })
    expect(useHost.getState().status).toBe('live')

    await useClient.getState().join('TEST42', 'Alex', { transport: hub.connect() })
    await flush()
    const c = () => useClient.getState()
    expect(c().status).toBe('joined')
    expect(c().run?.groups[0].nodeId).toBe('start')
    expect(useHost.getState().lobby.players).toMatchObject([{ name: 'Alex', online: true }])

    c().claim('mira')
    await flush()
    expect(c().mine()).toEqual(['mira'])
    c().claim('mira') // already hers; nobody else can take it either
    await flush()

    // a choice becomes a proposal
    c().act({ type: 'takeChoice', choiceId: 'c-river', actorIds: ['mira'] })
    await flush()
    expect(c().notice).toBeUndefined()
    const prop = useHost.getState().lobby.proposals[0]
    expect(prop.label).toBe('Take the river road')
    expect(prop.voters).toEqual([c().clientId])
    expect(c().lobby?.proposals).toHaveLength(1)
    useHost.getState().approve(prop.id)
    await flush()
    expect(usePlayer.getState().run!.groups[0].nodeId).toBe('river')
    expect(c().run!.groups[0].nodeId).toBe('river')

    // not hers → rejected with a reason
    c().act({ type: 'useItem', characterId: 'brann', itemId: 'torch' })
    await flush()
    expect(c().notice).toMatch(/not your character/)

    // approval off → choices apply at once
    useHost.getState().setApproval(false)
    await flush()
    const back = usePlayer.getState().adventure!.nodes.find((n) => n.id === 'river')!.choices.find((x) => x.resolution.type === 'goto' && x.resolution.to === 'start')!
    c().act({ type: 'takeChoice', choiceId: back.id, actorIds: ['mira'] })
    await flush()
    expect(c().run!.groups[0].nodeId).toBe('start')

    // private messages: only the target hears the DM; notes go only to the DM
    await useClient.getState().join('TEST42', 'Alex', { transport: hub.connect() }) // reconnect keeps the claim
    await flush()
    expect(c().mine()).toEqual(['mira'])
    useHost.getState().whisper(c().clientId, 'You notice a trapdoor.')
    await flush()
    expect(c().whispers.at(-1)).toMatchObject({ from: 'dm', text: 'You notice a trapdoor.' })
    expect(c().unread).toBe(1)
    expect(JSON.stringify(c().run)).not.toContain('trapdoor')
    c().noteToDm('I pocket the gem.')
    await flush()
    expect(useHost.getState().whispers.at(-1)).toMatchObject({ to: 'dm', text: 'I pocket the gem.' })
    expect(useHost.getState().unread).toBe(1)

    // muted: no votes, typed actions or notes; their votes are dropped
    useHost.getState().setApproval(true)
    c().act({ type: 'tryCommand', text: 'search the bed', actorIds: ['mira'] })
    await flush()
    expect(useHost.getState().lobby.proposals).toMatchObject([{ custom: true, voters: [c().clientId] }])
    useHost.getState().mute(c().clientId, true)
    await flush()
    expect(useHost.getState().lobby.proposals).toEqual([])
    c().act({ type: 'tryCommand', text: 'search again', actorIds: ['mira'] })
    c().noteToDm('let me talk')
    await flush()
    expect(c().notice).toMatch(/muted/)
    expect(useHost.getState().lobby.proposals).toEqual([])
    expect(useHost.getState().whispers.at(-1)?.text).not.toBe('let me talk')
    useHost.getState().mute(c().clientId, false)
    useHost.getState().setApproval(false)
    await flush()

    // making a character from a phone (when the adventure allows it) claims it for that phone
    usePlayer.getState().adventure!.settings.allowPlayerCharacterCreation = true
    useClient.getState().createCharacter({ name: 'Tess', classId: 'rogue', bonus: { DEX: 1 } })
    await flush()
    const tess = c().mine().find((id) => id.startsWith('pc-tess'))
    expect(tess).toBeTruthy()
    expect(c().run!.characters[tess!].name).toBe('Tess')
    usePlayer.getState().adventure!.settings.allowPlayerCharacterCreation = false

    // DM reassigns, then kicks
    const id = c().clientId
    useHost.getState().assign('brann', id)
    await flush()
    expect(c().mine()).toEqual(expect.arrayContaining(['brann', 'mira']))
    useHost.getState().kick(id)
    await flush()
    expect(c().status).toBe('kicked')
    expect(useHost.getState().lobby.players).toEqual([])
    useHost.getState().stop()
  })
})

describe('relay settings', () => {
  it('accepts a pasted ICE servers array (JSON or the JS form providers show) and round-trips it in links', async () => {
    const { parseRelay, encodeTurn, decodeTurn, explainNetError } = await import('./transport')
    const metered = `[
      { "urls": "stun:stun.relay.metered.ca:80" },
      { "urls": "turn:standard.relay.metered.ca:80", "username": "abc", "credential": "xyz" },
      { "urls": "turn:standard.relay.metered.ca:443?transport=tcp", "username": "abc", "credential": "xyz" },
      { "urls": "turns:standard.relay.metered.ca:443?transport=tcp", "username": "abc", "credential": "xyz" },
    ]`
    const r = parseRelay(metered)
    expect(r.ok && r.servers.length).toBe(4)
    const js = parseRelay(`iceServers: [{ urls: 'turn:a.example:80', username: 'u', credential: 'p' }];`)
    expect(js.ok && js.servers[0]).toEqual({ urls: 'turn:a.example:80', username: 'u', credential: 'p' })
    expect(parseRelay('{"iceServers":[{"urls":["turn:a.example:80","turns:a.example:443"]}]}').ok).toBe(true)
    const dashboardJs = `const iceServers = [
  {
    urls: "stun:stun.relay.metered.ca:80",
  },
  {
    urls: "turn:global.relay.metered.ca:80",
    username: "u1",
    credential: "p1",
  },
  {
    urls: "turns:global.relay.metered.ca:443?transport=tcp",
    username: "u1",
    credential: "p1",
  },
];`
    const d = parseRelay(dashboardJs)
    expect(d.ok && d.servers.length).toBe(3)
    expect(d.ok && d.servers[2]).toEqual({ urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'u1', credential: 'p1' })
    expect(parseRelay('').ok).toBe(true)
    expect(parseRelay('hello').ok).toBe(false)
    expect(parseRelay('[{"urls":"stun:only.example:3478"}]').ok).toBe(false) // a relay needs turn:
    expect(parseRelay('[{"urls":"https://evil.example"}]').ok).toBe(false)
    if (!r.ok) throw new Error()
    expect(decodeTurn(encodeTurn(r.servers))).toEqual(r.servers)
    expect(decodeTurn('garbage!!')).toBeUndefined()
    expect(decodeTurn(btoa(JSON.stringify({ urls: 'turn:old.example:80' })))).toEqual([{ urls: 'turn:old.example:80' }]) // old single-server links
    expect(explainNetError('could not connect to peer X after exchanging SDP; configure TURN', 'host')).toMatch(/relay/)
  })
})
