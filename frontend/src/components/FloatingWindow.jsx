import { useEffect, useRef, useState } from 'react';

const NO_DRAG_SELECTOR = 'button, input, textarea, select, a, [data-no-drag]';

function getViewportBounds() {
  if (typeof window === 'undefined') {
    return { vw: 1280, vh: 800 };
  }
  return { vw: window.innerWidth, vh: window.innerHeight };
}

function clampPosition(x, y, width, vw, vh) {
  const minX = width <= vw - 16 ? 8 : -(width - 100);
  const maxX = width <= vw - 16 ? Math.max(8, vw - width - 8) : vw - 100;
  const maxY = Math.max(8, vh - 64);
  return {
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(8, Math.min(maxY, y)),
  };
}

export default function FloatingWindow({
  children,
  defaultWidth = 540,
  minWidth = 320,
  minHeight = 220,
  anchorOffsetLeft = 0,
  defaultTop = 76,
  zIndex = 2000,
  role,
  ariaModal,
  ariaLabel,
  ariaLabelledBy,
  className = '',
}) {
  const panelRef = useRef(null);
  const dragCleanupRef = useRef(null);

  const [box, setBox] = useState(() => {
    const { vw, vh } = getViewportBounds();
    const availStart = vw >= 768 ? anchorOffsetLeft : 12;
    const availWidth = Math.max(320, vw - availStart - 16);
    const width = Math.min(defaultWidth, vw - 24);
    const x = Math.max(12, Math.min(vw - width - 12, Math.round(availStart + (availWidth - width) / 2)));
    const y = Math.max(12, Math.min(defaultTop, vh - 180));
    return { x, y, width, height: null };
  });

  const [prevBox, setPrevBox] = useState(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);

  useEffect(() => {
    if (!isInteracting) return;
    document.body.classList.add('select-none');
    return () => {
      document.body.classList.remove('select-none');
    };
  }, [isInteracting]);

  useEffect(() => {
    const onResize = () => {
      const { vw, vh } = getViewportBounds();
      setBox((prev) => {
        const width = Math.min(prev.width, vw - 16);
        const height = prev.height != null ? Math.min(prev.height, vh - 16) : null;
        const pos = clampPosition(prev.x, prev.y, width, vw, vh);
        return { x: pos.x, y: pos.y, width, height };
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      dragCleanupRef.current?.();
    };
  }, []);

  const beginPointerTracking = (onMove) => {
    dragCleanupRef.current?.();
    setIsInteracting(true);

    const handleMove = (moveEvent) => {
      onMove(moveEvent);
    };
    const handleUp = () => {
      setIsInteracting(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      dragCleanupRef.current = null;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    dragCleanupRef.current = handleUp;
  };

  const handlePanelPointerDown = (e) => {
    if (e.button !== 0) return;
    const handle = e.target.closest('[data-drag-handle]');
    if (!handle) return;
    if (e.target.closest(NO_DRAG_SELECTOR)) return;

    e.preventDefault();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = box.x;
    const startY = box.y;
    const currentWidth = panelRef.current?.offsetWidth || box.width;

    beginPointerTracking((moveEvent) => {
      const { vw, vh } = getViewportBounds();
      const pos = clampPosition(
        startX + (moveEvent.clientX - startClientX),
        startY + (moveEvent.clientY - startClientY),
        currentWidth,
        vw,
        vh
      );
      setBox((prev) => ({ ...prev, x: pos.x, y: pos.y }));
    });
  };

  const startResize = (direction) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = panelRef.current?.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startBox = {
      x: box.x,
      y: box.y,
      width: rect ? Math.round(rect.width) : box.width,
      height: rect ? Math.round(rect.height) : box.height ?? minHeight,
    };

    setIsExpanded(false);
    setPrevBox(null);

    beginPointerTracking((moveEvent) => {
      const { vw, vh } = getViewportBounds();
      const dx = moveEvent.clientX - startClientX;
      const dy = moveEvent.clientY - startClientY;

      let nextX = startBox.x;
      let nextWidth = startBox.width;
      let nextHeight = startBox.height;

      const maxWidth = Math.max(minWidth, vw - 16);
      const maxHeight = Math.max(minHeight, vh - 16);

      if (direction.includes('right')) {
        const clampedMax = Math.min(maxWidth, vw - startBox.x - 8);
        nextWidth = Math.max(minWidth, Math.min(clampedMax, startBox.width + dx));
      }

      if (direction.includes('left')) {
        const rightEdge = startBox.x + startBox.width;
        const proposedWidth = Math.max(minWidth, Math.min(maxWidth, startBox.width - dx));
        const maxLeftWidth = rightEdge - 8;
        nextWidth = Math.min(proposedWidth, maxLeftWidth);
        nextX = rightEdge - nextWidth;
      }

      if (direction.includes('bottom')) {
        const clampedMaxH = Math.min(maxHeight, vh - startBox.y - 8);
        nextHeight = Math.max(minHeight, Math.min(clampedMaxH, startBox.height + dy));
      }

      setBox({
        x: Math.round(nextX),
        y: startBox.y,
        width: Math.round(nextWidth),
        height: Math.round(nextHeight),
      });
    });
  };

  const toggleExpand = () => {
    const { vw, vh } = getViewportBounds();
    if (isExpanded && prevBox) {
      const clampedW = Math.min(prevBox.width, vw - 16);
      const clampedH = prevBox.height != null ? Math.min(prevBox.height, vh - 16) : null;
      const pos = clampPosition(prevBox.x, prevBox.y, clampedW, vw, vh);
      setBox({ x: pos.x, y: pos.y, width: clampedW, height: clampedH });
      setIsExpanded(false);
      setPrevBox(null);
      return;
    }

    setPrevBox({
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    });

    const availStart = vw >= 768 ? anchorOffsetLeft : 12;
    const availWidth = Math.max(minWidth, vw - availStart - 16);
    const expandedW = Math.min(820, availWidth, vw - 24);
    const expandedH = Math.min(Math.round(vh * 0.8), vh - 32);
    const expandedX = Math.max(12, Math.min(vw - expandedW - 12, Math.round(availStart + (availWidth - expandedW) / 2)));
    const expandedY = Math.max(16, Math.round((vh - expandedH) / 2));

    setBox({ x: expandedX, y: expandedY, width: expandedW, height: expandedH });
    setIsExpanded(true);
  };

  const isCustomHeight = box.height !== null;
  const content =
    typeof children === 'function'
      ? children({ isCustomHeight, isExpanded, toggleExpand })
      : children;

  return (
    <div
      ref={panelRef}
      role={role}
      aria-modal={ariaModal}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onPointerDown={handlePanelPointerDown}
      style={{
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.width}px`,
        height: box.height !== null ? `${box.height}px` : undefined,
        maxHeight: box.height !== null ? 'calc(100vh - 16px)' : 'calc(100vh - 24px)',
        zIndex,
      }}
      className={`fixed glass-panel rounded-3xl shadow-xl shadow-green-900/10 pointer-events-auto flex flex-col overflow-hidden ${className}`}
    >
      {/* Glass specular top reflection highlight */}
      <div className="absolute inset-x-8 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-white to-transparent pointer-events-none" />

      {/* Subtle top drag pill */}
      <div
        data-drag-handle
        title="Pencereyi taşımak için sürükleyin"
        className="flex justify-center pt-2 pb-0.5 cursor-grab active:cursor-grabbing shrink-0 select-none"
      >
        <span className="w-10 h-1 rounded-full bg-zinc-400/50 hover:bg-zinc-500/70 transition-colors" />
      </div>

      {/* Main Window Body */}
      <div className="flex-1 min-h-0 flex flex-col overflow-y-auto px-4 pb-4 pt-1.5 sm:px-6 sm:pb-6 sm:pt-2">
        {content}
      </div>

      {/* Edge & Corner Resize Handles */}
      <div
        data-no-drag
        onPointerDown={startResize('left')}
        title="Genişliği ayarlamak için sürükleyin"
        className="absolute top-4 bottom-4 left-0 w-2 cursor-ew-resize z-20"
      />
      <div
        data-no-drag
        onPointerDown={startResize('right')}
        title="Genişliği ayarlamak için sürükleyin"
        className="absolute top-4 bottom-4 right-0 w-2 cursor-ew-resize z-20"
      />
      <div
        data-no-drag
        onPointerDown={startResize('bottom')}
        title="Yüksekliği ayarlamak için sürükleyin"
        className="absolute left-4 right-4 bottom-0 h-2 cursor-ns-resize z-20"
      />
      <div
        data-no-drag
        onPointerDown={startResize('bottom-left')}
        title="Boyutu ayarlamak için sürükleyin"
        className="absolute left-0 bottom-0 w-4 h-4 cursor-nesw-resize z-30"
      />
      <div
        data-no-drag
        onPointerDown={startResize('bottom-right')}
        title="Boyutu ayarlamak için sürükleyin"
        className="absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize z-30 flex items-end justify-end p-1.5"
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none text-zinc-400"
        >
          <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}
