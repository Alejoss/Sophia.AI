import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { EstimatedDurationChip, EstimatedDurationText } from '../EstimatedDuration';
import { renderWithProviders } from '../../test/formTestUtils';

describe('EstimatedDuration', () => {
  it('shows the time without a prefix on a complete estimate', () => {
    renderWithProviders(<EstimatedDurationChip minutes={5} />);
    expect(screen.getByText('5 min')).toBeInTheDocument();
    expect(screen.queryByText(/unos/i)).not.toBeInTheDocument();
  });

  it('shows a mixed hour total as minutes', () => {
    renderWithProviders(<EstimatedDurationText minutes={63} />);
    expect(screen.getByText('63 min')).toBeInTheDocument();
    expect(screen.queryByText(/al menos/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/1 h/i)).not.toBeInTheDocument();
  });
});
