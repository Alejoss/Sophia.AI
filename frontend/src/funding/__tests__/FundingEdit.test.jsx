import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Route, Routes } from 'react-router-dom';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FundingEdit from '../FundingEdit';
import { renderWithProviders } from '../../test/formTestUtils';

const mockGetProposal = vi.fn();
const mockDeleteProposal = vi.fn();
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../../api/pathFundingApi', () => ({
  default: {
    getProposal: (...args) => mockGetProposal(...args),
    getBchUsdRate: () => Promise.resolve({ usd_per_bch: '500' }),
    updateProposal: vi.fn(),
    deleteProposal: (...args) => mockDeleteProposal(...args),
  },
}));

vi.mock('../../components/ImageUploadModal', () => ({
  default: () => null,
}));

function proposal(overrides = {}) {
  return {
    id: 4,
    status: 'open',
    title: 'Crowdfunded investigation',
    pitch: 'A pitch',
    goal_sats: 12000000,
    raised_sats: 0,
    deadline: '2099-01-01T04:59:00.000Z',
    author: 'testuser',
    author_payout_address: 'bitcoincash:qzh0xfkuh6qgxmeqt3vqwjjm3qs4ga0gpvffh7kag2',
    network_prefix: 'bitcoincash',
    knowledge_path_id: null,
    can_delete: false,
    deleted: false,
    ...overrides,
  };
}

function renderEdit() {
  localStorage.setItem('user', JSON.stringify({ username: 'testuser' }));
  return renderWithProviders(
    <Routes>
      <Route path="/knowledge_path/funding/:proposalId/edit" element={<FundingEdit />} />
    </Routes>,
    { route: '/knowledge_path/funding/4/edit' },
  );
}

describe('FundingEdit delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('hides delete while the investigation is still open', async () => {
    mockGetProposal.mockResolvedValue(proposal());
    renderEdit();
    expect(await screen.findByDisplayValue('Crowdfunded investigation')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^eliminar$/i })).not.toBeInTheDocument();
  });

  it('deletes a completed investigation and keeps the request as a hide', async () => {
    const user = userEvent.setup();
    mockGetProposal.mockResolvedValue(proposal({ status: 'claimed', can_delete: true }));
    mockDeleteProposal.mockResolvedValue();
    renderEdit();

    await user.click(await screen.findByRole('button', { name: /^eliminar$/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/la investigación se ocultará/i);
    await user.click(within(dialog).getByRole('button', { name: /^eliminar$/i }));

    await waitFor(() => {
      expect(mockDeleteProposal).toHaveBeenCalledWith(4);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/knowledge_path/funding');
  });
});
