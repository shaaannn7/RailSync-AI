# -*- coding: utf-8 -*-
"""
Railway Automatic Block Planning System
=========================================
Weekly Maintenance Block Scheduler
-----------------------------------
Inputs:
    mock_data/master_backlog.csv   (prioritized maintenance tasks)
    mock_data/COA.csv              (train timetable / track occupancy)

Outputs:
    mock_data/weekly_block_schedule.csv
    mock_data/weekly_block_schedule.json
    mock_data/schedule_report.txt

Algorithm: Priority-First Greedy Scheduler with location grouping
  1. Parse COA timetable into per-track occupied intervals
  2. Detect free gaps (>= minimum block duration) per track per day
  3. Extract the "section" (location prefix) for each task and group
     tasks from TMS/SMMS/TDMS that share the same section
  4. Iterate through tasks in Criticality_Score order (highest first)
  5. For each unscheduled task, find a compatible gap on any track
     in the same section; pack co-located tasks into the same gap
  6. Respect constraints: gap must be >= estimated repair time,
     and the gap must not already be fully allocated.

Dependencies: pandas
"""

import re
import json
from datetime import datetime, timedelta
from pathlib import Path
from collections import defaultdict

import pandas as pd

# ─── Configuration ────────────────────────────────────────────────────────────
DATA_DIR   = Path("mock_data")
OUTPUT_DIR = Path("mock_data")

MIN_BLOCK_HOURS   = 2.0    # minimum usable gap length (hours)
MAX_BLOCK_HOURS   = 6.0    # maximum block window to allocate at once
MAX_TASKS_PER_BLOCK = 8    # max tasks packed into a single block
PLANNING_DAYS      = 7     # generate schedule for N days

# We generate a planning window starting from a base date.
# Since the COA data spans Jan-Mar 2025, we plan around that period.
PLANNING_BASE_DATE = None  # auto-detected from COA data


# ─── Helpers ──────────────────────────────────────────────────────────────────

def parse_repair_hours(text: str) -> float:
    """Extract numeric hours from '4.8 hrs'."""
    try:
        return float(re.findall(r"[\d.]+", str(text))[0])
    except (IndexError, ValueError):
        return 4.0


def extract_section_key(location: str) -> str:
    """
    Extract a normalised section key from the Location field.
    Location format: 'UP Line | CSTM-BSL | KM 368.3'
    Returns: 'CSTM-BSL' (station pair, sorted alphabetically for matching)
    """
    try:
        parts = str(location).split("|")
        if len(parts) >= 2:
            section = parts[1].strip()
            # Sort the station pair so 'CSTM-BSL' == 'BSL-CSTM'
            stations = sorted([s.strip() for s in section.split("-")])
            return "-".join(stations)
    except Exception:
        pass
    return str(location)[:30]


def time_overlap(a_start, a_end, b_start, b_end):
    """Check if two time intervals overlap."""
    return a_start < b_end and b_start < a_end


# ─── STEP 1 : Load Data ──────────────────────────────────────────────────────

def load_data():
    """Load master backlog and COA timetable."""
    backlog = pd.read_csv(DATA_DIR / "master_backlog.csv")
    coa     = pd.read_csv(DATA_DIR / "COA.csv")

    # Parse datetimes
    coa["Start_DT"] = pd.to_datetime(coa["Start_Time"])
    coa["End_DT"]   = pd.to_datetime(coa["End_Time"])

    # Only keep non-cancelled trains for occupancy analysis
    coa_active = coa[coa["Status"] != "Cancelled"].copy()

    print(f"  Backlog : {len(backlog)} tasks loaded")
    print(f"  COA     : {len(coa)} schedules ({len(coa_active)} active)")

    return backlog, coa_active


# ─── STEP 2 : Build per-track occupancy and find gaps ────────────────────────

def build_occupancy_map(coa: pd.DataFrame):
    """
    Build a dict: Track_ID -> list of (start, end) occupied intervals.
    Intervals are sorted by start time.
    """
    occ = defaultdict(list)
    for _, row in coa.iterrows():
        # Add delay to the end time for realism
        delay = timedelta(minutes=int(row.get("Delay_Min", 0)))
        start = row["Start_DT"]
        end   = row["End_DT"] + delay
        occ[row["Track_ID"]].append((start, end))

    # Sort each track's intervals
    for track_id in occ:
        occ[track_id].sort(key=lambda x: x[0])

    return dict(occ)


def find_gaps_for_date(track_id: str, occupancy: list, target_date, min_hours, max_hours):
    """
    Given a sorted list of (start, end) intervals for a track, find free
    gaps on target_date that are >= min_hours.

    We scan the window [00:00, 23:59] on the target_date.
    """
    day_start = datetime.combine(target_date, datetime.min.time())
    day_end   = day_start + timedelta(hours=23, minutes=59)

    # Filter occupancy to intervals that overlap with this day
    day_intervals = []
    for s, e in occupancy:
        if time_overlap(s, e, day_start, day_end):
            # Clamp to the day boundaries
            clamped_s = max(s, day_start)
            clamped_e = min(e, day_end)
            day_intervals.append((clamped_s, clamped_e))

    day_intervals.sort(key=lambda x: x[0])

    # Find gaps
    gaps = []
    cursor = day_start

    for interval_start, interval_end in day_intervals:
        if interval_start > cursor:
            gap_duration = (interval_start - cursor).total_seconds() / 3600
            if gap_duration >= min_hours:
                # Cap gap at max_hours for scheduling
                effective_end = min(interval_start, cursor + timedelta(hours=max_hours))
                gaps.append({
                    "Track_ID":    track_id,
                    "Date":        target_date,
                    "Gap_Start":   cursor,
                    "Gap_End":     effective_end,
                    "Gap_Hours":   round((effective_end - cursor).total_seconds() / 3600, 2),
                })
        cursor = max(cursor, interval_end)

    # Gap after last train of the day
    if cursor < day_end:
        gap_duration = (day_end - cursor).total_seconds() / 3600
        if gap_duration >= min_hours:
            effective_end = min(day_end, cursor + timedelta(hours=max_hours))
            gaps.append({
                "Track_ID":    track_id,
                "Date":        target_date,
                "Gap_Start":   cursor,
                "Gap_End":     effective_end,
                "Gap_Hours":   round((effective_end - cursor).total_seconds() / 3600, 2),
            })

    return gaps


def find_all_gaps(occupancy_map: dict, planning_dates: list):
    """Find all available gaps across all tracks and planning dates."""
    all_gaps = []
    tracks_with_no_traffic = set()

    # Get ALL unique track IDs from the COA Track_ID pool + backlog references
    all_track_ids = set(occupancy_map.keys())

    for track_id in all_track_ids:
        occ = occupancy_map.get(track_id, [])
        for d in planning_dates:
            gaps = find_gaps_for_date(track_id, occ, d, MIN_BLOCK_HOURS, MAX_BLOCK_HOURS)
            if gaps:
                all_gaps.extend(gaps)
            if not occ:
                tracks_with_no_traffic.add(track_id)

    print(f"  Found {len(all_gaps)} usable gaps across {len(all_track_ids)} tracks")
    print(f"  Tracks with no traffic data (fully free): {len(tracks_with_no_traffic)}")

    return all_gaps


# ─── STEP 3 : Location-based task grouping ───────────────────────────────────

def group_tasks_by_section(backlog: pd.DataFrame) -> dict:
    """
    Group maintenance tasks by their section key.
    This enables multi-department tasks in the same location to be
    scheduled into the same maintenance block.
    """
    backlog = backlog.copy()
    backlog["Section_Key"] = backlog["Location"].apply(extract_section_key)

    groups = defaultdict(list)
    for idx, row in backlog.iterrows():
        groups[row["Section_Key"]].append(row.to_dict())

    # Sort tasks within each group by Criticality_Score descending
    for key in groups:
        groups[key].sort(key=lambda x: -x.get("Criticality_Score", 0))

    multi_dept_sections = sum(
        1 for tasks in groups.values()
        if len(set(t["Source_System"] for t in tasks)) > 1
    )
    print(f"  {len(groups)} unique sections identified")
    print(f"  {multi_dept_sections} sections have multi-department tasks (grouping opportunity)")

    return dict(groups)


# ─── STEP 4 : Greedy Scheduler ───────────────────────────────────────────────

def greedy_schedule(backlog: pd.DataFrame, gaps: list):
    """
    Greedy priority-first scheduler.

    Algorithm:
      1. Sort all tasks by Criticality_Score DESC (already done in backlog)
      2. For each unscheduled task:
         a. Compute the task's section key
         b. Find gaps that can accommodate the task's repair time
         c. Prefer gaps that already have co-located tasks (location grouping)
         d. If a compatible gap is found, assign the task to it
         e. Reduce the remaining capacity of that gap
      3. Output the final schedule.
    """

    # Prepare task list (only non-Closed tasks)
    tasks = backlog[backlog["Repair_Status"] != "Closed"].copy()
    tasks["Section_Key"]    = tasks["Location"].apply(extract_section_key)
    tasks["Repair_Hours"]   = tasks["Estimated_Repair_Time"].apply(parse_repair_hours)
    tasks = tasks.sort_values("Criticality_Score", ascending=False).reset_index(drop=True)

    print(f"\n  Schedulable tasks (non-Closed): {len(tasks)}")

    # Gap state tracking
    # Each gap: dict with Track_ID, Date, Gap_Start, Gap_End, Gap_Hours
    # We add: Remaining_Hours, Assigned_Tasks
    gap_slots = []
    for g in gaps:
        slot = g.copy()
        slot["Remaining_Hours"] = slot["Gap_Hours"]
        slot["Assigned_Tasks"]  = []
        slot["Assigned_Section"] = None   # first task's section locks it in
        gap_slots.append(slot)

    # Sort gaps: prefer earlier dates, then larger gaps
    gap_slots.sort(key=lambda g: (g["Date"], -g["Gap_Hours"]))

    scheduled = []
    unscheduled = []
    task_scheduled_set = set()
    block_counter = 0

    for _, task in tasks.iterrows():
        if task["Rank"] in task_scheduled_set:
            continue

        task_section = task["Section_Key"]
        task_hours   = max(task["Repair_Hours"], 1.0)  # at least 1 hour block
        task_priority = task.get("Priority_Band", "P4 - LOW")

        best_gap_idx = None
        best_gap_score = -1

        for i, gap in enumerate(gap_slots):
            if gap["Remaining_Hours"] < 1.0:
                continue
            if len(gap["Assigned_Tasks"]) >= MAX_TASKS_PER_BLOCK:
                continue

            # Score this gap:
            #   +10 if same section as already-assigned tasks (co-location bonus)
            #   +5  if gap section is unassigned (fresh gap)
            #   + gap remaining hours (prefer bigger gaps for big tasks)
            score = 0

            if gap["Assigned_Section"] is None:
                score += 5   # fresh gap
            elif gap["Assigned_Section"] == task_section:
                score += 10  # co-location!
            else:
                continue     # skip: gap is locked to a different section

            # Prefer gaps that can fully accommodate
            if gap["Remaining_Hours"] >= task_hours:
                score += 3

            score += gap["Remaining_Hours"]

            if score > best_gap_score:
                best_gap_score = score
                best_gap_idx = i

        if best_gap_idx is not None:
            gap = gap_slots[best_gap_idx]
            if "Block_ID" not in gap:
                block_counter += 1
                gap["Block_ID"] = f"BLK-{block_counter:04d}"

            # Calculate the time window for this specific task within the gap
            already_used = gap["Gap_Hours"] - gap["Remaining_Hours"]
            task_start = gap["Gap_Start"] + timedelta(hours=already_used)
            actual_hours = min(task_hours, gap["Remaining_Hours"])
            task_end = task_start + timedelta(hours=actual_hours)

            # Assign
            gap["Remaining_Hours"] -= actual_hours
            gap["Assigned_Section"] = task_section
            gap["Assigned_Tasks"].append({
                "Rank":              int(task["Rank"]),
                "Asset_ID":          task["Asset_ID"],
                "Source_System":     task["Source_System"],
                "Defect_Type":       task["Defect_Type"],
                "Severity":          int(task["Severity"]),
                "Criticality_Score": float(task["Criticality_Score"]),
                "Priority_Band":     task_priority,
                "Repair_Hours":      actual_hours,
                "Task_Start":        task_start.strftime("%H:%M"),
                "Task_End":          task_end.strftime("%H:%M"),
            })

            task_scheduled_set.add(task["Rank"])

            scheduled.append({
                "Block_ID":          gap["Block_ID"],
                "Date":              gap["Date"].strftime("%Y-%m-%d"),
                "Day_of_Week":       gap["Date"].strftime("%A"),
                "Block_Start":       gap["Gap_Start"].strftime("%H:%M"),
                "Block_End":         gap["Gap_End"].strftime("%H:%M"),
                "Block_Duration_Hrs": gap["Gap_Hours"],
                "Track_ID":          gap["Track_ID"],
                "Section_Key":       task_section,
                "Location":          task["Location"],
                "Task_Rank":         int(task["Rank"]),
                "Asset_ID":          task["Asset_ID"],
                "Source_System":     task["Source_System"],
                "Asset_Type":        task["Asset_Type"],
                "Defect_Type":       task["Defect_Type"],
                "Severity":          int(task["Severity"]),
                "Severity_Label":    task["Severity_Label"],
                "Criticality_Score": float(task["Criticality_Score"]),
                "Priority_Band":     task_priority,
                "Est_Repair_Hours":  task_hours,
                "Allocated_Hours":   actual_hours,
                "Task_Start":        task_start.strftime("%H:%M"),
                "Task_End":          task_end.strftime("%H:%M"),
                "Co_Located_Tasks":  len(gap["Assigned_Tasks"]),
            })
        else:
            unscheduled.append({
                "Rank":              int(task["Rank"]),
                "Asset_ID":          task["Asset_ID"],
                "Source_System":     task["Source_System"],
                "Defect_Type":       task["Defect_Type"],
                "Severity":          int(task["Severity"]),
                "Criticality_Score": float(task["Criticality_Score"]),
                "Priority_Band":     task_priority,
                "Reason":            "No compatible gap found in planning window",
            })

    print(f"  Scheduled  : {len(scheduled)} task assignments")
    print(f"  Unscheduled: {len(unscheduled)} tasks (no compatible gap)")

    return pd.DataFrame(scheduled), pd.DataFrame(unscheduled) if unscheduled else pd.DataFrame(), gap_slots


# ─── STEP 5 : Build grouped Weekly_Block_Schedule ────────────────────────────

def build_weekly_schedule(schedule_df: pd.DataFrame) -> pd.DataFrame:
    """
    Produce the final Weekly_Block_Schedule view:
    One row per block window, with grouped task lists.
    """
    if schedule_df.empty:
        return pd.DataFrame()

    # Group by (Date, Block_Start, Block_End, Track_ID)
    group_cols = ["Date", "Day_of_Week", "Block_Start", "Block_End",
                  "Block_Duration_Hrs", "Track_ID", "Section_Key", "Location"]

    grouped_records = []
    for keys, grp in schedule_df.groupby(
        ["Date", "Block_Start", "Block_End", "Track_ID"],
        sort=True
    ):
        date, blk_start, blk_end, track_id = keys
        first = grp.iloc[0]

        task_list = []
        systems_involved = set()
        total_severity = 0
        max_priority = "P4 - LOW"

        for _, row in grp.iterrows():
            task_list.append(
                f"[{row['Source_System']}] {row['Asset_ID']} - "
                f"{row['Defect_Type']} (Sev:{row['Severity']}, "
                f"Score:{row['Criticality_Score']})"
            )
            systems_involved.add(row["Source_System"])
            total_severity += row["Severity"]
            # Track highest priority in block
            if row["Priority_Band"] < max_priority:
                max_priority = row["Priority_Band"]

        is_multi_dept = len(systems_involved) > 1

        grouped_records.append({
            "Date":               date,
            "Day_of_Week":        first["Day_of_Week"],
            "Time_Window":        f"{blk_start} - {blk_end}",
            "Duration_Hrs":       first["Block_Duration_Hrs"],
            "Track_ID":           track_id,
            "Track_Location":     first["Location"],
            "Section":            first["Section_Key"],
            "Tasks_Count":        len(grp),
            "Departments":        ", ".join(sorted(systems_involved)),
            "Multi_Dept_Block":   "Yes" if is_multi_dept else "No",
            "Highest_Priority":   max_priority,
            "Avg_Severity":       round(total_severity / len(grp), 1),
            "Task_List":          " | ".join(task_list),
        })

    weekly = pd.DataFrame(grouped_records)
    weekly = weekly.sort_values(["Date", "Time_Window"]).reset_index(drop=True)
    weekly.index += 1
    weekly.index.name = "Block_No"

    return weekly


# ─── STEP 6 : Report ─────────────────────────────────────────────────────────

def generate_schedule_report(
    weekly: pd.DataFrame,
    schedule_df: pd.DataFrame,
    unscheduled_df: pd.DataFrame,
    gap_slots: list,
) -> str:
    lines = []
    sep = "=" * 75

    lines.append(sep)
    lines.append("  WEEKLY MAINTENANCE BLOCK SCHEDULE REPORT")
    lines.append(f"  Generated : {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    lines.append(sep)

    # Summary
    lines.append("\n  SCHEDULE SUMMARY")
    lines.append("  " + "-" * 55)
    lines.append(f"  Total blocks scheduled     : {len(weekly)}")
    lines.append(f"  Total task assignments      : {len(schedule_df)}")
    lines.append(f"  Tasks unscheduled           : {len(unscheduled_df)}")

    if not schedule_df.empty:
        multi_dept = weekly[weekly["Multi_Dept_Block"] == "Yes"]
        lines.append(f"  Multi-department blocks     : {len(multi_dept)}")
        lines.append(f"  Avg tasks per block         : {weekly['Tasks_Count'].mean():.1f}")

    # Day-wise breakdown
    if not weekly.empty:
        lines.append("\n  DAY-WISE BREAKDOWN")
        lines.append("  " + "-" * 55)
        for day, grp in weekly.groupby("Date"):
            day_name = grp.iloc[0]["Day_of_Week"]
            lines.append(
                f"  {day} ({day_name:9s}) | "
                f"Blocks: {len(grp):3d} | "
                f"Tasks: {grp['Tasks_Count'].sum():3d}"
            )

    # Priority coverage
    if not schedule_df.empty:
        lines.append("\n  PRIORITY COVERAGE")
        lines.append("  " + "-" * 55)
        for band, grp in schedule_df.groupby("Priority_Band"):
            lines.append(f"  {band:20s} | {len(grp):3d} tasks scheduled")

    # Top blocks (most critical)
    if not weekly.empty:
        lines.append("\n  TOP 15 HIGHEST-PRIORITY BLOCKS")
        lines.append("  " + "-" * 75)
        top = weekly.sort_values("Highest_Priority").head(15)
        for _, row in top.iterrows():
            lines.append(
                f"  {row['Date']} {row['Time_Window']} | "
                f"{row['Track_ID']} | "
                f"Tasks:{row['Tasks_Count']} | "
                f"{row['Departments']} | "
                f"{row['Highest_Priority']}"
            )

    # Unscheduled critical tasks
    if not unscheduled_df.empty:
        critical_unsched = unscheduled_df[
            unscheduled_df["Priority_Band"].str.contains("P1|P2")
        ]
        if len(critical_unsched) > 0:
            lines.append(f"\n  WARNING: {len(critical_unsched)} high-priority tasks could not be scheduled!")
            lines.append("  " + "-" * 55)
            for _, row in critical_unsched.head(10).iterrows():
                lines.append(
                    f"  Rank {row['Rank']:3d} | {row['Asset_ID']} | "
                    f"{row['Defect_Type']} | Sev:{row['Severity']} | "
                    f"Score:{row['Criticality_Score']}"
                )

    lines.append("\n" + sep + "\n")
    return "\n".join(lines)


# ─── Main ────────────────────────────────────────────────────────────────────

def main():
    print("=" * 60)
    print("  WEEKLY MAINTENANCE BLOCK SCHEDULER")
    print("=" * 60)

    # Step 1: Load data
    print("\n[1/6] Loading data ...")
    backlog, coa = load_data()

    # Auto-detect planning base date from COA data
    global PLANNING_BASE_DATE
    if PLANNING_BASE_DATE is None:
        # Use the most common date range in the COA
        coa_dates = coa["Start_DT"].dt.date
        latest_date = coa_dates.max()
        # Start planning from a week covering the latest COA data
        PLANNING_BASE_DATE = latest_date - timedelta(days=PLANNING_DAYS - 1)
        print(f"  Planning window: {PLANNING_BASE_DATE} to "
              f"{PLANNING_BASE_DATE + timedelta(days=PLANNING_DAYS-1)}")

    planning_dates = [
        PLANNING_BASE_DATE + timedelta(days=i) for i in range(PLANNING_DAYS)
    ]

    # Step 2: Build occupancy map and find gaps
    print("\n[2/6] Analyzing track occupancy and finding gaps ...")
    occupancy_map = build_occupancy_map(coa)
    all_gaps = find_all_gaps(occupancy_map, planning_dates)

    if not all_gaps:
        print("  ERROR: No usable gaps found! Adjusting parameters ...")
        return None

    # Step 3: Group tasks by section
    print("\n[3/6] Grouping tasks by section for co-location ...")
    section_groups = group_tasks_by_section(backlog)

    # Step 4: Run greedy scheduler
    print("\n[4/6] Running priority-first greedy scheduler ...")
    schedule_df, unscheduled_df, gap_slots = greedy_schedule(backlog, all_gaps)

    # Step 5: Build grouped weekly view
    print("\n[5/6] Building Weekly Block Schedule ...")
    weekly = build_weekly_schedule(schedule_df)

    if not weekly.empty:
        print(f"  {len(weekly)} block windows in weekly schedule")
        print(f"  Multi-department blocks: "
              f"{len(weekly[weekly['Multi_Dept_Block'] == 'Yes'])}")

    # Step 6: Save outputs
    print("\n[6/6] Saving outputs ...")

    # Detailed schedule (one row per task assignment)
    csv_path = OUTPUT_DIR / "weekly_block_schedule.csv"
    weekly.to_csv(csv_path)
    print(f"  [OK]  weekly_block_schedule.csv  >>  {csv_path}")

    json_path = OUTPUT_DIR / "weekly_block_schedule.json"
    weekly.reset_index().to_json(json_path, orient="records", indent=2)
    print(f"  [OK]  weekly_block_schedule.json >>  {json_path}")

    # Detailed per-task schedule
    detail_path = OUTPUT_DIR / "schedule_detail.csv"
    schedule_df.to_csv(detail_path, index=False)
    print(f"  [OK]  schedule_detail.csv        >>  {detail_path}")

    # Unscheduled tasks
    if not unscheduled_df.empty:
        unsched_path = OUTPUT_DIR / "unscheduled_tasks.csv"
        unscheduled_df.to_csv(unsched_path, index=False)
        print(f"  [OK]  unscheduled_tasks.csv      >>  {unsched_path}")

    # Text report
    report = generate_schedule_report(weekly, schedule_df, unscheduled_df, gap_slots)
    report_path = OUTPUT_DIR / "schedule_report.txt"
    with open(report_path, "w", encoding="utf-8") as f:
        f.write(report)
    print(f"  [OK]  schedule_report.txt        >>  {report_path}")

    print("\n" + report)

    return weekly


if __name__ == "__main__":
    Weekly_Block_Schedule = main()
    if Weekly_Block_Schedule is not None:
        print(f"\n  Done. {len(Weekly_Block_Schedule)} blocks scheduled.")
        print(f"  All outputs saved to {OUTPUT_DIR}/\n")
