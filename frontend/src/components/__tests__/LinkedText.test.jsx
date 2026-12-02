import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LinkedText from '../LinkedText';

describe('LinkedText', () => {
  it('renders a URL as a link that opens in a new tab', () => {
    render(
      <LinkedText text="Encuéntrala aquí: https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/" />,
    );

    const link = screen.getByRole('link', {
      name: 'https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/',
    });
    expect(link).toHaveAttribute(
      'href',
      'https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/encuéntrala aquí:/i)).toBeInTheDocument();
  });

  it('turns stored line-break tags into text and still links the URL', () => {
    render(<LinkedText text={'Primera línea<br>https://example.com/nota<br/>Siguiente'} />);

    const link = screen.getByRole('link', { name: 'https://example.com/nota' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/primera línea/i)).toBeInTheDocument();
    expect(screen.getByText(/siguiente/i)).toBeInTheDocument();
  });
});
