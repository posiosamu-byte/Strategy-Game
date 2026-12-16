const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'loppunaytto.html'), 'utf8');
const script = html.match(/<script>\s*([\s\S]*?)\s*<\/script>/)[1];

test('the defeat end screen says You lost and Nice try', () => {
  const elements = {
    'end-title': {textContent: ''},
    'end-message': {textContent: ''},
    'insignia-symbol': {textContent: ''}
  };
  const document = {title: '', getElementById: id => elements[id]};
  const window = {location: {search: '?result=lost'}};
  const context = vm.createContext({
    URLSearchParams,
    document,
    window
  });
  vm.runInContext(script, context);

  assert.equal(elements['end-title'].textContent, 'You lost');
  assert.equal(elements['end-message'].textContent, 'Nice try.');
  assert.equal(document.title, 'Defeat');
});
