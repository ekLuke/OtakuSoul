// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AvatarViewerProps } from '../components/avatar/VrmViewer';
import { AvatarMotionLab, MOTION_TESTS, motionTestPose } from '../components/avatars/AvatarMotionLab';
import { api } from '../services/api';

vi.mock('../services/api', () => ({ api: { scanAvatarMotions: vi.fn() } }));
vi.mock('../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../components/avatar/VrmViewer', async () => {
  const { useEffect } = await import('react');
  return { VrmViewer: ({ modelPath, pet, motionTest }: AvatarViewerProps) => {
    useEffect(() => { pet?.onFloorSit?.(true); }, [pet]);
    return <output data-testid="motion-viewer" data-path={modelPath} data-file={motionTest?.clip?.motion.file} data-take={motionTest?.clip?.id} />;
  } };
});

it('lists compatible local files even when unused and replays or stops inside its own viewer', async () => {
  vi.mocked(api.scanAvatarMotions).mockResolvedValue([
    { file: 'Ruru - occhiolino.vrma', name: 'Wink', path: '/local/wink.vrma', kind: 'vrma', mood: '', role: '' },
    { file: 'Not compatible.txt', name: 'Bad', path: '/local/bad.txt', kind: 'txt', mood: '', role: '' },
  ]);
  const close = vi.fn();
  render(<AvatarMotionLab path="/local/Ruru.vrm" name="Ruru" onClose={close} />);
  await screen.findByRole('option', { name: 'Ruru - occhiolino.vrma' });
  expect(screen.queryByRole('option', { name: 'Not compatible.txt' })).toBe(null);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'clip:Ruru - occhiolino.vrma' } });
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.play' }));
  const viewer = screen.getByTestId('motion-viewer');
  expect(viewer.dataset.path).toBe('/local/Ruru.vrm');
  expect(viewer.dataset.file).toBe('Ruru - occhiolino.vrma');
  expect(viewer.dataset.take).toBe('1');
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.replay' }));
  expect(viewer.dataset.take).toBe('2');
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.stop' }));
  await waitFor(() => expect(viewer.dataset.file).toBeUndefined());
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.close' }));
  expect(close).toHaveBeenCalledOnce();
});

it('drives the desktop poses separately from imported clips', () => {
  expect(motionTestPose(MOTION_TESTS.find((item) => item.id === 'P08')!, 1, 0)).toMatchObject({ seat: 'floor', seatPose: 'hugKnees' });
  expect(motionTestPose(MOTION_TESTS.find((item) => item.id === 'P12a')!, 1, 0)).toMatchObject({ seat: 'edge', seatPose: 'dangle' });
  const drop = MOTION_TESTS.find((item) => item.id === 'P17')!;
  expect(motionTestPose(drop, 3, 0)).toMatchObject({ hang: { grip: 'hip' }, recover: null });
  expect(motionTestPose(drop, 3, 1600)).toMatchObject({ hang: null, recover: { id: 3, kind: 'back' } });
  const stop = MOTION_TESTS.find((item) => item.id === 'P05')!;
  expect(motionTestPose(stop, 1, 1800).loop).toBe('walk');
  expect(motionTestPose(stop, 1, 2400).loop).toBeNull();
});


it('expands the animation preview and resets its zoom',async()=>{
  vi.mocked(api.scanAvatarMotions).mockResolvedValue([]);
  render(<AvatarMotionLab path="/local/Ruru.vrm" name="Ruru" onClose={()=>{}}/>);
  const expand=screen.getByRole('button',{name:'motionLab.expand'});
  fireEvent.click(expand);
  expect(screen.getByRole('button',{name:'motionLab.reduce'}).getAttribute('aria-pressed')).toBe('true');
  const zoom=screen.getByRole('slider',{name:'motionLab.zoom'});
  fireEvent.change(zoom,{target:{value:'165'}});
  expect(screen.getByText('165%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'motionLab.resetView'}));
  expect(screen.getByText('100%')).toBeTruthy();
});


it('keeps the expanded lab close button and Escape functional while an animation is playing', async () => {
  vi.mocked(api.scanAvatarMotions).mockResolvedValue([]);
  const close = vi.fn();
  const first = render(<AvatarMotionLab path="/local/Ruru.vrm" name="Ruru" onClose={close} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'motionLab.play' })).not.toBeDisabled());
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.expand' }));
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.play' }));
  expect(screen.getByRole('button', { name: 'motionLab.replay' })).toBeInTheDocument();
  expect(screen.getByRole('dialog').parentElement).toBe(document.body);
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.close' }));
  expect(close).toHaveBeenCalledTimes(1);
  first.unmount();
  render(<AvatarMotionLab path="/local/Ruru.vrm" name="Ruru" onClose={close} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'motionLab.play' })).not.toBeDisabled());
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.expand' }));
  fireEvent.click(screen.getByRole('button', { name: 'motionLab.play' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(close).toHaveBeenCalledTimes(2);
});
