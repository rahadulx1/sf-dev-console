const LABELS: Record<string, string> = {
  '/api/query': 'SOQL query executed',
  '/api/data/record': 'Record inspected',
  '/api/data/record/update': 'Record updated',
  '/api/data/records/delete': 'Records deleted',
  '/api/tests': 'Apex tests run',
  '/api/apex/execute': 'Anonymous Apex executed',
  '/api/retrievals': 'Metadata retrieval started',
  '/api/manifests/upload': 'Manifest uploaded',
  '/api/orgs/select': 'Active org changed',
  '/api/orgs': 'Authorized orgs loaded',
  '/api/orgs/authorize': 'Org authorized',
  '/api/retrievals/preview': 'Retrieve preview run',
  '/api/retrievals/from-manifest': 'Manifest retrieval started',
  '/api/manifests/preview': 'Manifest generated',
  '/api/data/record-counts': 'Record counts read',
  '/api/deploy/preview': 'Deployment previewed',
  '/api/deploy/quick': 'Quick deploy started',
  '/api/deploy/cancel': 'Deployment cancelled',
  '/api/deploy/start': 'Deployment started',
  '/api/deploy/validate': 'Deployment validated',
};

/** Route patterns whose parameters make the raw path unreadable. */
const PATTERNS: [RegExp, string][] = [
  [/^\/api\/orgs\/:org\/objects\/:name$/, 'Object schema described'],
  [/^\/api\/orgs\/:org\/objects$/, 'Object list loaded'],
  [/^\/api\/orgs\/:org\/metadata\/types$/, 'Metadata types loaded'],
  [/^\/api\/orgs\/:org\/metadata\/:type$/, 'Metadata components loaded'],
  [/^\/api\/orgs\/:org\/logs\/:id$/, 'Debug log opened'],
  [/^\/api\/orgs\/:org\/logs$/, 'Debug logs listed'],
  [/^\/api\/orgs\/:org\/limits$/, 'Org limits read'],
  [/^\/api\/orgs\/:org\/packages$/, 'Installed packages read'],
  [/^\/api\/orgs\/:org\/info$/, 'Org information read'],
  [/^\/api\/orgs\/:org\/open$/, 'Salesforce opened'],
  [/^\/api\/deploy\/:org\/:id$/, 'Deployment status checked'],
  [/^\/api\/saved-sets/, 'Saved selection changed'],
];

export function friendlyOperation(value: string) {
  if (LABELS[value]) return LABELS[value];
  for (const [pattern, label] of PATTERNS) if (pattern.test(value)) return label;
  return value.replace('/api/', '').replaceAll('/', ' · ').replaceAll(':org', 'org').replaceAll(':type', 'type');
}

