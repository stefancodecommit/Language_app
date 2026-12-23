/** T057 — the recorder: keyboard start/stop, microphone denied → skip offered. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { Recorder, type RecorderDeps } from '../src/components/Recorder.js';
import '../src/i18n/index.js';

function fakeDeps(opts: { deny?: boolean } = {}) {
  const stopTrack = vi.fn();
  const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
  let onStop: (() => void) | undefined;
  const recorder = {
    start: vi.fn(),
    stop: vi.fn(() => onStop?.()),
  };
  const deps: RecorderDeps = {
    getUserMedia: vi.fn(async () => {
      if (opts.deny) throw new DOMException('denied', 'NotAllowedError');
      return stream;
    }),
    createRecorder: vi.fn((_s, handlers) => {
      onStop = () => handlers.onStop(new Blob(['webm'], { type: 'audio/webm' }));
      return recorder;
    }),
    toWav: vi.fn(async () => new Blob(['RIFF'], { type: 'audio/wav' })),
  };
  return { deps, recorder, stopTrack };
}

describe('Recorder', () => {
  it('starts and stops with the keyboard and hands over a WAV', async () => {
    const user = userEvent.setup();
    const { deps, recorder, stopTrack } = fakeDeps();
    const onRecorded = vi.fn();
    render(<Recorder deps={deps} onRecorded={onRecorded} onSkip={vi.fn()} />);

    await user.tab();
    expect(screen.getByRole('button', { name: 'Opname starten' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(recorder.start).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Opname stoppen' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(/Bezig met opnemen/);

    await user.keyboard(' ');
    expect(recorder.stop).toHaveBeenCalled();
    await vi.waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));
    expect((onRecorded.mock.calls[0]![0] as Blob).type).toBe('audio/wav');
    expect(stopTrack).toHaveBeenCalled();
  });

  it('offers to skip when the microphone is denied', async () => {
    const user = userEvent.setup();
    const { deps } = fakeDeps({ deny: true });
    const onSkip = vi.fn();
    const { container } = render(<Recorder deps={deps} onRecorded={vi.fn()} onSkip={onSkip} />);
    await user.click(screen.getByRole('button', { name: 'Opname starten' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/microfoon/);
    await user.click(screen.getByRole('button', { name: 'Oefening overslaan (geen microfoon)' }));
    expect(onSkip).toHaveBeenCalledWith('no-microphone');
    expect(await axe(container)).toHaveNoViolations();
  });
});
