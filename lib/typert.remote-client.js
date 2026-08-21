import {
  subagentCatalogListResultSchema,
  subagentCatalogReplaceRequestSchema,
  subagentCatalogReplaceResultSchema,
} from './typert.schemas.js'

export const TYPERT_REMOTE = {
  package: 'dsh-custom-subagents',
  descriptors: [
    {
      id: 'dsh-custom-subagents#subagentCatalog/list',
      service: 'subagentCatalog',
      namespace: 'subagentCatalog',
      method: 'list',
      invocation: { kind: 'direct' },
      parameters: [],
      result: {
        mode: 'strict',
        typeSymbol: 'dsh-custom-subagents/types#SubagentCatalogListResult',
        schema: subagentCatalogListResultSchema,
      },
      sourceLocation: { file: 'lib/catalog-gateway.js', line: 1, column: 1 },
    },
    {
      id: 'dsh-custom-subagents#subagentCatalog/replace',
      service: 'subagentCatalog',
      namespace: 'subagentCatalog',
      method: 'replace',
      invocation: { kind: 'direct' },
      parameters: [
        {
          name: 'request',
          wire: 'request',
          source: 'json',
          codec: {
            mode: 'strict',
            typeSymbol: 'dsh-custom-subagents/types#SubagentCatalogReplaceRequest',
            schema: subagentCatalogReplaceRequestSchema,
          },
        },
      ],
      result: {
        mode: 'strict',
        typeSymbol: 'dsh-custom-subagents/types#SubagentCatalogReplaceResult',
        schema: subagentCatalogReplaceResultSchema,
      },
      sourceLocation: { file: 'lib/catalog-gateway.js', line: 1, column: 1 },
    },
  ],
}

export default TYPERT_REMOTE
