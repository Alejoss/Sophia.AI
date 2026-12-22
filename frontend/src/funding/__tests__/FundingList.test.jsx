import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import FundingList from '../FundingList';
import { renderWithProviders } from '../../test/formTestUtils';
import pathFundingApi from '../../api/pathFundingApi';

vi.mock('../../api/pathFundingApi', () => ({
  default: {
    listProposals: vi.fn(),
    getBchUsdRate: vi.fn().mockResolvedValue({ usd_per_bch: '500' }),
  },
}));

describe('FundingList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a short excerpt of the description, not the full pitch', async () => {
    const pitch = [
      'En el mundo de hoy el conocimiento más importante de todos es uno al que las universidades no le dedican por lo general ninguna clase.',
      'El resto de esta descripción larga no debe aparecer completa en la lista de investigaciones.',
    ].join(' ');
    pathFundingApi.listProposals.mockResolvedValue([
      {
        id: 4,
        title: 'Aprender a Aprender',
        pitch,
        status: 'draft',
        raised_sats: 0,
        goal_sats: 40000000,
        pending_sats: 0,
      },
    ]);

    renderWithProviders(<FundingList />);

    expect(await screen.findByText('Aprender a Aprender')).toBeInTheDocument();
    expect(screen.getByText(/En el mundo de hoy el conocimiento más importante/)).toBeInTheDocument();
    expect(screen.queryByText(/no debe aparecer completa en la lista/)).not.toBeInTheDocument();
    expect(screen.getByText(/…$/)).toBeInTheDocument();
  });
});
