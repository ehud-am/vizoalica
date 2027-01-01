// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DistributionBars } from '../src/components/DistributionBars.js';

afterEach(cleanup);

const result = {
  items: [
    { label: 'Chrome', count: 7 },
    { label: 'Other', count: 3 }
  ],
  total: 10
};
const drillTo = (label: string) => (label === 'Other' ? undefined : `#/x?browser=${label}`);

describe('DistributionBars drill-down', () => {
  it('links a count in the bars and in the table, but not the grouped Other row', () => {
    render(<DistributionBars title="Browsers" result={result} drillTo={drillTo} />);
    expect(screen.getByRole('link', { name: '7' }).getAttribute('href')).toBe('#/x?browser=Chrome');
    expect(screen.queryByRole('link', { name: '3' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));
    expect(screen.getByRole('link', { name: '7' }).getAttribute('href')).toBe('#/x?browser=Chrome');
    expect(screen.queryByRole('link', { name: '3' })).toBeNull();
  });
});
