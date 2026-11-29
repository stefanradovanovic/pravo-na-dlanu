import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useReactFlow,
  useStore,
  type Viewport,
} from "@xyflow/react";
import { Minus, Plus, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  isTerritorialConnection,
  type HierarchyConnection,
  type HierarchyEntry,
} from "@/lib/institution-hierarchy";
import { courtEdgePath, measureCourtColumns } from "./court-edge-path";
import "@xyflow/react/dist/style.css";

const maxZoom = 8;
const zoomStep = 1.45;
export type HierarchyBranch<T extends HierarchyEntry = HierarchyEntry> = {
  office: T;
  children: HierarchyBranch<T>[];
};

export type EntryLinkHandler = (
  event: MouseEvent<HTMLAnchorElement>,
  id: string,
) => void;

type MapPoint = {
  office: HierarchyEntry;
  side: -1 | 1;
  hasChildren: boolean;
  x: number;
  y: number;
};

type LabelSize = { width: number; height: number };

function layout(
  roots: HierarchyBranch[],
  sizes: ReadonlyMap<string, LabelSize>,
  courts: boolean,
) {
  const columnWidth = courts ? 304 : 280;
  const graphWidth = columnWidth * 7;
  const rowGap = courts ? 16 : 8;
  const branchGap = courts ? 32 : rowGap;
  const positions = new Map<string, MapPoint>();
  function place(
    branch: HierarchyBranch,
    column: number,
    top: number,
    side: -1 | 1,
  ): number {
    let childrenBottom = top;
    for (const child of branch.children) {
      childrenBottom = place(child, column + 1, childrenBottom, side) + rowGap;
    }
    const labelHeight = sizes.get(branch.office.id)?.height ?? 42;
    const bottom = Math.max(top + labelHeight, childrenBottom - rowGap);
    positions.set(branch.office.id, {
      office: branch.office,
      side,
      hasChildren: branch.children.length > 0,
      x: graphWidth / 2 + side * column * columnWidth,
      y: (top + bottom) / 2,
    });
    return bottom;
  }
  function stack(offices: HierarchyBranch[], center: number, gap: number) {
    let offset = 0;
    let previousParent: string | null = null;
    for (const { office } of offices) {
      if (offset > 0) offset += previousParent === office.parentId ? gap : 32;
      const height = sizes.get(office.id)?.height ?? 42;
      positions.get(office.id)!.y = offset + height / 2;
      offset += height;
      previousParent = office.parentId;
    }
    for (const { office } of offices) {
      positions.get(office.id)!.y += center - offset / 2;
    }
  }

  let bottom = 64;
  for (const root of roots) {
    if (root.office.level === "constitutional") {
      const supreme = roots.find(({ office }) => office.level === "supreme");
      const center = supreme && positions.get(supreme.office.id);
      if (center) {
        positions.set(root.office.id, {
          office: root.office,
          x: center.x,
          y: center.y + 92,
          side: 1,
          hasChildren: false,
        });
        continue;
      }
    }
    const sides = ([-1, 1] as const).map((side) => ({
      side,
      bottom,
      branches: [] as HierarchyBranch[],
    }));
    const special = root.children.filter(
      ({ office }) => office.level === "special",
    );
    for (const branch of root.children) {
      if (branch.office.level === "special") continue;
      const group = sides[0].bottom <= sides[1].bottom ? sides[0] : sides[1];
      group.branches.push(branch);
      group.bottom = place(branch, 1, group.bottom, group.side) + branchGap;
    }
    const end = Math.max(
      ...sides.map((group) => group.bottom),
      bottom + (sizes.get(root.office.id)?.height ?? 42),
    );
    const center = (bottom + end) / 2;
    positions.set(root.office.id, {
      office: root.office,
      hasChildren: root.children.length > 0,
      x: graphWidth / 2,
      y: center,
      side: 1,
    });
    for (const { branches } of sides) {
      stack(branches, center, courts ? 40 : 32);
      if (courts) continue;
      const appeals = branches.filter(
        ({ office }) => office.level === "appeal",
      );
      if (!appeals.length) continue;
      const higher = appeals.flatMap(({ children }) =>
        children.filter(({ office }) => office.level === "higher"),
      );
      const appealCenter =
        appeals.reduce(
          (sum, { office }) => sum + positions.get(office.id)!.y,
          0,
        ) / appeals.length;
      stack(higher, appealCenter, 16);
    }
    const specialY = center + 144;
    special.forEach(({ office }, index) => {
      positions.set(office.id, {
        office,
        side: 1,
        hasChildren: false,
        x: graphWidth / 2 + (index - (special.length - 1) / 2) * 184,
        y: specialY,
      });
    });
    bottom =
      Math.max(
        end,
        ...special.map(
          ({ office }) => specialY + (sizes.get(office.id)?.height ?? 42) / 2,
        ),
      ) + 16;
  }
  const points = Array.from(positions.values());
  return {
    positions,
    points,
    columns: courts ? measureCourtColumns(points, sizes) : [],
    width: graphWidth,
    height: Math.ceil(bottom),
  };
}
function MapLevels({
  worldWidth,
  courts,
}: {
  worldWidth: number;
  courts: boolean;
}) {
  const [x, , zoom] = useStore((state) => state.transform);
  const levels = courts
    ? [
        "Основни",
        "Судови и одељења",
        "Апелациони и Управни",
        "Републички ниво",
        "Апелациони и Управни",
        "Судови и одељења",
        "Основни",
      ]
    : [
        "Основна",
        "Виша",
        "Апелациона",
        "Врховно",
        "Апелациона",
        "Виша",
        "Основна",
      ];
  return (
    <div className="prosecution-map-levels" aria-hidden="true">
      <div
        style={{
          width: worldWidth,
          transformOrigin: "left center",
          transform: `translateX(${x}px) scale(${zoom})`,
        }}
      >
        {levels.map((label, column) => (
          <span key={column}>{label}</span>
        ))}
      </div>
    </div>
  );
}
function MapToolbar({
  minZoom,
  onFit,
}: {
  minZoom: number;
  onFit: () => void;
}) {
  const zoom = useStore(({ transform }) => transform[2]);
  const { zoomTo } = useReactFlow();

  return (
    <div
      className="prosecution-map-toolbar"
      data-theme="light"
      role="group"
      aria-label="Контроле мапе"
    >
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Умањи мапу"
        title="Умањи мапу"
        disabled={zoom <= minZoom}
        focusableWhenDisabled
        onClick={() => void zoomTo(zoom / zoomStep)}
      >
        <Minus aria-hidden="true" />
      </Button>
      <span className="prosecution-map-scale" aria-label="Увећање">
        {Math.round(zoom * 100)}%
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Увећај мапу"
        title="Увећај мапу"
        disabled={zoom >= maxZoom}
        focusableWhenDisabled
        onClick={() => void zoomTo(zoom * zoomStep)}
      >
        <Plus aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Цела мрежа"
        title="Цела мрежа"
        onClick={onFit}
      >
        <Scan aria-hidden="true" />
      </Button>
    </div>
  );
}

export type MapSearchTarget = { id: string; focus?: boolean };

type MapProps = {
  roots: HierarchyBranch[];
  selectedId?: string;
  searchTarget?: MapSearchTarget;
  highlighted: ReadonlySet<string>;
  onSelect: EntryLinkHandler;
  onReset: () => void;
  courtConnections?: HierarchyConnection[];
};

function MapContent({
  roots,
  selectedId,
  searchTarget,
  highlighted,
  onSelect,
  onReset,
  courtConnections,
}: MapProps) {
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const zoom = useStore(({ transform }) => transform[2]);
  const { setViewport, viewportInitialized } = useReactFlow();
  const canvas = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<HTMLDivElement | null>(null);
  const [sizes, setSizes] = useState<ReadonlyMap<string, LabelSize>>(new Map());
  const courts = Boolean(courtConnections);
  const graph = useMemo(
    () => layout(roots, sizes, courts),
    [roots, sizes, courts],
  );
  const { points, positions, columns, width: graphWidth } = graph;
  const connections = useMemo(
    () =>
      courtConnections ??
      points.flatMap(({ office }) =>
        office.parentId
          ? [
              {
                parentId: office.parentId,
                childId: office.id,
                kind: "higher" as const,
              },
            ]
          : [],
      ),
    [courtConnections, points],
  );
  const [showTerritory, setShowTerritory] = useState(false);
  const [hoveredId, setHoveredId] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const traceId = hoveredId ?? (selectedId ? undefined : searchTarget?.id);
  const activeId = dragging ? undefined : (traceId ?? selectedId);
  const activePath = useMemo(() => {
    if (courts && activeId) {
      const neighbors = new Set([activeId]);
      for (const edge of connections) {
        if (!showTerritory && isTerritorialConnection(edge)) continue;
        if (edge.childId === activeId) neighbors.add(edge.parentId);
        if (edge.parentId === activeId) neighbors.add(edge.childId);
      }
      return neighbors;
    }
    if (!traceId || dragging) return highlighted;
    const path = new Set<string>();
    let point = positions.get(traceId);
    while (point) {
      path.add(point.office.id);
      point = positions.get(point.office.parentId ?? "");
    }
    if (path.size === 1) {
      for (const child of points) {
        if (child.office.parentId === traceId) path.add(child.office.id);
      }
    }
    return path;
  }, [
    traceId,
    dragging,
    highlighted,
    points,
    positions,
    courts,
    connections,
    showTerritory,
    activeId,
  ]);
  const [viewport, setCamera] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const scrollbar = useRef<HTMLDivElement>(null);
  const scrollable = width > 0 && graphWidth * zoom > width + 1;
  useLayoutEffect(() => {
    if (scrollbar.current) scrollbar.current.scrollLeft = -viewport.x;
  }, [viewport, scrollable]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const scrollHorizontally = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const bar = scrollbar.current;
      const horizontal = event.shiftKey
        ? event.deltaX || event.deltaY
        : event.deltaX;
      const sideways =
        event.shiftKey ||
        (horizontal !== 0 && Math.abs(horizontal) >= Math.abs(event.deltaY));
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? sideways
            ? element.clientWidth
            : window.innerHeight
          : event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? 16
            : 1;
      if (sideways) {
        if (bar) bar.scrollLeft += horizontal * unit;
      } else {
        window.scrollBy({ top: event.deltaY * unit, behavior: "instant" });
      }
    };
    element.addEventListener("wheel", scrollHorizontally, {
      passive: false,
      capture: true,
    });
    return () => element.removeEventListener("wheel", scrollHorizontally, true);
  }, []);
  const [overviewHeight, setOverviewHeight] = useState(0);
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const measure = () => setOverviewHeight(element.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const fitZoom =
    Math.min(1, width / graphWidth, overviewHeight / graph.height) || 1;
  const overview = useMemo(
    () => ({ x: (width - graphWidth * fitZoom) / 2, y: 0, zoom: fitZoom }),
    [width, fitZoom, graphWidth],
  );
  const fitted = useRef(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const pageDrag = useRef<{
    pointer: number;
    x: number;
    y: number;
    scroll: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  function finishDrag() {
    pageDrag.current = null;
    setDragging(false);
  }

  useLayoutEffect(() => {
    if (!drawing) return;
    const labels = Array.from(
      drawing.querySelectorAll<HTMLElement>(".prosecution-map-label"),
    );
    const measure = () => {
      const next = new Map(
        labels.map((label) => [
          label.dataset.office!,
          { width: label.offsetWidth, height: label.offsetHeight },
        ]),
      );
      setSizes((previous) =>
        previous.size === next.size &&
        [...next].every(
          ([id, size]) =>
            previous.get(id)?.width === size.width &&
            previous.get(id)?.height === size.height,
        )
          ? previous
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    labels.forEach((label) => observer.observe(label));
    return () => observer.disconnect();
  }, [drawing, roots]);

  useLayoutEffect(() => {
    if (!viewportInitialized || !width) return;
    void setViewport(
      fitted.current
        ? overview
        : { x: (width - graphWidth) / 2, y: 0, zoom: 1 },
    );
  }, [overview, width, graphWidth, setViewport, viewportInitialized]);

  const previousZoom = useRef(zoom);
  useLayoutEffect(() => {
    const element = plot.current;
    if (element && zoom !== previousZoom.current) {
      const middle = element.clientHeight / 2;
      element.scrollTop =
        ((element.scrollTop + middle) * zoom) / previousZoom.current - middle;
    }
    previousZoom.current = zoom;
  }, [zoom]);

  const located = useRef<{
    target: MapSearchTarget;
    point: MapPoint;
    width: number;
    height: number;
  } | null>(null);
  useLayoutEffect(() => {
    if (!searchTarget) {
      located.current = null;
      return;
    }
    const point = positions.get(searchTarget.id);
    const label = sizes.get(searchTarget.id);
    const scroller = plot.current;
    if (
      !viewportInitialized ||
      !drawing ||
      !point ||
      !label ||
      !scroller ||
      !width ||
      !overviewHeight
    )
      return;
    const previous = located.current;
    if (
      previous?.target === searchTarget &&
      previous.point === point &&
      previous.width === width &&
      previous.height === overviewHeight
    )
      return;

    // A result must be readable after “Цела мрежа” and fit even on a narrow screen.
    const readableFit = Math.max(
      1,
      Math.min(
        (width - 16) / label.width,
        (overviewHeight - 16) / label.height,
      ),
    );
    const targetZoom = Math.min(Math.max(1, zoom), readableFit);
    fitted.current = false;
    void setViewport({
      x: width / 2 - point.x * targetZoom,
      y: 0,
      zoom: targetZoom,
    });
    // The scrollable canvas takes on its new height when React Flow commits the zoom.
    if (Math.abs(zoom - targetZoom) > 0.001) return;
    scroller.scrollTop = point.y * zoom - scroller.clientHeight / 2;
    const match = drawing.querySelector<HTMLAnchorElement>(
      "[data-search-match]",
    );
    if (match && previous?.target !== searchTarget) {
      if (searchTarget.focus) {
        canvas.current
          ?.closest(".prosecution-map")
          ?.scrollIntoView({ block: "center", behavior: "instant" });
        match.focus({ preventScroll: true });
      } else if (!selectedId) {
        const box = match.getBoundingClientRect();
        const visible = window.visualViewport;
        const top =
          Math.max(
            visible?.offsetTop ?? 0,
            document.querySelector(".site-header")?.getBoundingClientRect()
              .bottom ?? 0,
          ) + 16;
        const bottom =
          (visible?.offsetTop ?? 0) +
          (visible?.height ?? window.innerHeight) -
          16;
        const delta =
          box.bottom > bottom
            ? box.bottom - bottom
            : Math.min(0, box.top - top);
        if (delta) window.scrollBy({ top: delta, behavior: "instant" });
      }
    }
    located.current = {
      target: searchTarget,
      point,
      width,
      height: overviewHeight,
    };
  }, [
    searchTarget,
    selectedId,
    positions,
    sizes,
    drawing,
    width,
    overviewHeight,
    zoom,
    setViewport,
    viewportInitialized,
  ]);

  const initialPositionSet = useRef(false);
  useEffect(() => {
    if (
      !drawing ||
      !sizes.size ||
      !viewportInitialized ||
      initialPositionSet.current
    )
      return;
    initialPositionSet.current = true;
    if (window.location.hash) return;

    let cancelled = false;
    void document.fonts.ready.then(() => {
      requestAnimationFrame(() => {
        if (cancelled || window.location.hash || located.current) return;
        const root = drawing.querySelector<HTMLElement>(
          '[data-level="supreme"]',
        );
        if (!root || !plot.current) return;
        const bounds = plot.current.getBoundingClientRect();
        const node = root.getBoundingClientRect();
        plot.current.scrollTop +=
          node.top + node.height / 2 - bounds.top - bounds.height / 2;
      });
    });
    return () => {
      cancelled = true;
      initialPositionSet.current = false;
    };
  }, [drawing, sizes.size, viewportInitialized]);

  const edges = useMemo(
    () =>
      connections.flatMap((connection) => {
        if (isTerritorialConnection(connection) && !showTerritory) return [];
        const from = positions.get(connection.parentId);
        const to = positions.get(connection.childId);
        const label = from && sizes.get(from.office.id);
        const target = to && sizes.get(to.office.id);
        if (!from || !to || !label || !target) return [];
        const side = to.x < from.x ? -1 : 1;
        const start = from.x + (side * label.width) / 2;
        const end = to.x - (side * target.width) / 2;
        const bend = (start + end) / 2;
        return [
          {
            id: courts
              ? `${connection.parentId}--${connection.childId}`
              : to.office.id,
            parentId: from.office.id,
            childId: to.office.id,
            kind: connection.kind,
            path: courts
              ? courtEdgePath(columns, from, to, label.width, target.width)
              : to.office.level === "special"
                ? `M ${from.x} ${from.y + label.height / 2} C ${from.x} ${(from.y + to.y) / 2} ${to.x} ${(from.y + to.y) / 2} ${to.x} ${to.y - target.height / 2}`
                : `M ${start} ${from.y} C ${bend} ${from.y} ${bend} ${to.y} ${end} ${to.y}`,
          },
        ];
      }),
    [columns, connections, courts, positions, showTerritory, sizes],
  );

  return (
    <section
      className="prosecution-map"
      aria-label={
        courts ? "Мапа судова Србије" : "Мапа хијерархије јавних тужилаштава"
      }
    >
      <header className="prosecution-map-caption">
        <p id="prosecution-map-instructions">
          Увећајте мапу дугметом + или са два прста. Превуците је да је померите
          и изаберите {courts ? "суд" : "тужилаштво"} за детаље.
        </p>
      </header>
      <MapLevels worldWidth={graphWidth} courts={courts} />
      <div
        ref={canvas}
        onPointerLeave={() => setHoveredId(undefined)}
        data-dragging={dragging || undefined}
        className="prosecution-map-canvas"
        onTouchStartCapture={(event) => {
          const touch = event.touches[0];
          touchStart.current =
            event.touches.length === 1
              ? { x: touch.clientX, y: touch.clientY }
              : null;
        }}
        onTouchMoveCapture={(event) => {
          const start = touchStart.current;
          if (!start || event.touches.length !== 1) return;
          const touch = event.touches[0];
          if (
            Math.abs(touch.clientY - start.y) >
            Math.abs(touch.clientX - start.x)
          ) {
            event.stopPropagation();
          }
        }}
        onPointerDownCapture={(event) => {
          if (
            event.pointerType !== "mouse" ||
            event.button !== 0 ||
            event.target === plot.current ||
            (event.target as Element).closest(
              ".prosecution-map-toolbar, .prosecution-map-scrollbar",
            )
          )
            return;
          suppressClick.current = false;
          (event.target as Element).setPointerCapture(event.pointerId);
          pageDrag.current = {
            pointer: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            scroll: plot.current?.scrollTop ?? 0,
            moved: false,
          };
        }}
        onPointerMoveCapture={(event) => {
          const drag = pageDrag.current;
          if (!drag || drag.pointer !== event.pointerId) return;
          if (!(event.buttons & 1)) {
            finishDrag();
            return;
          }
          const distance = event.clientY - drag.y;
          if (!drag.moved) {
            if (Math.hypot(event.clientX - drag.x, distance) < 4) return;
            drag.moved = true;
            setDragging(true);
          }
          suppressClick.current = true;
          if (plot.current) plot.current.scrollTop = drag.scroll - distance;
        }}
        onLostPointerCapture={finishDrag}
        onPointerCancelCapture={finishDrag}
        onPointerUpCapture={finishDrag}
        onClickCapture={(event) => {
          if (suppressClick.current) {
            suppressClick.current = false;
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        aria-describedby="prosecution-map-instructions"
      >
        <MapToolbar
          minZoom={Math.min(0.5, fitZoom)}
          onFit={() => {
            fitted.current = true;
            void setViewport(overview);
            onReset();
          }}
        />
        <div ref={plot} className="prosecution-map-plot">
          <div
            style={{
              height: Math.max(overviewHeight, Math.ceil(graph.height * zoom)),
            }}
          >
            <ReactFlow
              minZoom={Math.min(0.5, fitZoom)}
              maxZoom={maxZoom}
              viewport={viewport}
              onViewportChange={(next) => {
                const remaining = width - graphWidth * next.zoom;
                const x =
                  remaining >= 0
                    ? remaining / 2
                    : Math.max(remaining, Math.min(0, next.x));
                setCamera({ x, y: 0, zoom: next.zoom });
              }}
              panOnDrag={[0]}
              panActivationKeyCode={null}
              paneClickDistance={4}
              zoomOnScroll={false}
              zoomActivationKeyCode={null}
              preventScrolling={false}
              zoomOnDoubleClick={false}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              disableKeyboardA11y
              proOptions={{ hideAttribution: true }}
            >
              {width > 1 && height > 1 && (
                <ViewportPortal>
                  <div
                    ref={setDrawing}
                    className="prosecution-map-drawing"
                    style={{ height: graph.height, width: graphWidth }}
                  >
                    <svg
                      className="prosecution-map-edges"
                      width={graphWidth}
                      height={graph.height}
                      aria-hidden="true"
                    >
                      {edges.map((edge) => (
                        <g
                          key={edge.id}
                          onPointerEnter={(event) => {
                            if (event.pointerType !== "touch")
                              setHoveredId(edge.childId);
                          }}
                          onPointerLeave={() => setHoveredId(undefined)}
                        >
                          <defs>
                            <path
                              id={`prosecution-edge-${edge.id}`}
                              d={edge.path}
                            />
                          </defs>
                          <use
                            href={`#prosecution-edge-${edge.id}`}
                            data-connection={edge.kind}
                            data-highlighted={
                              (courts
                                ? activeId === edge.childId ||
                                  activeId === edge.parentId
                                : activePath.has(edge.childId) &&
                                  activePath.has(edge.parentId)) || undefined
                            }
                          />
                          <use
                            href={`#prosecution-edge-${edge.id}`}
                            className="prosecution-edge-target"
                          />
                        </g>
                      ))}
                    </svg>
                    {points.map(({ office, x, y, side, hasChildren }) => {
                      return (
                        <a
                          key={office.id}
                          href={`#${office.id}`}
                          className="prosecution-map-point"
                          draggable={false}
                          aria-haspopup="dialog"
                          title={office.name}
                          aria-label={office.name}
                          aria-current={
                            office.id === selectedId ? "true" : undefined
                          }
                          data-side={side === -1 ? "left" : "right"}
                          data-level={office.level}
                          data-search-match={
                            office.id === searchTarget?.id || undefined
                          }
                          data-highlighted={
                            activePath.has(office.id) || undefined
                          }
                          data-transitional={
                            Boolean(office.transitionalNote) || undefined
                          }
                          style={{
                            left: x,
                            top: y,
                            height: sizes.get(office.id)?.height ?? 42,
                            transform: "translate(-50%, -50%)",
                          }}
                          onPointerEnter={(event) => {
                            if (event.pointerType !== "touch")
                              setHoveredId(office.id);
                          }}
                          onPointerLeave={() => setHoveredId(undefined)}
                          onClick={(event) => onSelect(event, office.id)}
                        >
                          <span
                            className="prosecution-map-label"
                            data-office={office.id}
                            data-visible
                            aria-hidden="true"
                          >
                            {office.level !== "constitutional" && (
                              <span className="prosecution-map-marker" />
                            )}
                            {office.level === "supreme" && !courts && (
                              <span className="prosecution-map-outlet prosecution-map-bottom-dot" />
                            )}
                            {office.name}
                            {office.level === "constitutional" && (
                              <small className="block">
                                Самосталан уставни орган
                              </small>
                            )}
                            {hasChildren && (
                              <span className="prosecution-map-outlet" />
                            )}
                          </span>
                        </a>
                      );
                    })}
                  </div>
                </ViewportPortal>
              )}
            </ReactFlow>
          </div>
        </div>
        {scrollable && (
          <div
            className="prosecution-map-scrollbar"
            ref={scrollbar}
            role="region"
            aria-label="Хоризонтално померање мапе"
            tabIndex={0}
            onScroll={(event) => {
              const x = -event.currentTarget.scrollLeft;
              if (Math.abs(x - viewport.x) > 0.5)
                void setViewport({ x, y: 0, zoom });
            }}
          >
            <div style={{ width: graphWidth * zoom }} />
          </div>
        )}
      </div>
      <p className="prosecution-map-legend">
        <span>
          <span className="prosecution-map-legend-line" aria-hidden="true" />
          {courts
            ? "Непосредно виши суд"
            : "Веза са непосредно вишим тужилаштвом"}
        </span>
        {courts && (
          <>
            <span>
              <span
                className="prosecution-map-legend-line"
                data-connection="conditional"
                aria-hidden="true"
              />
              Виши суд у одређеним питањима
            </span>
            <span>
              <span
                className="prosecution-map-legend-line"
                data-connection="department"
                aria-hidden="true"
              />
              Одељење суда
            </span>
            <Button
              className="max-w-full"
              size="sm"
              variant={showTerritory ? "secondary" : "outline"}
              aria-pressed={showTerritory}
              onClick={() => setShowTerritory(!showTerritory)}
            >
              <span className="whitespace-normal">
                Подручја одељења и пренета надлежност
              </span>
            </Button>
            {showTerritory && (
              <>
                <span>
                  <span
                    className="prosecution-map-legend-line"
                    data-connection="territory"
                    aria-hidden="true"
                  />
                  Територијални обухват
                </span>
                <span>
                  <span
                    className="prosecution-map-legend-line"
                    data-connection="transfer"
                    aria-hidden="true"
                  />
                  Привремено пренета надлежност
                </span>
              </>
            )}
          </>
        )}
        <span>
          <span className="prosecution-map-legend-diamond" aria-hidden="true" />
          Прелазни законски положај
        </span>
      </p>
    </section>
  );
}
export function HierarchyMap(props: MapProps) {
  return (
    <ReactFlowProvider>
      <MapContent {...props} />
    </ReactFlowProvider>
  );
}
