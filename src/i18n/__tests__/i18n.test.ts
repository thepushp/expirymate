import { canonicalStorage, canonicalUnit, displayStorage, displayUnit } from '../labels';
import {
  createI18n,
  createTranslator,
  formatDisplayDate,
  formatNumber,
  resolveLanguage,
} from '../index';

describe('resolveLanguage', () => {
  it('uses a saved choice over the device language', () => {
    expect(resolveLanguage('en', ['hi-IN'])).toBe('en');
    expect(resolveLanguage('hi', ['en-US'])).toBe('hi');
  });
  it('follows the device language when nothing is saved', () => {
    expect(resolveLanguage(null, ['hi-IN', 'en-IN'])).toBe('hi');
    expect(resolveLanguage(null, ['hi'])).toBe('hi');
    expect(resolveLanguage(null, ['en-GB'])).toBe('en');
  });
  it('picks the first supported device language, and falls back to English otherwise', () => {
    expect(resolveLanguage(null, ['fr-FR', 'hi-IN'])).toBe('hi');
    expect(resolveLanguage(null, ['fr-FR', 'de'])).toBe('en');
    expect(resolveLanguage(null, [])).toBe('en');
    expect(resolveLanguage(null, ['', 'xx_YY'])).toBe('en');
    expect(resolveLanguage('xx' as never, ['hi'])).toBe('hi'); // corrupt saved value is ignored
  });
});

describe('translations at runtime', () => {
  it('switches language immediately on the same instance', async () => {
    const i18n = createI18n('en');
    expect(i18n.t('common:tabs.home')).toBe('Home');
    await i18n.changeLanguage('hi');
    expect(i18n.t('common:tabs.home')).toBe('होम');
    expect(i18n.t('products:form.scan')).toBe('बारकोड स्कैन करें');
    await i18n.changeLanguage('en');
    expect(i18n.t('products:form.scan')).toBe('Scan barcode');
  });

  it('interpolates and pluralises in both languages', () => {
    const en = createI18n('en');
    const hi = createI18n('hi');
    expect(en.t('inventory:count', { count: 1 })).toBe('1 product');
    expect(en.t('inventory:count', { count: 5 })).toBe('5 products');
    expect(en.t('common:status.expiresInDays', { count: 1 })).toBe('Expires in 1 day');
    expect(en.t('common:status.expiresInDays', { count: 3 })).toBe('Expires in 3 days');
    expect(hi.t('common:status.expiresInDays', { count: 3 })).toBe('3 दिन में समाप्त होगा');
    expect(hi.t('scan:duplicate.message', { count: 2, dates: '1 नव॰ 2026' })).toContain('2 पैकेट');
    expect(hi.t('products:form.saved', { name: 'दूध' })).toBe(
      '"दूध" सेव हो गया। अगला पैकेट नीचे भरें।',
    );
    // user-entered text containing markup characters is not HTML-escaped
    expect(en.t('products:detail.deleteTitle', { name: 'Tom & <Jerry>' })).toBe(
      'Delete Tom & <Jerry>?',
    );
  });

  it('falls back to English for a key missing in Hindi, and to the key itself when missing everywhere', () => {
    const hi = createI18n('hi');
    hi.addResource('en', 'common', 'onlyInEnglish', 'English only');
    expect(hi.t('common:onlyInEnglish')).toBe('English only');
    expect(hi.t('common:definitely.not.here')).toBe('definitely.not.here');
  });

  it('uses the same example translations from the spec', () => {
    const hi = createI18n('hi');
    expect(hi.t('common:tabs.home')).toBe('होम');
    expect(hi.t('common:tabs.inventory')).toBe('सामान');
    expect(hi.t('common:tabs.settings')).toBe('सेटिंग्स');
    expect(hi.t('products:screen.add')).toBe('सामान जोड़ें');
    expect(hi.t('scan:title')).toBe('बारकोड स्कैन करें');
    expect(hi.t('scan:notFound.title')).toBe('सामान नहीं मिला');
    expect(hi.t('common:actions.retry')).toBe('फिर से कोशिश करें');
    expect(hi.t('scan:notFound.manual')).toBe('खुद विवरण भरें');
    expect(hi.t('common:actions.save')).toBe('सेव करें');
    expect(hi.t('common:actions.cancel')).toBe('रद्द करें');
  });
});

describe('formatting', () => {
  it('formats stored calendar dates for display without changing them', () => {
    const en = createI18n('en');
    const hi = createI18n('hi');
    expect(formatDisplayDate(en, '2026-10-06')).toBe('6 Oct 2026');
    expect(formatDisplayDate(hi, '2026-10-06')).toBe('6 अक्टू॰ 2026');
    expect(formatDisplayDate(hi, '2028-02-29')).toBe('29 फ़र॰ 2028');
    expect(formatDisplayDate(en, 'garbage')).toBe('garbage');
  });
  it('formats numbers with Western digits in both languages', () => {
    expect(formatNumber(createI18n('en'), 2.5)).toBe('2.5');
    expect(formatNumber(createI18n('hi'), 2.5)).toBe('2.5');
    expect(formatNumber(createI18n('hi'), 1234.5)).toMatch(/^1,234\.5$/);
  });
  it('translator exposes the same formatting for reminder text', () => {
    const tr = createTranslator(createI18n('hi'));
    expect(tr.formatDate('2026-11-01')).toBe('1 नव॰ 2026');
    expect(tr.t('notifications:today.title', { name: 'दूध' })).toBe('दूध आज समाप्त हो रहा है');
  });
});

describe('unit and storage labels keep stable stored values', () => {
  it('translates for display only', () => {
    const hi = createI18n('hi');
    expect(displayUnit(hi, 'packets')).toBe('पैकेट');
    expect(displayUnit(hi, 'custom unit')).toBe('custom unit');
    expect(displayStorage(hi, 'Refrigerator')).toBe('फ़्रिज');
    expect(displayStorage(hi, 'Garage shelf')).toBe('Garage shelf');
    expect(displayUnit(hi, null)).toBe('');
  });
  it('maps typed labels from either language back to the canonical value', () => {
    expect(canonicalUnit('पैकेट')).toBe('packets');
    expect(canonicalUnit('Packets')).toBe('packets');
    expect(canonicalUnit('जार')).toBe('जार');
    expect(canonicalStorage('फ़्रिज')).toBe('Refrigerator');
    expect(canonicalStorage('kitchen cabinet')).toBe('Kitchen cabinet');
    expect(canonicalStorage('रसोई की अलमारी')).toBe('Kitchen cabinet');
  });
});
