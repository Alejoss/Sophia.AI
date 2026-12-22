import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PitchText, pitchPreview } from '../pitchText';

describe('PitchText', () => {
  it('renders bold markdown and keeps line breaks', () => {
    render(
      <PitchText text={'**Learn to Learn** is an investigation.\nIt continues here.\n\nA second paragraph.'} />,
    );
    const title = screen.getByText('Learn to Learn');
    expect(title.tagName).toBe('STRONG');
    expect(screen.getByText(/is an investigation/)).toBeInTheDocument();
    expect(screen.getByText('It continues here.')).toBeInTheDocument();
    expect(screen.getByText('A second paragraph.')).toBeInTheDocument();
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });
});

describe('pitchPreview', () => {
  it('keeps a short pitch and shortens a long one', () => {
    expect(pitchPreview('Una descripción corta.')).toBe('Una descripción corta.');
    const long = `${'Aprender a aprender abre el camino. '.repeat(8)}El resto no debe verse en la lista.`;
    const preview = pitchPreview(long);
    expect(preview.endsWith('…')).toBe(true);
    expect(preview.length).toBeLessThan(long.length);
    expect(preview).not.toContain('El resto no debe verse en la lista.');
    expect(pitchPreview('**Learn to Learn** is an investigation.')).toBe('Learn to Learn is an investigation.');
  });
});
