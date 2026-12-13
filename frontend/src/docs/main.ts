/**
 * The API reference at `/docs/`: Swagger UI over the backend's own OpenAPI
 * description, restyled in the booking page's tokens (see docs.css).
 */
import SwaggerUI from 'swagger-ui-dist/swagger-ui-es-bundle.js'
import 'swagger-ui-dist/swagger-ui.css'
import { uuid } from '../lib/uuid'
import './docs.css'

interface Parameter {
  name: string
  in: string
  example?: unknown
}

interface Spec {
  paths: Record<string, Record<string, { parameters?: Parameter[] }>>
}

/**
 * Each visit gets its own example Idempotency-Key, so "Try it out" doesn't
 * replay a booking someone else made with the published example.
 */
function freshIdempotencyKey(spec: Spec) {
  for (const operation of Object.values(spec.paths).flatMap((path) => Object.values(path))) {
    for (const param of operation.parameters ?? []) {
      if (param.in === 'header' && param.name.toLowerCase() === 'idempotency-key') param.example = uuid()
    }
  }
}

async function start(root: HTMLElement) {
  try {
    const response = await fetch('/api/openapi.json')
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const spec = (await response.json()) as Spec
    freshIdempotencyKey(spec)

    root.replaceChildren()
    SwaggerUI({
      domNode: root,
      spec,
      deepLinking: true,
      defaultModelsExpandDepth: 0,
      defaultModelExpandDepth: 2,
      displayRequestDuration: true,
      tryItOutEnabled: true,
      syntaxHighlight: { activated: true, theme: 'agate' },
    })
  } catch (err) {
    const status = root.querySelector('.docs__status')!
    const reason = err instanceof Error ? err.message : 'unknown error'
    status.textContent = `Couldn't load the API description (${reason}). Is the backend running?`
    status.setAttribute('data-error', 'true')
  }
}

void start(document.getElementById('swagger-ui')!)
