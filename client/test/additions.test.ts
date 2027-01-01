import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowHolds, selectionsAdding } from '../src/modules/orgDeploy/additions.ts';

const row = (type: string, fullName: string, file: string) => ({
  key: fullName, type, fullName, files: [file], sourceExists: true, targetExists: true, status: 'changed' as const,
});
const account = row('CustomObject', 'Account', 'unpackaged/objects/Account.object');

test('an object row the user unticked does not come back with everything when one field is added', () => {
  const result = selectionsAdding(
    [{ type: 'CustomField', members: ['Account.A__c'] }, { type: 'CustomObject', members: ['Account'] }],
    [account],
    [{ type: 'CustomField', fullName: 'Account.Tier__c' }],
  );
  assert.deepEqual(result, [{ type: 'CustomField', members: ['Account.Tier__c'] }]);
});

test('an unticked row that gets nothing added keeps its selection', () => {
  const selections = [{ type: 'CustomField', members: ['Account.A__c'] }];
  assert.deepEqual(selectionsAdding(selections, [account], [{ type: 'ApexClass', fullName: 'B' }]), [
    ...selections,
    { type: 'ApexClass', members: ['B'] },
  ]);
});

test('a dotted name does not make an object row hold an unrelated component', () => {
  assert.equal(rowHolds(account, { type: 'QuickAction', fullName: 'Account.New' }), false);
});
