// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { PointerEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetPointer } from '../components/companion/pet/usePetPointer';

const rpc = vi.hoisted(() => ({ startDragging: vi.fn(), openForHang: vi.fn(), grabbedAt: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ startDragging: rpc.startDragging }) }));
vi.mock('../components/companion/pet/petHangWindow', () => ({
  openForHang: rpc.openForHang,
  grabbedAt: rpc.grabbedAt,
  handGrab: () => null,
}));

function setup(grip: 'feet' | 'hip' | null = null, primaryDown = vi.fn<() => boolean | null>(() => null)) {
  const pat = vi.fn().mockResolvedValue(undefined);
  const setHeld = vi.fn();
  const cancelDrag = vi.fn();
  const beginDrag = vi.fn();
  const startFootDrag = vi.fn();
  const dragStart = vi.fn();
  if (grip) rpc.grabbedAt.mockReturnValue({ grip });
  const options = {
    behavior: { canHang: !!grip, dragStart, releaseHand: vi.fn() },
    closeMenu: vi.fn(),
    menuOpen: () => false,
    hasFood: () => false,
    noHand: () => false,
    stageRef: { current: null },
    framingRef: { current: {} },
    sittingRef: { current: false },
    seatRef: { current: null },
    headEnd: () => 0.3,
    onFigure: () => true,
    peeking: () => false,
    endPeek: vi.fn(),
    onWidened: vi.fn(),
    beginDrag,
    cancelDrag,
    primaryDown,
    startFootDrag,
    setHeld,
    pat,
  } as unknown as Parameters<typeof usePetPointer>[0];
  const { result } = renderHook(() => usePetPointer(options));
  const target = document.createElement('div');
  const event = (overrides: Partial<PointerEvent> = {}) => ({
    button: 0, buttons: 1, pointerId: 7, screenX: 0, screenY: 0, clientX: 20, clientY: 50, currentTarget: target, ...overrides,
  }) as PointerEvent;
  return { event, target, result, pat, setHeld, cancelDrag, beginDrag, startFootDrag, dragStart };
}

describe('desktop pet grabs', () => {
  beforeEach(() => {
    rpc.startDragging.mockReset().mockResolvedValue(undefined);
    rpc.openForHang.mockReset().mockResolvedValue(undefined);
    rpc.grabbedAt.mockReset();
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
    target.releasePointerCapture = () => result.current.onLostPointerCapture(event());
    act(() => result.current.onPointerDown(event()));
    await act(async () => result.current.onPointerMove(event({ screenX: 45 })));
    expect(target.setPointerCapture).toHaveBeenCalledWith(7);
    expect(rpc.startDragging).toHaveBeenCalledOnce();
    expect(cancelDrag).not.toHaveBeenCalled();
    expect(setHeld.mock.lastCall).toEqual([false]);
  });

  it('keeps the foot grip on lost capture while Windows still reports the button held', () => {
    const { result, event, startFootDrag, setHeld, cancelDrag, pat } = setup('feet', vi.fn(() => true));
    act(() => result.current.onPointerDown(event()));
    act(() => result.current.onPointerMove(event({ screenX: 45 })));
    expect(startFootDrag).toHaveBeenCalledWith({ grip: 'feet' });
    expect(rpc.startDragging).not.toHaveBeenCalled();
    act(() => result.current.onLostPointerCapture(event()));
    expect(setHeld.mock.lastCall).toEqual([true]);
    expect(cancelDrag).not.toHaveBeenCalled();
    act(() => result.current.releaseFootFromGlobal());
    expect(setHeld.mock.lastCall).toEqual([false]);
    expect(pat).not.toHaveBeenCalled();
  });

  it('still cancels a real pointer cancellation and releases lost capture without reliable button state', () => {
    const held = setup('feet', vi.fn(() => true));
    act(() => held.result.current.onPointerDown(held.event()));
    act(() => held.result.current.onPointerMove(held.event({ screenX: 45 })));
    act(() => held.result.current.onPointerCancel(held.event()));
    expect(held.cancelDrag).toHaveBeenCalledOnce();
    const unknown = setup('feet');
    act(() => unknown.result.current.onPointerDown(unknown.event()));
    act(() => unknown.result.current.onPointerMove(unknown.event({ screenX: 45 })));
    act(() => unknown.result.current.onLostPointerCapture(unknown.event()));
    expect(unknown.cancelDrag).toHaveBeenCalledOnce();
  });

  it('still starts the hip pose and hands the window over to the native drag', async () => {
    const { result, event, dragStart, startFootDrag } = setup('hip');
    act(() => result.current.onPointerDown(event()));
    await act(async () => result.current.onPointerMove(event({ screenX: 45 })));
    expect(dragStart).toHaveBeenCalledWith(expect.any(Number), { grip: 'hip' });
    expect(rpc.startDragging).toHaveBeenCalledOnce();
    expect(startFootDrag).not.toHaveBeenCalled();
  });
});
