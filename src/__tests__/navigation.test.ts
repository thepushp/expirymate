import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const app = (...p: string[]) => join(__dirname, '..', 'app', ...p);
const read = (...p: string[]) => readFileSync(app(...p), 'utf8');

/**
 * These pin down two navigation faults that cannot be seen in component tests, because they come from how the
 * route files are arranged (Expo Router builds the navigator from the folder structure).
 */
describe('route structure', () => {
  it('opens Expired as a normal screen, not as a hidden tab', () => {
    // In this Expo Router version `href: null` makes the tab `hidden`, and navigating to a hidden tab redirects
    // away, so tapping "Expired" on Home used to land back on Home.
    expect(existsSync(app('expired.tsx'))).toBe(true);
    expect(existsSync(app('(tabs)', 'expired.tsx'))).toBe(false);
    expect(read('(tabs)', '_layout.tsx')).not.toMatch(/href:\s*null/);
    expect(read('_layout.tsx')).toMatch(/Stack\.Screen\s+name="expired"/);
  });

  it('always has Home underneath, so Back from a screen opened by link returns Home instead of leaving the app', () => {
    expect(read('_layout.tsx')).toMatch(
      /unstable_settings\s*=\s*{\s*initialRouteName:\s*'\(tabs\)'/,
    );
  });

  it('keeps every tab screen reachable', () => {
    for (const name of ['index', 'inventory', 'settings']) {
      expect(existsSync(app('(tabs)', `${name}.tsx`))).toBe(true);
    }
  });
});
