import type { PricingModel } from '../types'
import { apiCategoryOf, type ApiCategory } from './mock-stats'
import { replaceModelInPath } from './model-helpers'

export type EndpointInfo = { type: string; path: string; method: string }
export type EndpointMap = Record<string, { path?: string; method?: string }>

// TFD PATCH (card 89). `/api/pricing` reports `supported_endpoint_types` per
// model from the CHANNEL type, so on a gateway whose channels are all
// OpenAI-compatible every model — text-to-speech, image, image edit, video —
// says `openai`, and the API tab rendered `POST /v1/chat/completions` with a
// chat body for all of them. When the server only offers the generic type,
// the modality (tags first, then name — see apiCategoryOf) picks the real
// endpoint. A specific server type (anthropic, gemini, embeddings, …) is
// still trusted as-is.
const MODALITY_ENDPOINT: Partial<Record<ApiCategory, EndpointInfo>> = {
  audio: { type: 'openai-audio-speech', path: '/v1/audio/speech', method: 'POST' },
  transcription: { type: 'openai-audio-transcription', path: '/v1/audio/transcriptions', method: 'POST' },
  image: { type: 'image-generation', path: '/v1/images/generations', method: 'POST' },
  'image-edit': { type: 'openai-image-edit', path: '/v1/images/edits', method: 'POST' },
  video: { type: 'openai-video', path: '/v1/videos', method: 'POST' },
}
const GENERIC_TYPES = new Set(['openai', 'openai-response'])

export function endpointsForModel(
  model: PricingModel,
  endpointMap: EndpointMap
): EndpointInfo[] {
  const types = model.supported_endpoint_types || []
  const fromServer = types
    .map((type) => {
      const info = endpointMap[type] || {}
      let path = info.path || ''
      if (path && path.includes('{model}')) {
        path = replaceModelInPath(path, model.model_name || '')
      }
      return { type, path, method: info.method || 'POST' }
    })
    .filter((e) => Boolean(e.path))

  const override = MODALITY_ENDPOINT[apiCategoryOf(model)]
  if (!override) return fromServer
  if (fromServer.some((e) => !GENERIC_TYPES.has(e.type))) return fromServer
  // Prefer the server's own path for that type when it publishes one.
  const serverPath = endpointMap[override.type]?.path
  return [{ ...override, path: serverPath || override.path }]
}
