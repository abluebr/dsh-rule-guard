import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

test('browser client registers the settings page and bundle config panel under its package name', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  let loaded;
  const React = {
    createElement: (...args) => args,
    useCallback: fn => fn,
    useEffect: () => {},
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
  };
  const context = {
    window: {
      __ModuleLoader__: {
        load(definition) {
          loaded = definition;
        },
      },
    },
  };
  vm.runInNewContext(source, context, { filename: 'client.js' });
  assert.ok(loaded, 'client module registered');
  assert.equal(loaded.id, 'dsh-rule-guard');
  const plugin = loaded.factory(name => {
    assert.equal(name, 'react');
    return React;
  });
  assert.deepEqual(Array.from(plugin.inject), ['slots', 'locale']);
  assert.equal(typeof plugin.apply, 'function');

  let active = 'zh';
  const registrations = [];
  const ctx = {
    locale: {
      getSnapshot: () => ({ active }),
      subscribe: () => () => {},
    },
    slots: {
      inject: (_name, callback) => callback(),
      register: (meta, component) => {
        registrations.push({ meta, component });
        return () => {};
      },
    },
  };
  plugin.apply(ctx);
  const section = registrations.find(item => item.meta.name === 'settings.section');
  assert.equal(section.meta.id, 'rule-guard');
  assert.equal(section.meta.order, 40);
  assert.equal(section.meta.label(), 'Agent 约束工具');
  active = 'en';
  assert.equal(section.meta.label(), 'Agent constraint toolkit');

  const bundle = registrations.find(item => item.meta.name === 'plugins.bundle.config');
  assert.equal(bundle.meta.key, 'dsh-rule-guard');
  assert.equal(bundle.component({ view: 'summary' }), null, 'summary view is left to the host');
});
