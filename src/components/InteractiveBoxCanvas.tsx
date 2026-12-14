import React, { useEffect, useRef, useState } from 'react';
import type { EditorSelection } from '../types/textswap.ts';

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface InteractionState {
  mode: 'create' | 'move' | 'resize';
  pointerId: number;
  startClientX: number;
  startClientY: number;
  targetId?: string;
  handle?: ResizeHandle;
  originBox?: { leftPct: number; topPct: number; widthPct: number; heightPct: number };
  currentDraft?: { leftPct: number; topPct: number; widthPct: number; heightPct: number };
}

interface InteractiveBoxCanvasProps {
  imageUrl: string;
  imageAlt: string;
  selections: EditorSelection[];
  activeSelectionId: string | null;
  maxBoxes?: number;
  onSelectBox: (id: string) => void;
  onCreateBox: (box: {
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
  }) => void;
  onUpdateBoxCoords: (
    id: string,
    coords: { leftPct: number; topPct: number; widthPct: number; heightPct: number },
    commit: boolean
  ) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundPct(val: number): number {
  return Math.round(val * 10) / 10;
}

export const InteractiveBoxCanvas: React.FC<InteractiveBoxCanvasProps> = ({
  imageUrl,
  imageAlt,
  selections,
  activeSelectionId,
  maxBoxes = 4,
  onSelectBox,
  onCreateBox,
  onUpdateBoxCoords,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<InteractionState | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const [draftBox, setDraftBox] = useState<{
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const toPercentPoint = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { xPct: 0, yPct: 0 };
    }
    return {
      xPct: clamp(((clientX - rect.left) / rect.width) * 100, 0, 100),
      yPct: clamp(((clientY - rect.top) / rect.height) * 100, 0, 100),
    };
  };

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (selections.length >= maxBoxes) return;

    event.preventDefault();
    const { xPct, yPct } = toPercentPoint(event.clientX, event.clientY);
    event.currentTarget.setPointerCapture(event.pointerId);

    interactionRef.current = {
      mode: 'create',
      pointerId: event.pointerId,
      startClientX: xPct,
      startClientY: yPct,
      currentDraft: {
        leftPct: roundPct(xPct),
        topPct: roundPct(yPct),
        widthPct: 0,
        heightPct: 0,
      },
    };
    setDraftBox(interactionRef.current.currentDraft ?? null);
  };

  const startMove = (event: React.PointerEvent, sel: EditorSelection) => {
    event.stopPropagation();
    event.preventDefault();
    onSelectBox(sel.id);
    stageRef.current?.setPointerCapture(event.pointerId);

    const { xPct, yPct } = toPercentPoint(event.clientX, event.clientY);
    interactionRef.current = {
      mode: 'move',
      pointerId: event.pointerId,
      startClientX: xPct,
      startClientY: yPct,
      targetId: sel.id,
      originBox: {
        leftPct: sel.leftPct,
        topPct: sel.topPct,
        widthPct: sel.widthPct,
        heightPct: sel.heightPct,
      },
    };
  };

  const startResize = (
    event: React.PointerEvent,
    sel: EditorSelection,
    handle: ResizeHandle
  ) => {
    event.stopPropagation();
    event.preventDefault();
    onSelectBox(sel.id);
    stageRef.current?.setPointerCapture(event.pointerId);

    const { xPct, yPct } = toPercentPoint(event.clientX, event.clientY);
    interactionRef.current = {
      mode: 'resize',
      pointerId: event.pointerId,
      startClientX: xPct,
      startClientY: yPct,
      targetId: sel.id,
      handle,
      originBox: {
        leftPct: sel.leftPct,
        topPct: sel.topPct,
        widthPct: sel.widthPct,
        heightPct: sel.heightPct,
      },
    };
  };

  const applyFrameUpdate = (clientX: number, clientY: number) => {
    const state = interactionRef.current;
    if (!state) return;

    const { xPct, yPct } = toPercentPoint(clientX, clientY);

    if (state.mode === 'create') {
      const left = Math.min(state.startClientX, xPct);
      const top = Math.min(state.startClientY, yPct);
      const width = Math.abs(xPct - state.startClientX);
      const height = Math.abs(yPct - state.startClientY);
      const next = {
        leftPct: roundPct(left),
        topPct: roundPct(top),
        widthPct: roundPct(width),
        heightPct: roundPct(height),
      };
      state.currentDraft = next;
      setDraftBox(next);
      return;
    }

    if (!state.targetId || !state.originBox) return;
    const dx = xPct - state.startClientX;
    const dy = yPct - state.startClientY;
    const o = state.originBox;

    if (state.mode === 'move') {
      const nextLeft = roundPct(clamp(o.leftPct + dx, 0, 100 - o.widthPct));
      const nextTop = roundPct(clamp(o.topPct + dy, 0, 100 - o.heightPct));
      const next = {
        leftPct: nextLeft,
        topPct: nextTop,
        widthPct: o.widthPct,
        heightPct: o.heightPct,
      };
      state.currentDraft = next;
      onUpdateBoxCoords(state.targetId, next, false);
      return;
    }

    if (state.mode === 'resize' && state.handle) {
      const minSize = 2;
      let left = o.leftPct;
      let top = o.topPct;
      let right = o.leftPct + o.widthPct;
      let bottom = o.topPct + o.heightPct;

      if (state.handle.includes('w')) {
        left = clamp(o.leftPct + dx, 0, right - minSize);
      }
      if (state.handle.includes('e')) {
        right = clamp(o.leftPct + o.widthPct + dx, left + minSize, 100);
      }
      if (state.handle.includes('n')) {
        top = clamp(o.topPct + dy, 0, bottom - minSize);
      }
      if (state.handle.includes('s')) {
        bottom = clamp(o.topPct + o.heightPct + dy, top + minSize, 100);
      }

      const next = {
        leftPct: roundPct(left),
        topPct: roundPct(top),
        widthPct: roundPct(right - left),
        heightPct: roundPct(bottom - top),
      };
      state.currentDraft = next;
      onUpdateBoxCoords(state.targetId, next, false);
    }
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = interactionRef.current;
    if (!state || state.pointerId !== event.pointerId) return;

    const { clientX, clientY } = event;
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      applyFrameUpdate(clientX, clientY);
    });
  };

  const handleStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = interactionRef.current;
    if (!state || state.pointerId !== event.pointerId) return;

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
      applyFrameUpdate(event.clientX, event.clientY);
    }

    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }

    if (state.mode === 'create' && state.currentDraft) {
      const box = state.currentDraft;
      if (box.widthPct >= 2.5 && box.heightPct >= 2.0) {
        onCreateBox(box);
      }
      setDraftBox(null);
    } else if (
      (state.mode === 'move' || state.mode === 'resize') &&
      state.targetId &&
      state.currentDraft
    ) {
      onUpdateBoxCoords(state.targetId, state.currentDraft, true);
    }

    interactionRef.current = null;
  };

  const handles: Array<{ id: ResizeHandle; className: string; cursor: string }> = [
    { id: 'nw', className: '-top-1.5 -left-1.5', cursor: 'cursor-nwse-resize' },
    { id: 'n', className: '-top-1.5 left-1/2 -translate-x-1/2', cursor: 'cursor-ns-resize' },
    { id: 'ne', className: '-top-1.5 -right-1.5', cursor: 'cursor-nesw-resize' },
    { id: 'e', className: 'top-1/2 -translate-y-1/2 -right-1.5', cursor: 'cursor-ew-resize' },
    { id: 'se', className: '-bottom-1.5 -right-1.5', cursor: 'cursor-nwse-resize' },
    { id: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2', cursor: 'cursor-ns-resize' },
    { id: 'sw', className: '-bottom-1.5 -left-1.5', cursor: 'cursor-nesw-resize' },
    { id: 'w', className: 'top-1/2 -translate-y-1/2 -left-1.5', cursor: 'cursor-ew-resize' },
  ];

  return (
    <div className="w-full rounded-xl bg-[#EEEEE9] p-3 flex items-center justify-center">
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        className={`relative inline-block max-w-full select-none touch-none ${
          selections.length < maxBoxes ? 'cursor-crosshair' : 'cursor-default'
        }`}
      >
        <img
          src={imageUrl}
          alt={imageAlt}
          referrerPolicy="no-referrer"
          draggable={false}
          className="block max-h-[460px] w-auto max-w-full rounded-lg pointer-events-none"
        />

        {selections.map((sel, index) => {
          const isActive = sel.id === activeSelectionId;
          return (
            <div
              key={sel.id}
              onPointerDown={(e) => startMove(e, sel)}
              style={{
                left: `${sel.leftPct}%`,
                top: `${sel.topPct}%`,
                width: `${sel.widthPct}%`,
                height: `${sel.heightPct}%`,
              }}
              className={`absolute rounded-[3px] cursor-move transition-colors ${
                isActive
                  ? 'border-2 border-[#4D7529] bg-[#E3F0CE]/25 shadow-[0_0_0_1px_rgba(255,255,255,0.75)] z-20'
                  : 'border-2 border-[#1B1C19]/75 bg-white/15 hover:border-[#4D7529] z-10'
              }`}
            >
              <span
                className={`absolute -top-5 left-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold leading-none tabular-nums pointer-events-none ${
                  isActive
                    ? 'bg-[#4D7529] text-white'
                    : 'bg-[#1B1C19] text-white'
                }`}
              >
                {index + 1}
              </span>

              {isActive &&
                handles.map((h) => (
                  <div
                    key={h.id}
                    onPointerDown={(e) => startResize(e, sel, h.id)}
                    className={`absolute w-3 h-3 rounded-xs bg-white border border-[#4D7529] shadow-xs ${h.className} ${h.cursor}`}
                  />
                ))}
            </div>
          );
        })}

        {draftBox && draftBox.widthPct > 0.5 && draftBox.heightPct > 0.5 && (
          <div
            style={{
              left: `${draftBox.leftPct}%`,
              top: `${draftBox.topPct}%`,
              width: `${draftBox.widthPct}%`,
              height: `${draftBox.heightPct}%`,
            }}
            className="absolute border-2 border-dashed border-[#4D7529] bg-[#E3F0CE]/30 pointer-events-none z-30"
          />
        )}
      </div>
    </div>
  );
};
