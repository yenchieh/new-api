/**
 * TFD patch check:  cd web && bun test src/features/pricing/lib/tfd-patch.test.ts
 *
 * Both assertions below are about things that were WRONG on a public page, and both
 * fail silently if the patch is reverted — no error, just fiction back on the site.
 */
import { describe, expect, it } from 'bun:test'

import type { PricingModel } from '../types'
import { endpointsForModel } from './api-endpoints'
import { apiCategoryOf, buildRateLimits, buildSupportedParameters } from './mock-stats'
import { getFixedPriceUnit } from './model-helpers'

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

  // Card 89: the server says `openai` for every model on an OpenAI-type channel,
  // so the API tab showed a chat sample for speech, image, edit and video models.
  const GENERIC = { openai: { path: '/v1/chat/completions', method: 'POST' } }
  const paths = (m: PricingModel) => endpointsForModel(m, GENERIC).map((e) => e.path)

  it('documents a text-to-speech model with the speech endpoint and parameters', () => {
    const tts = model({
      model_name: 'qwen3-tts',
      tags: 'audio,text-to-speech,繁中,實測數據',
      supported_endpoint_types: ['openai'],
    })
    expect(apiCategoryOf(tts)).toBe('audio')
    expect(paths(tts)).toEqual(['/v1/audio/speech'])
    const names = buildSupportedParameters(tts).map((p) => p.name)
    expect(names).toContain('input')
    expect(names).toContain('voice')
    expect(names).not.toContain('temperature')
    expect(names).not.toContain('messages')
  })

  it('routes image, image-edit and video models to their own endpoints', () => {
    const gen = model({ model_name: 'qwen-image', tags: 'image,text-to-image', supported_endpoint_types: ['openai'] })
    const edit = model({ model_name: 'qwen-image-edit', tags: 'image,image-edit', supported_endpoint_types: ['openai'] })
    const vid = model({ model_name: 'ltx-2.5', tags: 'video,text-to-video,audio,首幀', supported_endpoint_types: ['openai'] })
    expect(paths(gen)).toEqual(['/v1/images/generations'])
    expect(paths(edit)).toEqual(['/v1/images/edits'])
    expect(paths(vid)).toEqual(['/v1/videos'])
    expect(buildSupportedParameters(edit).map((p) => p.name)).toContain('image')
  })

  it('documents a speech-to-text model with the transcription endpoint, not speech', () => {
    // card 90: first tag stays `audio` (Model Square filter), `speech-to-text` picks the contract.
    const asr = model({
      model_name: 'qwen3-asr',
      tags: 'audio,speech-to-text,繁中,實測數據',
      supported_endpoint_types: ['openai'],
    })
    expect(apiCategoryOf(asr)).toBe('transcription')
    expect(paths(asr)).toEqual(['/v1/audio/transcriptions'])
    expect(buildSupportedParameters(asr).map((p) => p.name)).toContain('file')
    expect(buildSupportedParameters(asr).map((p) => p.name)).not.toContain('voice')
  })

  it('a video model that also carries an audio tag is video, not speech', () => {
    const h3 = model({ model_name: 'minimax-h3', tags: 'video,text-to-video,image-to-video,audio,首幀', supported_endpoint_types: ['openai'] })
    expect(apiCategoryOf(h3)).toBe('video')
    expect(paths(h3)).toEqual(['/v1/videos'])
  })

  it('keeps the chat endpoint for chat models and a specific server type as-is', () => {
    const chat = model({ model_name: 'qwen3.8-27b', tags: 'chat,low-latency', supported_endpoint_types: ['openai'] })
    expect(paths(chat)).toEqual(['/v1/chat/completions'])
    const claude = model({ model_name: 'claude-tts-hypothetical', tags: 'audio', supported_endpoint_types: ['anthropic'] })
    expect(endpointsForModel(claude, { anthropic: { path: '/v1/messages', method: 'POST' } }).map((e) => e.path))
      .toEqual(['/v1/messages'])
    // no server path at all -> nothing to show, same as upstream
    expect(endpointsForModel(chat, {})).toEqual([])
  })

  it('resolves the fixed-price unit from the seconds usage schema', () => {
    const h3 = model({
      model_name: 'minimax-h3',
      billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
    } as Partial<PricingModel>)
    expect(getFixedPriceUnit(h3)).toBe('second')
    expect(getFixedPriceUnit(model({ model_name: 'qwen-image' }))).toBe('request')
  })

  it('leaves chat and image models alone', () => {
    expect(buildSupportedParameters(model({ model_name: 'qwen3.8-27b' })).map((p) => p.name))
      .toContain('temperature')
    expect(buildSupportedParameters(model({ model_name: 'qwen-image' })).map((p) => p.name))
      .toContain('size')
  })
})
