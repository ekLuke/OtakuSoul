// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { PointerEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetPointer } from '../components/companion/pet/usePetPointer';

const rpc = vi.hoisted(() => ({ startDragging: vi.fn(), openForHang: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ startDragging: rpc.startDragging }) }));
vi.mock('../components/companion/pet/petHangWindow', () => ({
  openForHang: rpc.openForHang,
  grabbedAt: () => null,
  handGrab: () => null,
}));

function setup() {
  const pat = vi.fn().mockResolvedValue(undefined);
  const setHeld = vi.fn();
  const cancelDrag = vi.fn();
  const beginDrag = vi.fn();
  const options = {
    behavior: { canHang: false, dragStart: vi.fn(), releaseHand: vi.fn() },
    closeMenu: vi.fn(),
    menuOpen: () => false,
    hasFood: () => false,
    noHand: () => false,
    stageRef: { current: null },
    sittingRef: { current: false },
    seatRef: { current: null },
    headEnd: () => 0.3,
    onFigure: () => true,
    peeking: () => false,
    endPeek: vi.fn(),
    onWidened: vi.fn(),
    beginDrag,
    cancelDrag,
    setHeld,
    pat,
  } as unknown as Parameters<typeof usePetPointer>[0];
  const { result } = renderHook(() => usePetPointer(options));
  const target = document.createElement('div');
  const event = (overrides: Partial<PointerEvent> = {}) => ({
    button: 0, buttons: 1, pointerId: 7, screenX: 0, screenY: 0, clientX: 20, clientY: 50, currentTarget: target, ...overrides,
  }) as PointerEvent;
  return { event, target, result, pat, setHeld, cancelDrag, beginDrag };
}

describe('desktop pet grabs', () => {
  beforeEach(() => {
    rpc.startDragging.mockReset().mockResolvedValue(undefined);
    rpc.openForHang.mockReset().mockResolvedValue(undefined);
  });

  it('clears a lost release when the mouse moves with no left button without treating it as a tap', () => {
    const { result, event, setHeld, pat, beginDrag } = setup();
    act(() => result.current.onPointerDown(event()));
    act(() => result.current.onPointerMove(event({ buttons: 0, screenX: 45 })));
    expect(setHeld.mock.lastCall).toEqual([false]);
    expect(pat).not.toHaveBeenCalled();
    expect(beginDrag).not.toHaveBeenCalled();
  });

  it('cancels a pending native handoff and does not clear a newer press', async () => {
    let finish!: () => void;
    rpc.openForHang.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const { result, event, cancelDrag, setHeld } = setup();
    act(() => result.current.onPointerDown(event()));
    act(() => result.current.onPointerMove(event({ screenX: 45 })));
    act(() => result.current.onPointerCancel(event()));
    expect(cancelDrag).toHaveBeenCalledOnce();
    act(() => result.current.onPointerDown(event({ pointerId: 8 })));
    await act(async () => finish());
    expect(rpc.startDragging).not.toHaveBeenCalled();
    expect(setHeld.mock.lastCall).toEqual([true]);
  });

  it('continues a valid handoff when releasing web capture emits lostpointercapture', async () => {
    const { result, event, target, cancelDrag, setHeld } = setup();
    target.setPointerCapture = vi.fn();
    target.hasPointerCapture = () => true;
    target.releasePointerCapture = () => result.current.onPointerCancel(event());
    act(() => result.current.onPointerDown(event()));
    await act(async () => result.current.onPointerMove(event({ screenX: 45 })));
    expect(target.setPointerCapture).toHaveBeenCalledWith(7);
    expect(rpc.startDragging).toHaveBeenCalledOnce();
    expect(cancelDrag).not.toHaveBeenCalled();
    expect(setHeld.mock.lastCall).toEqual([false]);
  });
});
