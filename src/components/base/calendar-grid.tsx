import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { TimeBlockWithMeta, WeekSession } from "@/lib/db";
import { CalendarDayPill } from "./calendar-day-pill";
import { CalendarSessionBlock } from "./calendar-session-block";
import { CalendarTimeBlock } from "./calendar-time-block";

interface CalendarGridProps {
  sessions: WeekSession[];
  timeBlocks: TimeBlockWithMeta[];
  weekDays: Date[];
  startHour: number;
  endHour: number;
  /** Called when the user clicks an empty slot to create a block. */
  onCreateBlock?: (date: Date, hour: number) => void;
  /** Called when the user clicks edit on a block. */
  onEditBlock?: (block: TimeBlockWithMeta) => void;
  /** Called when the user clicks a block to view its details. */
  onViewBlock?: (block: TimeBlockWithMeta) => void;
  /** Called when the user clicks delete on a block. */
  onDeleteBlock?: (block: TimeBlockWithMeta) => void;
  /** Called when the user clicks "start focus" on a block. */
  onStartFocusFromBlock?: (block: TimeBlockWithMeta) => void;
}

const DAY_LABELS_FULL = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

const BASE_HOUR_HEIGHT = 64;
/** Minimum rendered card height shared with calendar-time-block. */
export const MIN_BLOCK_HEIGHT = 36;
// Small visual nudge for overlapping cards; it must not move a card into a
// different hour row like a full-card stack would. Shared with the block card.
export const BLOCK_STACK_OFFSET = 6;

function isToday(date: Date): boolean {
  const today = new Date();
  return (
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear()
  );
}

function toDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function resolveHourFromY(
  y: number,
  layout: DayLayout,
  hours: number[],
): number {
  for (let i = 0; i < hours.length; i++) {
    if (y >= layout.hourTopPx[i] && y < layout.hourTopPx[i + 1]) {
      return hours[i];
    }
  }
  return hours[hours.length - 1] ?? 0;
}

function buildSessionsByDay(
  sessions: WeekSession[],
  /** Session ids that are already shown as logged time blocks — skip them so
   * the same focus time isn't rendered twice on the calendar. */
  hiddenSessionIds: Set<number>,
): Map<string, WeekSession[]> {
  const map = new Map<string, WeekSession[]>();
  for (const s of sessions) {
    if (hiddenSessionIds.has(s.id)) continue;
    const key = toDateString(new Date(s.started_at));
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(s);
  }
  return map;
}

function buildBlocksByDay(
  blocks: TimeBlockWithMeta[],
): Map<string, TimeBlockWithMeta[]> {
  const map = new Map<string, TimeBlockWithMeta[]>();
  for (const b of blocks) {
    const key = toDateString(new Date(b.start_time));
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(b);
  }
  return map;
}

interface PositionedSession {
  session: WeekSession;
  topPx: number;
  heightPx: number;
}

interface PositionedBlock {
  block: TimeBlockWithMeta;
  topPx: number;
  heightPx: number;
  columnIndex: number;
  columnCount: number;
  stackIndex: number;
}

interface DayLayout {
  positioned: PositionedSession[];
  positionedBlocks: PositionedBlock[];
  hourTopPx: number[];
  totalHeight: number;
}

interface BlockWithRange {
  block: TimeBlockWithMeta;
  index: number;
  startMs: number;
  endMs: number;
}

interface BlockColumn {
  columnIndex: number;
  columnCount: number;
  stackIndex: number;
}

/**
 * Assign each block in a connected overlap group a stack index. Overlapping
 * blocks stay in a single column (columnIndex 0 of 1) and are differentiated
 * by stackIndex, which the card uses as a small vertical offset so all remain
 * readable without spreading into separate horizontal lanes.
 */
function assignBlockColumns(
  blocks: BlockWithRange[],
): Map<number, BlockColumn> {
  const sorted = blocks.toSorted((a, b) => a.startMs - b.startMs);
  const columns = new Map<number, BlockColumn>();
  let group: BlockWithRange[] = [];
  let active: { endMs: number }[] = [];

  const finishGroup = () => {
    group.forEach((item, stackIndex) => {
      columns.set(item.index, {
        columnIndex: 0,
        columnCount: 1,
        stackIndex,
      });
    });
    group = [];
    active = [];
  };

  for (const item of sorted) {
    active = active.filter(({ endMs }) => endMs > item.startMs);
    if (active.length === 0 && group.length > 0) finishGroup();

    // Cards have a visual minimum height, so use that rendered extent for
    // collision detection; otherwise adjacent 25-minute cards overlap by
    // several pixels despite having touching time ranges.
    const renderedEndMs = Math.max(
      item.endMs,
      item.startMs + (MIN_BLOCK_HEIGHT / BASE_HOUR_HEIGHT) * 60 * 60 * 1000,
    );
    active.push({ endMs: renderedEndMs });
    group.push(item);
    columns.set(item.index, { columnIndex: 0, columnCount: 1, stackIndex: 0 });
  }
  if (group.length > 0) finishGroup();

  return columns;
}

/**
 * Compute the visible hour window for the shared time axis. The default range
 * (6–22) expands — in whole-hour steps — to include any session or time block
 * that falls outside it, so a 12:30 AM block no longer clamps to the 6 AM row
 * (the reported bug) and an 11 PM session isn't cut off at the bottom.
 *
 * Expansion is based purely on start/end hours: the axis must cover every row a
 * card touches. Returns the default window unchanged when all content fits.
 */
export function computeVisibleHourRange(
  sessions: WeekSession[],
  timeBlocks: TimeBlockWithMeta[],
  defaultStartHour: number,
  defaultEndHour: number,
): { startHour: number; endHour: number } {
  let startHour = defaultStartHour;
  let endHour = defaultEndHour;

  // The hour index a timestamp falls into: 00:30 → 0, 23:00 → 23. An end time
  // exactly on the hour (e.g. 02:00) ends on that gridline, so its row is the
  // previous hour (01:00) — hence the -1 guard for on-the-hour ends.
  const hourOf = (d: Date, isEnd: boolean): number => {
    let h = d.getHours();
    if (isEnd && d.getMinutes() === 0 && d.getSeconds() === 0) h -= 1;
    return h;
  };

  for (const s of sessions) {
    startHour = Math.min(startHour, hourOf(new Date(s.started_at), false));
  }
  for (const b of timeBlocks) {
    startHour = Math.min(startHour, hourOf(new Date(b.start_time), false));
    endHour = Math.max(endHour, hourOf(new Date(b.end_time), true));
  }
  for (const s of sessions) {
    // Sessions carry a duration rather than an explicit end; derive the end hour.
    const end = new Date(s.started_at);
    end.setSeconds(end.getSeconds() + s.duration_sec);
    endHour = Math.max(endHour, hourOf(end, true));
  }

  // Clamp to a valid day range.
  startHour = Math.max(0, Math.min(startHour, defaultStartHour));
  endHour = Math.max(defaultEndHour, Math.min(endHour, 23));
  if (endHour < startHour) endHour = startHour;
  return { startHour, endHour };
}

export function computeDayLayout(
  daySessions: WeekSession[],
  dayBlocks: TimeBlockWithMeta[],
  startHour: number,
  endHour: number,
): DayLayout {
  const sorted = daySessions.toSorted(
    (a, b) =>
      new Date(a.started_at).getTime() - new Date(b.started_at).getTime(),
  );

  // Every card sits on a single uniform `BASE_HOUR_HEIGHT` scale shared with
  // the time axis, gridlines, and "now" line. Cards are positioned purely from
  // their start time — never shifted to dodge overlaps and never allowed to
  // inflate their hour row — so a card's pixel position always matches the
  // time its label shows. (Previously sessions expanded their hour row and
  // overlapping cards were nudged down, which detached position from time.)
  const positioned: PositionedSession[] = sorted.map((session) => {
    const startTime = new Date(session.started_at);
    const durationMin = Math.ceil(session.duration_sec / 60);
    const startMin =
      (startTime.getHours() - startHour) * 60 + startTime.getMinutes();
    const topPx = Math.max((startMin / 60) * BASE_HOUR_HEIGHT, 0);
    const heightPx = Math.max((durationMin / 60) * BASE_HOUR_HEIGHT, 36);
    return { session, topPx, heightPx };
  });

  // Planned blocks use the same vertical scale, while overlapping blocks are
  // stacked with a small vertical offset so their cards stay independently readable.
  const blocksWithRange: BlockWithRange[] = dayBlocks.map((block, index) => ({
    block,
    index,
    startMs: new Date(block.start_time).getTime(),
    endMs: new Date(block.end_time).getTime(),
  }));
  const blockColumns = assignBlockColumns(blocksWithRange);
  const positionedBlocks: PositionedBlock[] = blocksWithRange
    .toSorted((a, b) => a.startMs - b.startMs)
    .map(({ block, index }) => {
      const startTime = new Date(block.start_time);
      const endTime = new Date(block.end_time);
      const durationMin = Math.max(
        1,
        Math.round((endTime.getTime() - startTime.getTime()) / 60000),
      );
      const startMin =
        (startTime.getHours() - startHour) * 60 + startTime.getMinutes();
      const topPx = Math.max((startMin / 60) * BASE_HOUR_HEIGHT, 0);
      const heightPx = Math.max(
        (durationMin / 60) * BASE_HOUR_HEIGHT,
        MIN_BLOCK_HEIGHT,
      );
      // Every block gets a column entry in assignBlockColumns; the fallback
      // keeps this total without a non-null assertion.
      const column = blockColumns.get(index) ?? {
        columnIndex: 0,
        columnCount: 1,
        stackIndex: 0,
      };
      const { columnIndex, columnCount, stackIndex } = column;
      return { block, topPx, heightPx, columnIndex, columnCount, stackIndex };
    });

  // Uniform hour rows: hour h starts at h * BASE_HOUR_HEIGHT, never expanded
  // by content. This is what keeps the shared time axis honest across columns.
  const hourCount = endHour - startHour + 1;
  const hourTopPx = Array.from(
    { length: hourCount + 1 },
    (_, h) => h * BASE_HOUR_HEIGHT,
  );

  const totalContentBottom = Math.max(
    0,
    ...positioned.map((p) => p.topPx + p.heightPx),
    ...positionedBlocks.map(
      (p) => p.topPx + p.stackIndex * BLOCK_STACK_OFFSET + p.heightPx,
    ),
  );

  return {
    positioned,
    positionedBlocks,
    hourTopPx,
    totalHeight: Math.max(totalContentBottom, hourTopPx[hourCount]),
  };
}

interface CalendarMobileViewProps {
  weekDays: Date[];
  allDayLayouts: DayLayout[];
  selectedMobileDay: number;
  onSelectMobileDay: (idx: number) => void;
  hours: number[];
  formatHour: (h: number) => string;
  currentTimePos: number | null;
  sessions: WeekSession[];
  onCreateBlock?: (date: Date, hour: number) => void;
  onViewBlock?: (block: TimeBlockWithMeta) => void;
  onEditBlock?: (block: TimeBlockWithMeta) => void;
  onDeleteBlock?: (block: TimeBlockWithMeta) => void;
  onStartFocusFromBlock?: (block: TimeBlockWithMeta) => void;
}

function CalendarMobileView({
  weekDays,
  allDayLayouts,
  selectedMobileDay,
  onSelectMobileDay,
  hours,
  formatHour,
  currentTimePos,
  sessions,
  onCreateBlock,
  onViewBlock,
  onEditBlock,
  onDeleteBlock,
  onStartFocusFromBlock,
}: CalendarMobileViewProps) {
  const layout = allDayLayouts[selectedMobileDay];
  const dayDate = weekDays[selectedMobileDay];
  const today = isToday(dayDate);
  const hasBlocks = layout.positionedBlocks.length > 0;

  return (
    <div className="md:hidden flex flex-col">
      <div className="sticky top-0 z-20 grid grid-cols-7 rounded-t-2xl border-b border-sahara-border/30 bg-sahara-surface">
        {weekDays.map((day, idx) => (
          <CalendarDayPill
            key={day.toDateString()}
            date={day}
            isSelected={idx === selectedMobileDay}
            isToday={isToday(day)}
            onClick={() => onSelectMobileDay(idx)}
          />
        ))}
      </div>

      <div className="relative pt-8">
        <div className="flex" style={{ minHeight: layout.totalHeight }}>
          <div className="w-12 shrink-0 border-r border-sahara-border/15 bg-sahara-bg/20 relative">
            {hours.map((hour, hIdx) => {
              const rowH = layout.hourTopPx[hIdx + 1] - layout.hourTopPx[hIdx];
              return (
                <div
                  key={hour}
                  className="pr-2 text-right border-b border-sahara-border/10"
                  style={{ height: rowH }}
                >
                  <span className="text-xs font-medium text-sahara-text-muted tabular-nums leading-none inline-block mt-2">
                    {formatHour(hour)}
                  </span>
                </div>
              );
            })}
          </div>

          <div
            className={cn(
              "flex-1 relative",
              today && "bg-sahara-primary-light/10",
            )}
            style={{ minHeight: layout.totalHeight }}
          >
            {/* Empty-slot click target. It stays a real button (rather than a
                click handler on the column) so the slot is keyboard reachable
                and sits beneath the cards, which handle their own clicks. */}
            <button
              type="button"
              aria-label="Create time block"
              className="absolute inset-0 z-0"
              onClick={(e) => {
                if (!onCreateBlock) return;
                const target = e.currentTarget.getBoundingClientRect();
                const y = e.clientY - target.top;
                const hour = resolveHourFromY(y, layout, hours);
                onCreateBlock(dayDate, hour);
              }}
            />
            {hours.map((hour, hIdx) => (
              <div
                key={hour}
                className="border-b border-sahara-border/8"
                style={{
                  height: layout.hourTopPx[hIdx + 1] - layout.hourTopPx[hIdx],
                }}
              />
            ))}

            {layout.positioned.map(({ session, topPx, heightPx }) => (
              <CalendarSessionBlock
                key={session.id}
                session={session}
                topPx={topPx}
                heightPx={heightPx}
              />
            ))}

            {layout.positionedBlocks.map(
              ({
                block,
                topPx,
                heightPx,
                columnIndex,
                columnCount,
                stackIndex,
              }) => (
                <CalendarTimeBlock
                  key={`b-${block.id}`}
                  block={block}
                  topPx={topPx}
                  heightPx={heightPx}
                  columnIndex={columnIndex}
                  columnCount={columnCount}
                  stackIndex={stackIndex}
                  onView={onViewBlock}
                  onEdit={onEditBlock}
                  onDelete={onDeleteBlock}
                  onStartFocus={onStartFocusFromBlock}
                />
              ),
            )}

            {currentTimePos !== null && today && (
              <div
                className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                style={{ top: currentTimePos }}
              >
                <div className="size-2 rounded-full bg-sahara-primary -ml-1 shadow-sm" />
                <div className="flex-1 border-t border-sahara-primary/50" />
              </div>
            )}
          </div>
        </div>

        {sessions.length === 0 && !hasBlocks && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center opacity-30">
              <p className="text-xs font-semibold text-sahara-text-muted uppercase tracking-wider">
                No sessions this day
              </p>
              <p className="text-sm text-sahara-text-muted mt-1">
                Completed sessions will appear here
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface CalendarDesktopViewProps {
  weekDays: Date[];
  allDayLayouts: DayLayout[];
  hours: number[];
  formatHour: (h: number) => string;
  currentTimePos: number | null;
  todayIdx: number;
  desktopGridTotalHeight: number;
  sessions: WeekSession[];
  onCreateBlock?: (date: Date, hour: number) => void;
  onViewBlock?: (block: TimeBlockWithMeta) => void;
  onEditBlock?: (block: TimeBlockWithMeta) => void;
  onDeleteBlock?: (block: TimeBlockWithMeta) => void;
  onStartFocusFromBlock?: (block: TimeBlockWithMeta) => void;
}

function CalendarDesktopView({
  weekDays,
  allDayLayouts,
  hours,
  formatHour,
  currentTimePos,
  todayIdx,
  desktopGridTotalHeight,
  sessions,
  onCreateBlock,
  onViewBlock,
  onEditBlock,
  onDeleteBlock,
  onStartFocusFromBlock,
}: CalendarDesktopViewProps) {
  // Week has planned blocks if any day's layout positioned any. Kept in sync
  // with the `positionedBlocks` rendering below so the empty-state only shows
  // when both sessions and blocks are absent.
  const hasBlocks = allDayLayouts.some((l) => l.positionedBlocks.length > 0);

  return (
    <div className="hidden md:flex flex-col flex-1 min-h-0">
      <div
        className="grid border-b border-sahara-border/30"
        style={{ gridTemplateColumns: `64px repeat(${weekDays.length}, 1fr)` }}
      >
        <div className="p-4 border-r border-sahara-border/20" />
        {weekDays.map((day) => {
          const dayIdx = day.getDay() === 0 ? 6 : day.getDay() - 1;
          const today = isToday(day);
          return (
            <div
              key={day.toDateString()}
              className={cn(
                "px-2 pt-3 pb-2 text-center border-r last:border-r-0 border-sahara-border/20 relative",
                today && "bg-sahara-primary-light/20",
              )}
            >
              <span
                className={cn(
                  "text-xs font-medium tracking-wider block mb-1",
                  today ? "text-sahara-primary" : "text-sahara-text-muted",
                )}
              >
                {DAY_LABELS_FULL[dayIdx]}
              </span>
              <p
                className={cn(
                  "font-serif text-2xl leading-none",
                  today ? "text-sahara-primary font-bold" : "text-sahara-text",
                )}
              >
                {day.getDate()}
              </p>
              {today && (
                <div className="absolute bottom-0 left-4 right-4 h-1 bg-sahara-primary rounded-full" />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto relative">
        <div
          className="grid"
          style={{
            gridTemplateColumns: `64px repeat(${weekDays.length}, 1fr)`,
            minHeight: desktopGridTotalHeight,
          }}
        >
          <div className="border-r border-sahara-border/20 bg-sahara-bg/30 relative shrink-0 w-16">
            {hours.map((hour, hIdx) => {
              // Rows are uniform across all columns (see computeDayLayout), so
              // the shared axis reads one column's height — no per-column max.
              const rowH =
                allDayLayouts[0].hourTopPx[hIdx + 1] -
                allDayLayouts[0].hourTopPx[hIdx];
              return (
                <div
                  key={hour}
                  className="pr-3 text-right border-b border-sahara-border/15"
                  style={{ height: rowH }}
                >
                  <span className="text-xs font-medium text-sahara-text-muted tabular-nums leading-none inline-block mt-2">
                    {formatHour(hour)}
                  </span>
                </div>
              );
            })}
          </div>

          {weekDays.map((day, idx) => {
            const layout = allDayLayouts[idx];
            const today = isToday(day);
            return (
              <div
                key={day.toDateString()}
                className={cn(
                  "relative border-r last:border-r-0 border-sahara-border/15",
                  today && "bg-sahara-primary-light/30",
                )}
                style={{ minHeight: layout.totalHeight }}
              >
                {/* Empty-slot click target, same pattern as the mobile view. */}
                <button
                  type="button"
                  aria-label="Create time block"
                  className="absolute inset-0 z-0 cursor-pointer"
                  onClick={(e) => {
                    if (!onCreateBlock) return;
                    const target = e.currentTarget.getBoundingClientRect();
                    const y = e.clientY - target.top;
                    const hour = resolveHourFromY(y, layout, hours);
                    onCreateBlock(day, hour);
                  }}
                />
                {hours.map((hour, hIdx) => (
                  <div
                    key={hour}
                    className="border-b border-sahara-border/10"
                    style={{
                      height:
                        layout.hourTopPx[hIdx + 1] - layout.hourTopPx[hIdx],
                    }}
                  />
                ))}
                {layout.positioned.map(({ session, topPx, heightPx }) => (
                  <CalendarSessionBlock
                    key={session.id}
                    session={session}
                    topPx={topPx}
                    heightPx={heightPx}
                  />
                ))}
                {layout.positionedBlocks.map(
                  ({
                    block,
                    topPx,
                    heightPx,
                    columnIndex,
                    columnCount,
                    stackIndex,
                  }) => (
                    <CalendarTimeBlock
                      key={`b-${block.id}`}
                      block={block}
                      topPx={topPx}
                      heightPx={heightPx}
                      columnIndex={columnIndex}
                      columnCount={columnCount}
                      stackIndex={stackIndex}
                      onView={onViewBlock}
                      onEdit={onEditBlock}
                      onDelete={onDeleteBlock}
                      onStartFocus={onStartFocusFromBlock}
                    />
                  ),
                )}
                {currentTimePos !== null && idx === todayIdx && (
                  <div
                    className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                    style={{ top: currentTimePos }}
                  >
                    <div className="size-2 rounded-full bg-sahara-primary -ml-1 shadow-sm" />
                    <div className="flex-1 border-t border-sahara-primary/40" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {sessions.length === 0 && !hasBlocks && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center opacity-30">
              <p className="text-xs font-semibold text-sahara-text-muted uppercase tracking-wider">
                No sessions this week
              </p>
              <p className="text-sm text-sahara-text-muted mt-1">
                Completed sessions will appear here
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function CalendarGrid({
  sessions,
  timeBlocks,
  weekDays,
  startHour,
  endHour,
  onCreateBlock,
  onViewBlock,
  onEditBlock,
  onDeleteBlock,
  onStartFocusFromBlock,
}: CalendarGridProps) {
  // The time axis expands beyond the default 6–22 window when any session or
  // block falls outside it, so early/late cards get a real row instead of
  // clamping to the top/bottom of the grid.
  const { startHour: visibleStartHour, endHour: visibleEndHour } = useMemo(
    () => computeVisibleHourRange(sessions, timeBlocks, startHour, endHour),
    [sessions, timeBlocks, startHour, endHour],
  );

  const hours = Array.from(
    { length: visibleEndHour - visibleStartHour + 1 },
    (_, i) => visibleStartHour + i,
  );

  function formatHour(h: number): string {
    return `${String(h).padStart(2, "0")}:00`;
  }

  const nowRef = useRef(new Date());
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      nowRef.current = new Date();
      setTick((t) => t + 1);
    }, 60000);
    return () => clearInterval(id);
  }, []);

  // Session ids logged from a time block — those rows are rendered (and
  // counted in stats) via the time block card, so skip them as plain sessions.
  const loggedSessionIds = useMemo(
    () =>
      new Set(
        timeBlocks
          .map((b) => b.session_id)
          .filter((id): id is number => id != null),
      ),
    [timeBlocks],
  );

  const sessionsByDay = useMemo(
    () => buildSessionsByDay(sessions, loggedSessionIds),
    [sessions, loggedSessionIds],
  );
  const blocksByDay = useMemo(() => buildBlocksByDay(timeBlocks), [timeBlocks]);

  const todayIdx = weekDays.findIndex(isToday);

  const [selectedMobileDay, setSelectedMobileDay] = useState(
    Math.max(todayIdx, 0),
  );

  useEffect(() => {
    if (todayIdx >= 0) setSelectedMobileDay(todayIdx);
  }, [todayIdx]);

  const allDayLayouts = useMemo(
    () =>
      weekDays.map((day) =>
        computeDayLayout(
          sessionsByDay.get(toDateString(day)) ?? [],
          blocksByDay.get(toDateString(day)) ?? [],
          visibleStartHour,
          visibleEndHour,
        ),
      ),
    [sessionsByDay, blocksByDay, weekDays, visibleStartHour, visibleEndHour],
  );

  function getCurrentTimePosition(): number | null {
    const currentMinutes =
      nowRef.current.getHours() * 60 + nowRef.current.getMinutes();
    const startMinutes = visibleStartHour * 60;
    if (
      currentMinutes < startMinutes ||
      currentMinutes > (visibleEndHour + 1) * 60
    )
      return null;

    const offsetMin = currentMinutes - startMinutes;
    return (offsetMin / 60) * BASE_HOUR_HEIGHT;
  }

  const currentTimePos = getCurrentTimePosition();

  const desktopGridTotalHeight = Math.max(
    ...allDayLayouts.map((l) => l.totalHeight),
  );

  return (
    <div className="bg-sahara-surface rounded-2xl overflow-hidden shadow-sm border border-sahara-border/40 flex flex-col max-md:overflow-visible">
      <CalendarMobileView
        weekDays={weekDays}
        allDayLayouts={allDayLayouts}
        selectedMobileDay={selectedMobileDay}
        onSelectMobileDay={setSelectedMobileDay}
        hours={hours}
        formatHour={formatHour}
        currentTimePos={currentTimePos}
        sessions={sessions}
        onCreateBlock={onCreateBlock}
        onViewBlock={onViewBlock}
        onEditBlock={onEditBlock}
        onDeleteBlock={onDeleteBlock}
        onStartFocusFromBlock={onStartFocusFromBlock}
      />
      <CalendarDesktopView
        weekDays={weekDays}
        allDayLayouts={allDayLayouts}
        hours={hours}
        formatHour={formatHour}
        currentTimePos={currentTimePos}
        todayIdx={todayIdx}
        desktopGridTotalHeight={desktopGridTotalHeight}
        sessions={sessions}
        onCreateBlock={onCreateBlock}
        onViewBlock={onViewBlock}
        onEditBlock={onEditBlock}
        onDeleteBlock={onDeleteBlock}
        onStartFocusFromBlock={onStartFocusFromBlock}
      />
    </div>
  );
}
