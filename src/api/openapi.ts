import type { Config } from '../config.ts';

const addrParam = { name: 'address', in: 'path', required: true, schema: { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$' }, description: 'EVM address (0x + 40 hex).' };
const blockParam = { name: 'block', in: 'query', required: false, schema: { type: 'integer', minimum: 0 }, description: 'Pin the response to a block height for reproducibility.' };
const errors = {
  '401': { $ref: '#/components/responses/Unauthorized' }, '403': { $ref: '#/components/responses/Forbidden' }, '422': { $ref: '#/components/responses/Invalid' }, '429': { $ref: '#/components/responses/RateLimited' },
};
const ok = (desc: string, schema: string) => ({ description: desc, headers: { 'X-RateLimit-Limit': { schema: { type: 'integer' } }, 'X-RateLimit-Remaining': { schema: { type: 'integer' } }, 'X-RateLimit-Reset': { schema: { type: 'integer' } } }, content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } } });

export function openApiDocument(cfg: Config): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'ChainWatch read-only API', version: '1.0.0',
      description: 'Read-only blockchain analytics and contract risk indicators for one EVM network. No transaction building, signing or broadcasting is possible. Results are risk information, not audits and not investment advice. Responses state their data class (synthetic fixture or live RPC).',
    },
    servers: [{ url: '/', description: `Network: ${cfg.networkName} (chain ${cfg.chainId})` }],
    security: [{ bearerKey: [] }],
    paths: {
      '/v1/address/{address}': { get: { operationId: 'getAddress', summary: 'Address summary, recent transactions and linked third-party reports', security: [{ bearerKey: [] }], parameters: [addrParam, blockParam], responses: { '200': ok('Address information', 'AddressResponse'), ...errors } } },
      '/v1/contract/{address}/analysis': { get: { operationId: 'getContractAnalysis', summary: 'Verification status, privilege matrix and findings', parameters: [addrParam, blockParam], responses: { '200': ok('Contract analysis', 'AnalysisResponse'), '404': { $ref: '#/components/responses/NotFound' }, ...errors } } },
      '/v1/tx/{hash}': { get: { operationId: 'getTransaction', summary: 'Transaction and decoded token transfers', parameters: [{ name: 'hash', in: 'path', required: true, schema: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$' } }], responses: { '200': ok('Transaction', 'TxResponse'), '404': { $ref: '#/components/responses/NotFound' }, ...errors } } },
      '/v1/address/{address}/indicators': { get: { operationId: 'getIndicators', summary: 'Explainable risk indicators and verdict', parameters: [addrParam, blockParam], responses: { '200': ok('Indicators', 'IndicatorsResponse'), ...errors } } },
      '/v1/contract/{address}/report': { get: { operationId: 'getSecurityReport', summary: 'Complete security report with reproducibility stamp', parameters: [addrParam, blockParam], responses: { '200': ok('Security report', 'ReportResponse'), '404': { $ref: '#/components/responses/NotFound' }, ...errors } } },
    },
    components: {
      securitySchemes: { bearerKey: { type: 'http', scheme: 'bearer', description: 'API key issued from the Developers page (cw_live_ prefix; read-only scopes only).' } },
      responses: {
        Unauthorized: { description: 'Missing, invalid, expired or revoked key', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        Forbidden: { description: 'Key lacks the required scope', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        Invalid: { description: 'Invalid input', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        NotFound: { description: 'Not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        RateLimited: { description: 'Per-key rate limit exceeded', headers: { 'Retry-After': { schema: { type: 'integer' } } }, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      },
      schemas: {
        Error: { type: 'object', required: ['error'], properties: { error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string' }, message: { type: 'string' } } } } },
        Meta: { type: 'object', properties: { chainId: { type: 'integer' }, network: { type: 'string' }, blockHeight: { type: 'integer' }, dataClass: { type: 'string', enum: ['synthetic-fixture', 'live-rpc'] }, disclaimer: { type: 'string' } } },
        Stamp: { type: 'object', properties: { chainId: { type: 'integer' }, blockHeight: { type: 'integer' }, toolVersions: { type: 'object', additionalProperties: { type: 'string' } }, rulesetVersion: { type: 'string' }, indicatorVersion: { type: 'string' }, inputsHash: { type: 'string' } } },
        Indicator: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, level: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'info'] }, plain: { type: 'string' }, origin: { type: 'string', enum: ['on-chain', 'analysis', 'third-party'] }, counted: { type: 'boolean' }, evidence: { type: 'array', items: { type: 'object' } }, falsePositive: { type: 'string' } } },
        AddressResponse: { type: 'object', properties: { meta: { $ref: '#/components/schemas/Meta' }, address: { type: 'object' }, recentTransactions: { type: 'array', items: { type: 'object' } }, reports: { type: 'array', items: { type: 'object' } } } },
        AnalysisResponse: { type: 'object', properties: { meta: { $ref: '#/components/schemas/Meta' }, verification: { type: 'object' }, mode: { type: 'string', enum: ['source', 'bytecode'] }, matrix: { type: 'array', items: { type: 'object' } }, findings: { type: 'array', items: { type: 'object' } }, stamp: { $ref: '#/components/schemas/Stamp' } } },
        TxResponse: { type: 'object', properties: { meta: { $ref: '#/components/schemas/Meta' }, transaction: { type: 'object' }, transfers: { type: 'array', items: { type: 'object' } } } },
        IndicatorsResponse: { type: 'object', properties: { meta: { $ref: '#/components/schemas/Meta' }, verdict: { type: 'string', enum: ['many', 'some', 'few'] }, counts: { type: 'object' }, indicators: { type: 'array', items: { $ref: '#/components/schemas/Indicator' } }, stamp: { $ref: '#/components/schemas/Stamp' } } },
        ReportResponse: { type: 'object', properties: { meta: { $ref: '#/components/schemas/Meta' }, report: { type: 'object' } } },
      },
    },
  };
}
