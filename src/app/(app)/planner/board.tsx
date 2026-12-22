"use client";

import { useId, useState, useTransition } from "react";
import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type Announcements, type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ActionButton } from "@/components/forms";
import { Badge, cx } from "@/components/ui";
import { deleteBlock, reorderBlocks, setBlockStatus } from "./actions";

export interface BoardBlock {
  id: string;
  title: string;
  category: string;
  start: string;
  end: string;
  fixed: boolean;
  status: "planned" | "done" | "skipped";
  current: boolean;
  source: string;
}

const CAT_STYLE: Record<string, string> = {
  study: "border-l-indigo-500",
  practice: "border-l-violet-500",
  career: "border-l-emerald-500",
  university: "border-l-sky-500",
  break: "border-l-slate-300",
  personal: "border-l-amber-500",
  commitment: "border-l-rose-500",
};

function Row({ b }: { b: BoardBlock }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: b.id, disabled: b.fixed });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx(
        "flex items-center gap-2 rounded-lg border border-l-4 border-line bg-card p-2.5",
        CAT_STYLE[b.category],
        isDragging && "z-10 shadow-lg",
        b.current && "ring-2 ring-accent",
        b.status !== "planned" && "opacity-60",
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        disabled={b.fixed}
        aria-label={b.fixed ? `${b.title} is fixed` : `Drag to reorder ${b.title}`}
        className={cx("touch-none px-1 text-muted", b.fixed ? "cursor-not-allowed opacity-40" : "cursor-grab active:cursor-grabbing")}
      >
        ⠿
      </button>
      <div className="w-24 shrink-0 text-xs tabular-nums text-muted">{b.start}–{b.end}</div>
      <div className="min-w-0 flex-1">
        <div className={cx("truncate text-sm", b.status === "done" && "line-through")}>{b.title}</div>
        <div className="flex flex-wrap gap-1">
          <span className="text-xs text-muted">{b.category}</span>
          {b.fixed && <Badge>fixed</Badge>}
          {b.current && <Badge tone="accent">now</Badge>}
          {b.source === "claude_proposal" && <Badge tone="accent">Claude</Badge>}
          {b.status !== "planned" && <Badge tone={b.status === "done" ? "ok" : "bad"}>{b.status}</Badge>}
        </div>
      </div>
      {b.status === "planned" ? (
        <>
          <ActionButton action={setBlockStatus} fields={{ id: b.id, status: "done" }} variant="ghost">Done</ActionButton>
          <ActionButton action={setBlockStatus} fields={{ id: b.id, status: "skipped" }} variant="ghost">Skip</ActionButton>
        </>
      ) : (
        <ActionButton action={setBlockStatus} fields={{ id: b.id, status: "planned" }} variant="ghost">Undo</ActionButton>
      )}
      <ActionButton action={deleteBlock} fields={{ id: b.id }} variant="ghost" confirm={`Remove "${b.title}" from the plan?`}>✕</ActionButton>
    </li>
  );
}

export function ScheduleBoard({ date, blocks }: { date: string; blocks: BoardBlock[] }) {
  const [order, setOrder] = useState(blocks);
  const [pending, start] = useTransition();
  // A stable id keeps dnd-kit's generated aria-describedby ids identical on the
  // server and the client (otherwise hydration fails).
  const dndId = useId();
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const titleOf = (id: string | number | undefined) => order.find((b) => b.id === id)?.title ?? "block";
  const positionOf = (id: string | number | undefined) => order.findIndex((b) => b.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)}. Position ${positionOf(active.id)} of ${order.length}.`,
    onDragOver: ({ active, over }) =>
      over ? `${titleOf(active.id)} moved to position ${positionOf(over.id)} of ${order.length}.` : `${titleOf(active.id)} is not over a valid position.`,
    onDragEnd: ({ active, over }) =>
      over ? `${titleOf(active.id)} dropped at position ${positionOf(over.id)}. Times are recalculated.` : `${titleOf(active.id)} dropped.`,
    onDragCancel: ({ active }) => `Reordering cancelled. ${titleOf(active.id)} returned to its place.`,
  };

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = order.findIndex((b) => b.id === e.active.id);
    const to = order.findIndex((b) => b.id === e.over!.id);
    const next = arrayMove(order, from, to);
    setOrder(next);
    setError(null);
    start(async () => {
      const res = await reorderBlocks(date, next.map((b) => b.id));
      if (!res.ok) {
        setError(res.error);
        setOrder(blocks);
      }
    });
  }

  return (
    <div>
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements }}>
        <SortableContext items={order.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          <ol className={cx("space-y-1.5", pending && "opacity-70")} aria-busy={pending}>
            {order.map((b) => <Row key={b.id} b={b} />)}
          </ol>
        </SortableContext>
      </DndContext>
      <p className="mt-2 text-xs text-muted">
        Drag the ⠿ handle (or focus it and use Space + arrow keys) to reorder. Fixed commitments keep their time; other blocks are re-timed around them.
      </p>
      {error && <p className="mt-2 rounded-md bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
    </div>
  );
}
