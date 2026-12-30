const { test } = require('node:test');
const assert = require('node:assert');
const { greetingName } = require('../../lib/greetingName');

for (const [typed, greeted] of [
  ['MR JOSEPH T EXAMPLE', 'Joseph'],
  ['Wesley Smith', 'Wesley'],
  ['mrs. jane doe', 'Jane'],
  ['Mr Smith', 'Mr Smith'],
  ['MR J EXAMPLE', 'Mr Example'],
  ['Mr & Mrs Smith', 'Mr & Mrs Smith'],
  ['DR SARAH-JANE COLE', 'Sarah-Jane'],
  ["O'NEIL BYRNE", "O'Neil"],
  ['McKenzie Ray', 'McKenzie'],
  ['J Smith', 'J Smith'],
  ['Mr', 'there'],
  ['  ', 'there'],
  [null, 'there'],
]) test(`${typed} is greeted as ${greeted}`, () => assert.equal(greetingName(typed), greeted));

test('My Account carries the same rule', () => {
  const read = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, '../..', f), 'utf8');
  const lib = read('lib/greetingName.js').match(/const NAME_TITLES[\s\S]*(?=\nmodule\.exports)/)[0].trim();
  assert.ok(read('account.html').includes(lib), 'copy lib/greetingName.js into account.html');
});

test('My Account\'s script has no syntax error (a clashing name breaks the whole page)', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../account.html'), 'utf8');
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new (require('node:vm').Script)(code);
});
