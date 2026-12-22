// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GAME_WAGER_PRESETS } from '@budget/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameWagerPicker } from './GameWagerPicker';

afterEach(cleanup);

describe('GameWagerPicker', () => {
  it('forwards input edits and toggles a preset back to an empty value', () => {
    const onChange = vi.fn();
    const view = render(<GameWagerPicker value="" onChange={onChange} />);

    fireEvent.change(screen.getByPlaceholderText('Например, кофе в постель'), {
      target: { value: 'Прогулка вместе' },
    });
    expect(onChange).toHaveBeenLastCalledWith('Прогулка вместе');

    const preset = GAME_WAGER_PRESETS[0]!;
    const presetButton = screen.getByRole('button', { name: preset });
    fireEvent.click(presetButton);
    expect(onChange).toHaveBeenLastCalledWith(preset);

    view.rerender(<GameWagerPicker value={preset} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: preset }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });
});
