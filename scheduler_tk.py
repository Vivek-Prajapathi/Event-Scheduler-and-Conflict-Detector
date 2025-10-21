# scheduler_tk.py
import tkinter as tk
from tkinter import simpledialog, messagebox
from datetime import datetime, time
from scheduler import Event, parse_time, time_to_minutes, minutes_to_time, detect_conflicts, sort_events

WORK_START = parse_time("08:00")
WORK_END = parse_time("18:00")

class TimelineApp:
    def __init__(self, master, events):
        self.master = master
        self.events = events
        self.canvas = tk.Canvas(master, width=900, height=300, bg="white")
        self.canvas.pack(fill=tk.BOTH, expand=True)
        self.left_margin = 50
        self.right_margin = 50
        self.top = 50
        self.bottom = 250
        self.canvas.bind("<Configure>", self.redraw)
        self.drag_data = {"id": None, "x":0, "orig_start_min":0}
        self.drawn = {}
        self.redraw()

    def minutes_to_x(self, m):
        ws = time_to_minutes(WORK_START)
        we = time_to_minutes(WORK_END)
        span = we - ws
        w = max(self.canvas.winfo_width() - self.left_margin - self.right_margin, 100)
        return self.left_margin + (m - ws) / span * w

    def x_to_minutes(self, x):
        ws = time_to_minutes(WORK_START)
        we = time_to_minutes(WORK_END)
        w = max(self.canvas.winfo_width() - self.left_margin - self.right_margin, 100)
        frac = (x - self.left_margin) / w
        frac = max(0.0, min(1.0, frac))
        return int(ws + frac * (we - ws))

    def redraw(self, event=None):
        self.canvas.delete("all")
        # draw timeline ticks
        ws = time_to_minutes(WORK_START)
        we = time_to_minutes(WORK_END)
        for h in range(time_to_minutes(WORK_START)//60, time_to_minutes(WORK_END)//60 + 1):
            m = h*60
            x = self.minutes_to_x(m)
            self.canvas.create_line(x, self.top-10, x, self.bottom+10, fill="#eee")
            self.canvas.create_text(x, self.top-20, text=f"{h:02d}:00")
        # draw events
        self.drawn.clear()
        for e in sort_events(self.events):
            s = time_to_minutes(e.start)
            en = time_to_minutes(e.end)
            x1 = self.minutes_to_x(s)
            x2 = self.minutes_to_x(en)
            rect = self.canvas.create_rectangle(x1, self.top, x2, self.bottom/2, fill="#aaddff", outline="black")
            text = self.canvas.create_text((x1+x2)/2, (self.top + self.bottom/2)/2, text=e.title, width=(x2-x1)-10)
            self.drawn[rect] = e
            self.drawn[text] = e
            # bind events
            self.canvas.tag_bind(rect, "<ButtonPress-1>", self.on_press)
            self.canvas.tag_bind(text, "<ButtonPress-1>", self.on_press)
            self.canvas.tag_bind(rect, "<B1-Motion>", self.on_motion)
            self.canvas.tag_bind(text, "<B1-Motion>", self.on_motion)
            self.canvas.tag_bind(rect, "<ButtonRelease-1>", self.on_release)
            self.canvas.tag_bind(text, "<ButtonRelease-1>", self.on_release)
            self.canvas.tag_bind(rect, "<Double-Button-1>", self.on_double)
            self.canvas.tag_bind(text, "<Double-Button-1>", self.on_double)
        # highlight conflicts
        conflicts = detect_conflicts(self.events)
        for a,b in conflicts:
            # find rectangles that correspond to these events and color them red
            for id_, ev in list(self.drawn.items()):
                if ev is a or ev is b:
                    try:
                        self.canvas.itemconfig(id_, fill="#ffaaaa")
                    except:
                        pass

    def on_press(self, ev):
        item = self.canvas.find_withtag("current")[0]
        if item in self.drawn:
            event_obj = self.drawn[item]
            self.drag_data["id"] = item
            self.drag_data["x"] = ev.x
            self.drag_data["event"] = event_obj
            self.drag_data["orig_start_min"] = time_to_minutes(event_obj.start)

    def on_motion(self, ev):
        if self.drag_data["id"] is None:
            return
        dx = ev.x - self.drag_data["x"]
        # convert dx to minutes
        orig = self.drag_data["orig_start_min"]
        new_start_min = self.x_to_minutes(self.minutes_to_x(orig) + dx)
        # snap to 5-minute increments
        new_start_min = (new_start_min // 5) * 5
        duration = self.drag_data["event"].duration_minutes
        new_end_min = new_start_min + duration
        # clamp to working hours
        ws = time_to_minutes(WORK_START)
        we = time_to_minutes(WORK_END)
        if new_start_min < ws:
            new_start_min = ws
            new_end_min = new_start_min + duration
        if new_end_min > we:
            new_end_min = we
            new_start_min = new_end_min - duration
        # update event times temporarily
        self.drag_data["event"].start = minutes_to_time(new_start_min)
        self.drag_data["event"].end = minutes_to_time(new_end_min)
        self.redraw()

    def on_release(self, ev):
        self.drag_data = {"id": None, "x":0, "orig_start_min":0}
        self.redraw()

    def on_double(self, ev):
        item = self.canvas.find_withtag("current")[0]
        if item in self.drawn:
            e = self.drawn[item]
            new_title = simpledialog.askstring("Edit title", "Title:", initialvalue=e.title)
            if new_title is None:
                return
            start = simpledialog.askstring("Edit start", "Start (HH:MM):", initialvalue=e.start.strftime("%H:%M"))
            end = simpledialog.askstring("Edit end", "End (HH:MM):", initialvalue=e.end.strftime("%H:%M"))
            try:
                s = parse_time(start); en = parse_time(end)
                if (time_to_minutes(en) <= time_to_minutes(s)):
                    messagebox.showerror("Error", "End must be after start.")
                    return
                e.title = new_title
                e.start = s
                e.end = en
                self.redraw()
            except Exception as ex:
                messagebox.showerror("Error", f"Invalid time format: {ex}")

if __name__ == "__main__":
    root = tk.Tk()
    root.title("Day Scheduler - Drag to move events")
    events = [
        Event("Meeting A", parse_time("09:00"), parse_time("10:30")),
        Event("Workshop B", parse_time("10:00"), parse_time("11:30")),
        Event("Lunch Break", parse_time("12:00"), parse_time("13:00")),
        Event("Presentation C", parse_time("10:30"), parse_time("12:00")),
    ]
    app = TimelineApp(root, events)
    root.mainloop()
