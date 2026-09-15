/**
 * TFD patch check:  cd web && bun test src/features/pricing/lib/tfd-patch.test.ts
 *
 * Both assertions below are about things that were WRONG on a public page, and both
 * fail silently if the patch is reverted — no error, just fiction back on the site.
 */
import { describe, expect, it } from 'bun:test'

import type { PricingModel } from '../types'
import { buildRateLimits, buildSupportedParameters } from './mock-stats'

const model = (over: Partial<PricingModel>): PricingModel =>
  ({ id: 1, model_name: 'x', quota_type: 1, enable_groups: ['default'], ...over }) as PricingModel

describe('TFD patch', () => {
  it('publishes no invented rate limits', () => {
    // Upstream returned seededRandom() numbers here and the UI printed them as our quota.
    for (const name of ['ltx-2.5', 'minimax-h3', 'qwen-image', 'qwen3.8-27b']) {
      expect(buildRateLimits(model({ model_name: name }))).toEqual([])
    }
  })

  it('documents a per-second video model with the video parameters', () => {
    const ltx = model({
      model_name: 'ltx-2.5',
      billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
    } as Partial<PricingModel>)
    const names = buildSupportedParameters(ltx).map((p) => p.name)
    expect(names).toContain('image_reference')   // the field this whole patch exists for
    expect(names).toContain('seconds')
    expect(names).not.toContain('temperature')   // upstream gave video models the chat contract
    expect(names).not.toContain('fps')           // and our endpoint takes none of these
    expect(names).not.toContain('duration')
  })

  it('leaves chat and image models alone', () => {
    expect(buildSupportedParameters(model({ model_name: 'qwen3.8-27b' })).map((p) => p.name))
      .toContain('temperature')
    expect(buildSupportedParameters(model({ model_name: 'qwen-image' })).map((p) => p.name))
      .toContain('size')
  })
})
