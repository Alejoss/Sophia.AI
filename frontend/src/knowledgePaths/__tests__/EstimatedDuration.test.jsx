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

  it('keeps the partial prefix when some nodes have no estimate', () => {
    renderWithProviders(<EstimatedDurationText minutes={45} complete={false} />);
    expect(screen.getByText('Al menos 45 min')).toBeInTheDocument();
  });
});
