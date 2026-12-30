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
