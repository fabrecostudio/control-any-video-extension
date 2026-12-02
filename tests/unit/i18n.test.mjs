import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from './load.mjs';

const withLangs = (languages, stored) => {
  const listeners = [];
  const chrome = {
    storage: {
      sync: { get: async (d) => ({ ...d, ...(stored ? { language: stored } : {}) }) },
      onChanged: { addListener: (fn) => listeners.push(fn) },
    },
  };
  const ctx = load(['i18n.js', 'templates.js'], { navigator: { languages, language: languages[0] }, chrome });
  return { I: ctx.__cavI18n, T: ctx.__cavTemplates, fire: (v) => listeners.forEach((fn) => fn({ language: { newValue: v } }, 'sync')) };
};

test('detects the browser language, falls back to English', () => {
  assert.equal(withLangs(['pt-BR', 'en']).I.lang, 'pt');
  assert.equal(withLangs(['es-419']).I.lang, 'es');
  assert.equal(withLangs(['fr-FR', 'es']).I.lang, 'es');
  assert.equal(withLangs(['de-DE']).I.lang, 'en');
});

test('stored preference wins over the browser, and live changes apply', async () => {
  const { I, fire } = withLangs(['pt-BR'], 'es');
  assert.equal(await I.load(), 'es');
  let changed = null;
  I.onChange((l) => { changed = l; });
  fire('en');
  assert.equal(I.lang, 'en');
  assert.equal(changed, 'en');
  fire('auto');
  assert.equal(I.lang, 'pt');
});

test('placeholders and missing keys', async () => {
  const { I } = withLangs(['pt-BR']);
  assert.equal(I.t('videoNofM', 2, 5), 'Vídeo 2 de 5');
  assert.equal(I.t('speedToast', 1.5), 'Velocidade 1.5×');
  assert.equal(I.t('does-not-exist'), 'does-not-exist');
});

test('every language has every key, with the same placeholders', () => {
  const { I } = withLangs(['en']);
  const en = I.MESSAGES.en;
  assert.ok(Object.keys(en).length > 50);
  for (const l of I.SUPPORTED) {
    const table = I.MESSAGES[l];
    assert.deepEqual(Object.keys(table).sort(), Object.keys(en).sort(), `${l} keys differ from en`);
    for (const [k, v] of Object.entries(table)) {
      assert.ok(v.trim(), `${l}.${k} is empty`);
      assert.deepEqual(v.match(/\{\d\}/g) ?? [], en[k].match(/\{\d\}/g) ?? [], `${l}.${k} placeholders`);
    }
  }
});

test('every site template has a translated name', () => {
  const { I, T } = withLangs(['en']);
  for (const t of [...T.sites, T.fallback]) assert.notEqual(I.t(`tpl_${t.id}`), `tpl_${t.id}`, t.id);
});

test('manifest strings exist in every _locales file', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../../manifest.json', import.meta.url), 'utf8'));
  const used = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
  for (const loc of fs.readdirSync(new URL('../../_locales/', import.meta.url))) {
    const msgs = JSON.parse(fs.readFileSync(new URL(`../../_locales/${loc}/messages.json`, import.meta.url), 'utf8'));
    for (const k of used) assert.ok(msgs[k]?.message, `${loc} is missing ${k}`);
  }
});
