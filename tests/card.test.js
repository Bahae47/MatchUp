const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Match the first button with a class, including when two selectors refer to
// the same element. No browser or account database is required.
function article() {
  return {
    set innerHTML(html) {
      this.buttons = Array.from(html.matchAll(/<button class="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g),
        ([, classes, content]) => ({
          classes: classes.split(/\s+/), textContent: content.replace(/<[^>]*>/g, '').trim(), setAttribute() {}
        }));
    },
    querySelector(selector) {
      return this.buttons.find(b => b.classes.includes(selector.slice(1))) || {};
    }
  };
}

test('Balance teams, View requests and Cancel match each open only their own dialog', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const opened = [];
  const context = {
    online: true, document: { createElement: article },
    $: id => ({ showModal: () => opened.push(id) }),
    spotsLeft: () => 2,
    inbox: { count: () => 0, open: (tab, id) => opened.push([tab, id]) },
    teamPlanner: { open: id => opened.push(['teams', id]) }
  };
  vm.runInNewContext(source.slice(source.indexOf('function daysUntil('), source.indexOf('function sortedNames(')), context);
  const card = context.createCard({ host: true, id: 'derby', venue: 'Test pitch',
    size: 5, players: 8, kickoff: Date.now() + 3600000 });
  const click = label => card.buttons.find(b => b.textContent === label).onclick();
  click('Balance teams');
  assert.deepEqual(opened, [['teams', 'derby']]);
  click('View requests');
  click('Cancel match');
  assert.deepEqual(opened, [['teams', 'derby'], ['review', 'derby'], '#cancelDialog']);
});
