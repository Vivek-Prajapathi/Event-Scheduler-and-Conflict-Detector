# scheduler.py
from dataclasses import dataclass
from datetime import datetime, timedelta, time
from typing import List, Tuple, Optional

TIME_FMT = "%H:%M"

def parse_time(s: str) -> time:
    return datetime.strptime(s, TIME_FMT).time()

def time_to_minutes(t: time) -> int:
    return t.hour * 60 + t.minute

def minutes_to_time(m: int) -> time:
    h, mm = divmod(m, 60)
    h = h % 24
    return time(hour=h, minute=mm)

@dataclass
class Event:
    title: str
    start: time
    end: time

    @property
    def duration_minutes(self) -> int:
        return time_to_minutes(self.end) - time_to_minutes(self.start)

    def overlaps(self, other: 'Event') -> bool:
        # end == start -> NOT overlap (touching is ok)
        return not (time_to_minutes(self.end) <= time_to_minutes(other.start) or
                    time_to_minutes(other.end) <= time_to_minutes(self.start))

    def __str__(self):
        return f'"{self.title}", Start: "{self.start.strftime(TIME_FMT)}", End: "{self.end.strftime(TIME_FMT)}"'

def sort_events(events: List[Event]) -> List[Event]:
    return sorted(events, key=lambda e: (time_to_minutes(e.start), time_to_minutes(e.end)))

def detect_conflicts(events: List[Event]) -> List[Tuple[Event, Event]]:
    conflicts = []
    s = sort_events(events)
    for i in range(len(s)):
        for j in range(i+1, len(s)):
            if s[i].overlaps(s[j]):
                conflicts.append((s[i], s[j]))
            else:
                # because sorted by start, if s[i] does not overlap s[j], it won't overlap any later that start later
                if time_to_minutes(s[j].start) >= time_to_minutes(s[i].end):
                    break
    return conflicts

def find_free_slots(events: List[Event], work_start: time, work_end: time) -> List[Tuple[int,int]]:
    # returns list of free slots as (start_min, end_min), within [work_start, work_end)
    ws = time_to_minutes(work_start)
    we = time_to_minutes(work_end)
    busy = []
    for e in sort_events(events):
        # clip busy to working hours
        s = max(time_to_minutes(e.start), ws)
        en = min(time_to_minutes(e.end), we)
        if s < en:
            busy.append((s, en))
    merged = []
    for s,en in sorted(busy):
        if not merged or s > merged[-1][1]:
            merged.append([s,en])
        else:
            merged[-1][1] = max(merged[-1][1], en)
    free = []
    cur = ws
    for s,en in merged:
        if cur < s:
            free.append((cur, s))
        cur = max(cur, en)
    if cur < we:
        free.append((cur, we))
    return free

def suggest_alternative(conflicting_event: Event, events: List[Event],
                        work_start: time, work_end: time) -> Optional[Tuple[time,time]]:
    duration = conflicting_event.duration_minutes
    others = [e for e in events if e is not conflicting_event]
    free_slots = find_free_slots(others, work_start, work_end)
    # prefer earliest slot after end of day events; pick earliest slot with enough duration
    for s,en in free_slots:
        if en - s >= duration:
            # schedule at earliest start within that free slot
            return (minutes_to_time(s), minutes_to_time(s + duration))
    return None

def print_schedule(events: List[Event]):
    s = sort_events(events)
    print("Sorted Schedule:")
    for i,e in enumerate(s, start=1):
        print(f"{i}. {e}")
    conflicts = detect_conflicts(events)
    if conflicts:
        print("\nConflicting Events:")
        for i,(a,b) in enumerate(conflicts, start=1):
            print(f"{i}. {a.title} and {b.title}")
    else:
        print("\nNo conflicts detected.")

    # As demonstration, suggest resolution for the first conflicted event pair (move the second)
    if conflicts:
        a,b = conflicts[0]
        # try to reschedule the second event (b)
        ws = parse_time("08:00")
        we = parse_time("18:00")
        suggestion = suggest_alternative(b, events, ws, we)
        if suggestion:
            s,t = suggestion
            print("\nSuggested Resolutions:")
            print(f'Reschedule "{b.title}" to Start: "{s.strftime(TIME_FMT)}", End: "{t.strftime(TIME_FMT)}"')
        else:
            print("\nNo available alternative slot within working hours.")

# Example usage reproducing your sample:
if __name__ == "__main__":
    input_events = [
        Event("Meeting A", parse_time("09:00"), parse_time("10:30")),
        Event("Workshop B", parse_time("10:00"), parse_time("11:30")),
        Event("Lunch Break", parse_time("12:00"), parse_time("13:00")),
        Event("Presentation C", parse_time("10:30"), parse_time("12:00")),
    ]
    print_schedule(input_events)
