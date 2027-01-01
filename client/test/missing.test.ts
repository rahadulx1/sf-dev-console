import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingFromFailures } from '../src/modules/orgDeploy/missing.ts';

const from = (...problems: string[]) => missingFromFailures(problems.map((problem) => ({ problem })));

test('reads the component a validation failure names', () => {
  assert.deepEqual(from('In field: field - no CustomField named Account.Tier__c found'), [{ type: 'CustomField', fullName: 'Account.Tier__c' }]);
  assert.deepEqual(from('no CustomObject named Invoice__c found.'), [{ type: 'CustomObject', fullName: 'Invoice__c' }]);
  assert.deepEqual(from('Invalid type: AccountHelper'), [{ type: 'ApexClass', fullName: 'AccountHelper' }]);
  assert.deepEqual(from('Invalid type: Schema.Invoice__c'), [{ type: 'CustomObject', fullName: 'Invoice__c' }]);
  assert.deepEqual(from("Unable to find Apex action class referenced as 'AccountHelper'."), [{ type: 'ApexClass', fullName: 'AccountHelper' }]);
  assert.deepEqual(from('No MODULE named markup://c:childCard found'), [{ type: 'LightningComponentBundle', fullName: 'childCard' }]);
});

test('names each once and ignores problems it does not understand', () => {
  assert.deepEqual(from('Invalid type: A', 'Invalid type: A', 'Variable does not exist: x'), [{ type: 'ApexClass', fullName: 'A' }]);
  assert.deepEqual(missingFromFailures([{}]), []);
});
