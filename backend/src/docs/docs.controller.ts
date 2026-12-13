import { Controller, Get } from '@nestjs/common'
import { openApiDocument } from './openapi.js'

@Controller()
export class DocsController {
  /** `GET /api/openapi.json`: the OpenAPI 3.1 description, rendered by the frontend at `/docs/`. */
  @Get('openapi.json')
  spec() {
    return openApiDocument
  }
}
