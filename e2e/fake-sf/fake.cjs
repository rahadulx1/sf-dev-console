// A stand-in for the Salesforce CLI. It answers the commands the server sends with canned
// results and records every call, so tests can assert on what would have reached an org.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ORGS = require('./fixtures/orgs.json');

const dir = process.env.FAKE_SF_DIR;
const argv = process.argv.slice(2).filter((arg) => arg !== '--json');
const words = [];
const flags = {};
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (!arg.startsWith('--')) {
    if (!Object.keys(flags).length) words.push(arg);
    continue;
  }
  const next = argv[i + 1];
  if (next !== undefined && !next.startsWith('--')) {
    flags[arg.slice(2)] = next;
    i++;
  } else flags[arg.slice(2)] = true;
}
const command = words.join(' ') || (flags.version ? '--version' : '');

function log(entry) {
  fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify(entry) + '\n');
}

function control() {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'control.json'), 'utf8'));
  } catch {
    return {};
  }
}

const orgId = flags['target-org'];
const org = ORGS[orgId] || Object.values(ORGS).find((o) => o.username === orgId) || ORGS.dev;

log({ command, args: argv });
process.on('SIGTERM', () => {
  log({ command, event: 'killed' });
  process.exit(143);
});

if (command === '--version') {
  process.stdout.write('@salesforce/cli/2.0.0-fake\n');
  process.exit(0);
}

const FIELDS = [
  { name: 'Id', label: 'Record ID', type: 'id' },
  { name: 'Name', label: 'Account Name', type: 'string', createable: true, updateable: true, length: 255 },
  { name: 'NumberOfEmployees', label: 'Employees', type: 'integer', createable: true, updateable: true, nillable: true },
  { name: 'IsActive__c', label: 'Active', type: 'boolean', createable: true, updateable: true },
];

const record = (id, name) => ({ attributes: { type: 'Account' }, Id: id, Name: name });

const LOGS = [
  { Id: '07L000000000001AAA', LogUser: { Name: 'Ada Admin' }, Operation: '/apex/run', Status: 'Success', StartTime: '2026-06-01T10:00:00.000Z', DurationMilliseconds: 42, LogLength: 2048, Request: 'Api' },
];

const components = (type) =>
  ({
    ApexClass: ['AccountService', 'NewHelper', `${org.only}Class`, ...(org.alias === 'dev' ? ['AccountHelper'] : [])],
    CustomObject: ['Account', `${org.only}__c`],
    LightningComponentBundle: [`${org.only}LightningComponentBundle`, 'accountCard'],
    CustomField: ['Account.Tier__c'],
  })[type] || [`${org.only}${type}`];

const IDS = { accountCard: '0Rb000000000001', 'Account.Tier__c': '00N000000000001' };

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function retrieve() {
  const out = flags['target-metadata-dir'];
  if (!flags.unzip) {
    // A minimal empty ZIP archive, enough for a download.
    write(path.join(out, flags['zip-file-name'] || 'unpackaged.zip'), Buffer.from('504b0506000000000000000000000000000000000000', 'hex'));
    return {};
  }
  const classes = path.join(out, 'unpackaged', 'classes');
  const apex = (name, body) => {
    write(path.join(classes, `${name}.cls`), `public class ${name} {\n  ${body}\n}\n`);
    write(path.join(classes, `${name}.cls-meta.xml`), '<?xml version="1.0"?>\n<ApexClass/>\n');
  };
  const source = org.alias === 'dev';
  apex('AccountService', source ? "String origin = 'source';" : "String origin = 'target';");
  apex(source ? 'NewHelper' : 'LegacyHelper', 'Integer value = 1;');
  // `accountCard` imports `AccountHelper`, which reads `Account.Tier__c`. Only dev has the last two,
  // unless `dependencyDiffers` gives uat its own version of the class. Written only when asked for.
  const manifest = fs.readFileSync(flags.manifest, 'utf8');
  const asked = (member) => manifest.includes(`<members>${member}</members>`);
  if (asked('accountCard') && source) {
    const lwc = path.join(out, 'unpackaged', 'lwc', 'accountCard');
    write(path.join(lwc, 'accountCard.js'), "import load from '@salesforce/apex/AccountHelper.load';\n");
    write(path.join(lwc, 'accountCard.js-meta.xml'), '<?xml version="1.0"?>\n<LightningComponentBundle/>\n');
  }
  if (asked('AccountHelper') && (source || control().dependencyDiffers)) apex('AccountHelper', source ? 'Integer limit = 2;' : 'Integer limit = 1;');
  if (asked('Account.Tier__c') && source) {
    write(path.join(out, 'unpackaged', 'objects', 'Account.object'), '<CustomObject><fields><fullName>Tier__c</fullName><type>Text</type></fields></CustomObject>\n');
  }
  if (manifest.includes('<name>Profile</name>') && source) write(path.join(out, 'unpackaged', 'profiles', 'Admin.profile'), '<Profile><userPermissions><name>ApiEnabled</name></userPermissions></Profile>\n');
  write(path.join(out, 'unpackaged', 'package.xml'), '<Package/>\n');
  return { status: 'Succeeded', success: true };
}

// `validationFails` makes the report name a class the destination does not have.
const report = () => control().validationFails ? {
  id: flags['job-id'],
  done: true,
  success: false,
  status: 'Failed',
  numberComponentErrors: 1,
  details: { componentFailures: [{ componentType: 'LightningComponentBundle', fullName: 'accountCard', problem: 'Invalid type: AccountHelper' }] },
} : ({
  id: flags['job-id'],
  done: true,
  success: true,
  status: 'Succeeded',
  numberComponentsDeployed: 2,
  numberComponentsTotal: 2,
  numberComponentErrors: 0,
});

const handlers = {
  // `thirdOrg` adds a `qa` sandbox, for tests that need a second possible target.
  // `longName` makes the first org an unaliased one with a long username.
  'org list': () => {
    if (control().longName) return { nonScratchOrgs: [{ ...ORGS.dev, alias: undefined, username: control().longName }, ORGS.uat], scratchOrgs: [] };
    const orgs = control().thirdOrg ? [...Object.values(ORGS), { ...ORGS.uat, alias: 'qa', username: 'qa@example.com' }] : Object.values(ORGS);
    return { nonScratchOrgs: control().noOrgs ? [] : orgs, scratchOrgs: [] };
  },
  // Like the real CLI, `org display` does not say whether the org is a sandbox.
  'org display': () => ({ id: org.orgId, username: org.username, instanceUrl: org.instanceUrl, connectedStatus: 'Connected', apiVersion: org.apiVersion, alias: org.alias }),
  'org open': () => ({ url: `${org.instanceUrl}/secur/frontdoor.jsp` }),
  'org login web': () => ({}),
  'limits api display': () => [{ name: org.limitName, max: 15000, remaining: 14000 }],
  'package installed list': () => [{ SubscriberPackageId: '033000000000001', SubscriberPackageName: org.packageName, SubscriberPackageNamespace: 'acme', SubscriberPackageVersionName: 'Spring' }],
  'apex list log': () => LOGS,
  'apex get log': () => [{ log: 'USER_DEBUG|[1]|DEBUG|hello from the log' }],
  'data query': () => {
    const query = String(flags.query || '');
    if (/FROM MetadataComponentDependency/.test(query)) {
      // Salesforce does not allow this object to be filtered by component name.
      if (/MetadataComponentName\s*(IN|=)/.test(query)) {
        process.stdout.write(JSON.stringify({ status: 1, message: 'field MetadataComponentName can not be filtered' }));
        process.exit(1);
      }
      if (control().dependencyQueryFails) {
        process.stdout.write(JSON.stringify({ status: 1, message: 'sObject type MetadataComponentDependency is not supported' }));
        process.exit(1);
      }
      if (!query.includes("'0Rb000000000001'")) return { records: [] };
      const needs = (id, type, name) => ({ MetadataComponentId: '0Rb000000000001', MetadataComponentType: 'LightningComponentBundle', MetadataComponentName: 'accountCard', RefMetadataComponentId: id, RefMetadataComponentType: type, RefMetadataComponentName: name, RefMetadataComponentNamespace: null });
      return { records: [needs('01p000000000009', 'ApexClass', 'AccountHelper'), needs('00N000000000001', 'CustomField', 'Tier')] };
    }
    // `testRun` is the state of a run someone else started; `testRunsFail` refuses the query.
    if (/FROM ApexTestRunResult/.test(query)) {
      if (control().testRunsFail) {
        process.stdout.write(JSON.stringify({ status: 1, message: 'sObject type ApexTestRunResult is not supported' }));
        process.exit(1);
      }
      const run = control().testRun;
      return { records: run ? [{ Id: '05m000000000001AAA', AsyncApexJobId: '707000000000001AAA', StartTime: '2026-06-01T10:00:00.000+0000', EndTime: null, User: { Name: 'Grace Hopper' }, ...run }] : [] };
    }
    if (/count\(\)/i.test(query)) return { totalSize: 7, records: [] };
    if (/FROM Flow\b/i.test(query)) {
      return { records: [{ Id: '301000000000001', Definition: { DeveloperName: 'Welcome_Flow' }, MasterLabel: 'Welcome Flow', VersionNumber: 3, Status: 'Active', ProcessType: 'AutoLaunchedFlow', LastModifiedDate: '2026-05-01T00:00:00.000Z' }] };
    }
    if (/FROM EntityDefinition/i.test(query)) return { records: [{ QualifiedApiName: 'ApexClass' }] };
    const records = [record('001000000000001AAA', `${org.only} Account One`), record('001000000000002AAA', `${org.only} Account Two`)];
    return { totalSize: records.length, done: true, records };
  },
  'data get record': () => ({ attributes: { type: 'Account' }, Id: flags['record-id'], Name: `${org.only} Account One`, NumberOfEmployees: 10, IsActive__c: true }),
  'data update record': () => ({ id: flags['record-id'], success: true, errors: [] }),
  'data delete record': () => ({ id: flags['record-id'], success: true, errors: [] }),
  'sobject list': () => ['Account', 'Contact', `${org.only}__c`],
  'sobject describe': () => ({ name: flags.sobject, label: flags.sobject, custom: String(flags.sobject).endsWith('__c'), fields: FIELDS }),
  'org list metadata-types': () => ({
    metadataObjects: [
      { xmlName: 'ApexClass', directoryName: 'classes', suffix: 'cls' },
      { xmlName: 'CustomObject', directoryName: 'objects', suffix: 'object', childXmlNames: ['CustomField', 'ValidationRule'] },
      { xmlName: 'LightningComponentBundle', directoryName: 'lwc' },
      { xmlName: 'Profile', directoryName: 'profiles', suffix: 'profile' },
    ],
  }),
  'org list metadata': () =>
    components(flags['metadata-type']).map((fullName) => ({ fullName, type: flags['metadata-type'], id: IDS[fullName] || `id_${fullName}` })),
  'project retrieve preview': () => ({ toRetrieve: [], conflicts: [] }),
  'project retrieve start': retrieve,
  'project deploy preview': () => ({ toDeploy: [{ fullName: 'AccountService', type: 'ApexClass' }] }),
  'project deploy validate': () => ({ id: '0Af000000000001AAA', status: 'Pending' }),
  'project deploy start': () => (flags['metadata-dir'] && flags.wait ? { id: '0Af000000000003AAA', status: 'Succeeded', success: true } : { id: '0Af000000000002AAA', status: 'Pending' }),
  'project deploy report': report,
  'project deploy quick': () => ({ id: '0Af000000000004AAA', status: 'Pending' }),
  'project deploy cancel': () => ({ id: flags['job-id'], status: 'Canceling' }),
  // A script containing BROKEN fails to compile.
  'apex run': () =>
    stdin.includes('BROKEN')
      ? { success: false, compiled: false, compileProblem: 'Variable does not exist: BROKEN', logs: '' }
      : { success: true, compiled: true, logs: `USER_DEBUG|[3]|DEBUG|ran against ${org.alias}` },
  'apex run test': () => ({ summary: { outcome: 'Passed', testsRan: 3, passing: 3, failing: 0, skipped: 0, testRunCoverage: '84%' }, tests: [] }),
};

const handler = handlers[command];
if (!handler) {
  process.stdout.write(JSON.stringify({ status: 1, message: `fake sf has no fixture for: ${command || argv.join(' ')}` }));
  process.exit(1);
}

let stdin = '';
const readsStdin = command === 'apex run';
function answer() {
  if (stdin) log({ command, stdin });
  const { delay = {} } = control();
  const wait = delay[`${org.alias}:${command}`] ?? delay[command] ?? 0;
  setTimeout(() => process.stdout.write(JSON.stringify({ status: 0, result: handler() })), wait);
}
if (readsStdin) {
  process.stdin.on('data', (chunk) => (stdin += chunk));
  process.stdin.on('end', answer);
} else answer();
