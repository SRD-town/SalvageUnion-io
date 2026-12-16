import { describe, expect, it } from 'bun:test'
import { saveAccount } from 'kithtown/worker/auth'
import { d1Sql } from 'kithtown/worker/d1'
import { KithSite } from '../kithSite'
import { testDb } from '../shared/__tests__/d1'

/** Kith's door in (ADR-070 §6): only a binding that names Kith gets through. */
describe('KithSite', () => {
  const INPUT = {
    discordId: '111111111111111111',
    name: 'Morgan',
    avatarUrl: null,
    kithCampaignId: 'hollow-crown',
    campaignName: 'The Hollow Crown',
    aliases: [],
  }

  it('refuses a binding that does not name Kith', async () => {
    const site = new KithSite({ props: {} } as never, { SHARED: testDb() } as never)
    await expect(site.provision(INPUT)).rejects.toThrow('not_kith')
  })

  it('hands Kith’s call on to provisioning', async () => {
    const site = new KithSite({ props: { caller: 'kith' } } as never, { SHARED: testDb() } as never)
    expect(await site.provision({ ...INPUT, discordId: 'nope' })).toEqual({
      ok: false,
      refusal: 'Not a Kith.town account',
    })
  })

  it('keeps a failure’s own text from Kith', async () => {
    const broken = {
      prepare: () => {
        throw new Error('D1_ERROR: database is locked')
      },
    }
    const site = new KithSite({ props: { caller: 'kith' } } as never, { SHARED: broken } as never)
    const logged = console.error
    console.error = () => undefined
    try {
      await expect(site.provision(INPUT)).rejects.toThrow(/^provision_failed$/)
    } finally {
      console.error = logged
    }
  })
})

describe('KithSite.adopt', () => {
  it('refuses a binding that does not name Kith', async () => {
    const site = new KithSite({ props: {} } as never, { SHARED: testDb() } as never)
    await expect(
      site.adopt({ discordId: '111111111111111111', gameId: 'g', kithCampaignId: 'k', aliases: [] })
    ).rejects.toThrow('not_kith')
  })

  it('answers a refusal in words', async () => {
    const site = new KithSite({ props: { caller: 'kith' } } as never, { SHARED: testDb() } as never)
    expect(
      await site.adopt({
        discordId: '111111111111111111',
        gameId: 'g',
        kithCampaignId: 'k',
        aliases: [],
      })
    ).toEqual({ ok: false, refusal: 'They no longer run that Game' })
  })
})

describe('KithSite.account', () => {
  it('refuses a binding that does not name Kith', async () => {
    const site = new KithSite({ props: {} } as never, { SHARED: testDb() } as never)
    await expect(site.account({ discordId: '111111111111111111' })).rejects.toThrow('not_kith')
  })

  it('says whether the Discord id has an account here, and where it is managed', async () => {
    const db = testDb()
    await saveAccount(
      d1Sql(db as never),
      {
        accountId: 'u-1',
        discordId: '111111111111111111',
        testEmail: null,
        name: 'Morgan',
        avatarUrl: null,
        email: null,
      },
      1
    )
    const site = new KithSite({ props: { caller: 'kith' } } as never, { SHARED: db } as never)
    expect(await site.account({ discordId: '111111111111111111' })).toEqual({
      held: true,
      url: 'https://salvageunion.io/build/settings',
    })
    expect(await site.account({ discordId: '222222222222222222' })).toEqual({
      held: false,
      url: 'https://salvageunion.io/build/settings',
    })
    // Somebody without Discord: by their Kith account, as Kith names them, or as an older name.
    await d1Sql(db as never).run(
      "insert into accounts (account_id, discord_id, central_id, name, created_at, updated_at) values ('u-2', null, 'kith:k-2', 'Riley', 1, 1)"
    )
    expect((await site.account({ discordId: 'account:k-2' })).held).toBe(true)
    expect(
      (await site.account({ discordId: '333333333333333333', aliases: ['account:k-2'] })).held
    ).toBe(true)
    expect((await site.account({ discordId: 'account:u-2' })).held).toBe(false)
    // An account here with neither Discord nor a tie: Kith's names never reach it.
    await d1Sql(db as never).run(
      "insert into accounts (account_id, discord_id, central_id, name, created_at, updated_at) values ('u-3', null, null, 'Sam', 1, 1)"
    )
    expect((await site.account({ discordId: 'account:u-3' })).held).toBe(false)
    expect(
      await site.provision({
        discordId: 'account:u-3',
        name: 'Sam',
        avatarUrl: null,
        kithCampaignId: 'hollow-crown',
        campaignName: 'The Hollow Crown',
      })
    ).toEqual({
      ok: false,
      refusal: 'Not a Kith.town account',
    })
  })
})

describe('KithSite.seat and seated', () => {
  const SEAT = {
    discordId: '111111111111111111',
    name: 'Riley',
    avatarUrl: null,
    aliases: [],
    kithCampaignId: 'k',
    gm: '2',
  }

  it('refuse a binding that does not name Kith', async () => {
    const site = new KithSite({ props: {} } as never, { SHARED: testDb() } as never)
    await expect(site.seat(SEAT)).rejects.toThrow('not_kith')
    expect(() => site.seated(SEAT)).toThrow('not_kith')
  })

  it('answer in words, and say who is seated', async () => {
    const site = new KithSite({ props: { caller: 'kith' } } as never, { SHARED: testDb() } as never)
    expect(await site.seat(SEAT)).toEqual({
      ok: false,
      refusal: 'No Game here is linked to that Kith table',
    })
    expect(await site.seated(SEAT)).toEqual({ seated: false, gm: null })
  })
})
