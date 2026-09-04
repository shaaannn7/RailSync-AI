# -*- coding: utf-8 -*-
"""
Railway Automatic Block Planning System - Mock Data Generator
============================================================
Generates realistic mock data for:
  - TMS  : Track Management System
  - SMMS : Signal & Telecom Maintenance Management System
  - TDMS : Traction / Electrical Defect Management System
  - COA  : Certificate of Attendance / Train Timetable (track occupancy)

Dependencies: pandas, faker
    pip install pandas faker
"""

import random
import json
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd
from faker import Faker

# ─────────────────────────────────────────────
# Configuration
# ─────────────────────────────────────────────
fake = Faker("en_IN")          # Indian locale for realistic railway context
random.seed(42)
ROWS = 100
OUTPUT_DIR = Path("mock_data")
OUTPUT_DIR.mkdir(exist_ok=True)

# ─────────────────────────────────────────────
# Shared lookup tables
# ─────────────────────────────────────────────
RAILWAY_ZONES = ["CR", "WR", "NR", "SR", "ER", "SCR", "NER", "SER", "ECR", "NCR"]
STATIONS = [
    "CSTM", "PUNE", "NGP", "LTT", "DDR", "BSL", "MMCT", "PNVL", "KALYAN",
    "THANE", "VASAI", "VIRAR", "BHUSAVAL", "IGATPURI", "NASIK ROAD",
    "MANMAD", "AURANGABAD", "NANDED", "SOLAPUR", "KOLHAPUR",
    "LONAVALA", "KHANDALA", "KHOPOLI", "PANVEL", "BELAPUR",
    "DADAR", "KURLA", "GHATKOPAR", "MULUND", "DOMBIVLI",
]
SECTION_PREFIXES = ["UP", "DN"]

SEVERITY_LABELS = {1: "Very Low", 2: "Low", 3: "Medium", 4: "High", 5: "Critical"}

# Repair time ranges in hours keyed by severity
REPAIR_HOURS = {1: (1, 3), 2: (3, 6), 3: (6, 12), 4: (12, 24), 5: (24, 72)}


def rand_severity() -> int:
    """Weighted severity - critical defects are rare."""
    return random.choices([1, 2, 3, 4, 5], weights=[20, 30, 25, 15, 10])[0]


def rand_repair_time(severity: int) -> str:
    lo, hi = REPAIR_HOURS[severity]
    hours = round(random.uniform(lo, hi), 1)
    return f"{hours} hrs"


def rand_location() -> str:
    stn1, stn2 = random.sample(STATIONS, 2)
    km = round(random.uniform(0, 500), 1)
    direction = random.choice(SECTION_PREFIXES)
    return f"{direction} Line | {stn1}-{stn2} | KM {km}"


def rand_zone_track(prefix: str, index: int) -> str:
    zone = random.choice(RAILWAY_ZONES)
    return f"{prefix}-{zone}-{index:04d}"


# ─────────────────────────────────────────────
# 1. TMS – Track Management System
# ─────────────────────────────────────────────
TMS_DEFECT_TYPES = [
    "Weld Fracture",
    "Rail Alignment Deviation",
    "Broken Fish Plate",
    "Gauge Widening",
    "Rail Wear (Lateral)",
    "Rail Wear (Vertical)",
    "Crack in Rail Head",
    "Loose Sleeper",
    "Missing Spike",
    "Ballast Voids",
    "Joint Gap Excess",
    "Rail End Batter",
    "Corrugation",
    "Buckling Risk",
    "Surface Irregularity",
]

TMS_STATUS = ["Open", "Under Repair", "Closed", "Deferred"]
TMS_INSPECTION_TYPES = ["Foot Patrol", "Trolley Inspection", "Ultrasonic Testing", "Visual Inspection"]


def generate_tms(n: int = ROWS) -> pd.DataFrame:
    records = []
    for i in range(1, n + 1):
        severity = rand_severity()
        reported_date = fake.date_time_between(start_date="-6M", end_date="now")
        records.append({
            "Track_ID":             rand_zone_track("TRK", i),
            "Section":              random.choice(SECTION_PREFIXES) + " Line",
            "Location":             rand_location(),
            "Station_From":         random.choice(STATIONS),
            "Station_To":           random.choice(STATIONS),
            "KM_Marker":            round(random.uniform(0, 500), 2),
            "Defect_Type":          random.choice(TMS_DEFECT_TYPES),
            "Severity":             severity,
            "Severity_Label":       SEVERITY_LABELS[severity],
            "Inspection_Type":      random.choice(TMS_INSPECTION_TYPES),
            "Reported_By":          fake.name(),
            "Reported_Date":        reported_date.strftime("%Y-%m-%d %H:%M"),
            "Estimated_Repair_Time": rand_repair_time(severity),
            "Repair_Status":        random.choice(TMS_STATUS),
            "Remarks":              random.choice([
                "Immediate attention required", "Scheduled for maintenance block",
                "Monitor closely", "Awaiting material", "Gang deployed", ""
            ]),
        })
    return pd.DataFrame(records)


# ─────────────────────────────────────────────
# 2. SMMS – Signal & Telecom Maintenance
# ─────────────────────────────────────────────
SMMS_DEFECT_TYPES = [
    "Point Machine Failure",
    "Track Circuit Failure",
    "Signal Lamp Fused",
    "Relay Contact Failure",
    "Axle Counter Failure",
    "Block Instrument Failure",
    "Panel Indication Failure",
    "Cable Cut",
    "OFC Fibre Break",
    "Interlocking Failure",
    "Level Crossing Gate Failure",
    "Route Relay Failure",
    "Repeater Failure",
    "BPAC Failure",
    "Token Less Block (TLB) Failure",
]

SMMS_SIGNAL_TYPES = ["Colour Light Signal", "Semaphore", "Shunt Signal", "Warner Signal", "IBS"]
SMMS_DEPARTMENTS = ["S&T", "Signalling", "Telecom", "OFC", "SCADA"]


def generate_smms(n: int = ROWS) -> pd.DataFrame:
    records = []
    for i in range(1, n + 1):
        severity = rand_severity()
        reported_date = fake.date_time_between(start_date="-6M", end_date="now")
        records.append({
            "Signal_ID":             rand_zone_track("SIG", i),
            "Signal_Type":           random.choice(SMMS_SIGNAL_TYPES),
            "Location":              rand_location(),
            "Station":               random.choice(STATIONS),
            "Department":            random.choice(SMMS_DEPARTMENTS),
            "Defect_Type":           random.choice(SMMS_DEFECT_TYPES),
            "Severity":              severity,
            "Severity_Label":        SEVERITY_LABELS[severity],
            "Reported_By":           fake.name(),
            "Reported_Date":         reported_date.strftime("%Y-%m-%d %H:%M"),
            "Estimated_Repair_Time": rand_repair_time(severity),
            "Repair_Status":         random.choice(["Open", "In Progress", "Closed", "Escalated"]),
            "Affected_Trains":       random.randint(0, 25),
            "Remarks":               random.choice([
                "Gang alerted", "Spare part ordered", "Resolved remotely",
                "Affecting block section", "Under investigation", ""
            ]),
        })
    return pd.DataFrame(records)


# ─────────────────────────────────────────────
# 3. TDMS – Traction / Electrical Defect Mgmt
# ─────────────────────────────────────────────
TDMS_DEFECT_TYPES = [
    "Pantograph Entanglement",
    "Insulator Flashover",
    "OHE Wire Break",
    "Mast Damage",
    "Feeder Cable Fault",
    "Booster Transformer Failure",
    "Section Insulator Damage",
    "Stagger Fault",
    "Dropper Wire Break",
    "Return Current Fault",
    "Earthing Failure",
    "OHE Height Deviation",
    "Sub-Station Trip",
    "Over-Speed Governor Fault",
    "Contact Wire Wear Excess",
]

TDMS_VOLTAGE_LEVELS = ["25 kV AC", "1500 V DC", "750 V DC"]
TDMS_WIRE_SECTIONS = [
    f"Section-{random.choice(RAILWAY_ZONES)}-{i:03d}" for i in range(1, 60)
]


def generate_tdms(n: int = ROWS) -> pd.DataFrame:
    records = []
    for i in range(1, n + 1):
        severity = rand_severity()
        reported_date = fake.date_time_between(start_date="-6M", end_date="now")
        records.append({
            "Wire_Section_ID":       rand_zone_track("OHE", i),
            "Wire_Section_Name":     random.choice(TDMS_WIRE_SECTIONS),
            "Voltage_Level":         random.choice(TDMS_VOLTAGE_LEVELS),
            "Location":              rand_location(),
            "Station":               random.choice(STATIONS),
            "KM_Marker":             round(random.uniform(0, 500), 2),
            "Defect_Type":           random.choice(TDMS_DEFECT_TYPES),
            "Severity":              severity,
            "Severity_Label":        SEVERITY_LABELS[severity],
            "Reported_By":           fake.name(),
            "Reported_Date":         reported_date.strftime("%Y-%m-%d %H:%M"),
            "Estimated_Repair_Time": rand_repair_time(severity),
            "Power_Block_Required":  random.choice(["Yes", "No", "Yes"]),   # bias toward Yes
            "Repair_Status":         random.choice(["Open", "Under Repair", "Closed", "Pending EB"]),
            "Remarks":               random.choice([
                "Power block requested", "Waiting EB approval",
                "TPC alerted", "Temporary repair done", "Mast replacement needed", ""
            ]),
        })
    return pd.DataFrame(records)


# ─────────────────────────────────────────────
# 4. COA – Train Timetable / Track Occupancy
# ─────────────────────────────────────────────
TRAIN_TYPES = [
    "Express", "Superfast", "Passenger", "Goods", "EMU Local",
    "MEMU", "Shunting", "Rajdhani", "Duronto", "Vande Bharat",
]

# Generate a fixed pool of Track IDs so COA references real TMS tracks
TRACK_POOL = [rand_zone_track("TRK", i) for i in range(1, 51)]


def generate_coa(n: int = ROWS) -> pd.DataFrame:
    records = []
    base_date = datetime(2025, 1, 1)

    for i in range(1, n + 1):
        day_offset   = random.randint(0, 89)          # spread over 3 months
        start_hour   = random.randint(0, 22)
        duration_min = random.randint(15, 180)        # 15 min to 3 hrs on track section

        start_dt = base_date + timedelta(days=day_offset,
                                         hours=start_hour,
                                         minutes=random.randint(0, 59))
        end_dt   = start_dt + timedelta(minutes=duration_min)

        train_no = f"{random.randint(10000, 99999)}"
        records.append({
            "Schedule_ID":   f"SCH-{i:04d}",
            "Track_ID":      random.choice(TRACK_POOL),
            "Train_Number":  train_no,
            "Train_Name":    f"{random.choice(TRAIN_TYPES)} {fake.city()} Exp",
            "Train_Type":    random.choice(TRAIN_TYPES),
            "Direction":     random.choice(SECTION_PREFIXES),
            "Station_From":  random.choice(STATIONS),
            "Station_To":    random.choice(STATIONS),
            "Start_Time":    start_dt.strftime("%Y-%m-%d %H:%M"),
            "End_Time":      end_dt.strftime("%Y-%m-%d %H:%M"),
            "Duration_Min":  duration_min,
            "Day_of_Week":   start_dt.strftime("%A"),
            "Status":        random.choice(["On Time", "Delayed", "Cancelled", "Rescheduled"]),
            "Delay_Min":     random.choice([0, 0, 0, 5, 10, 15, 20, 30, 45, 60]),
        })
    return pd.DataFrame(records)


# ─────────────────────────────────────────────
# Save helpers
# ─────────────────────────────────────────────
def save(df: pd.DataFrame, name: str) -> None:
    csv_path  = OUTPUT_DIR / f"{name}.csv"
    json_path = OUTPUT_DIR / f"{name}.json"

    df.to_csv(csv_path, index=False)
    df.to_json(json_path, orient="records", indent=2, date_format="iso")

    print(f"  [OK]  {name:6s}  >>  {csv_path}  |  {json_path}   [{len(df)} rows]")


# ─────────────────────────────────────────────
# Summary report
# ─────────────────────────────────────────────
def print_summary(datasets: dict) -> None:
    print("\n" + "=" * 60)
    print("   MOCK DATA GENERATION SUMMARY")
    print("=" * 60)
    for name, df in datasets.items():
        print(f"\n  [{name}]")
        print(f"    Rows    : {len(df)}")
        print(f"    Columns : {list(df.columns)}")
        if "Severity" in df.columns:
            dist = df["Severity"].value_counts().sort_index()
            print(f"    Severity distribution:")
            for sev, count in dist.items():
                bar = "#" * count
                print(f"      {sev} ({SEVERITY_LABELS[sev]:9s}) | {bar} {count}")
    print("\n" + "=" * 60)
    print(f"  All files saved to : ./{OUTPUT_DIR}/")
    print("=" * 60 + "\n")


# ─────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────
def main():
    print("\n=== Railway Block Planning -- Mock Data Generator ===")
    print("-" * 50)

    datasets = {
        "TMS":  generate_tms(ROWS),
        "SMMS": generate_smms(ROWS),
        "TDMS": generate_tdms(ROWS),
        "COA":  generate_coa(ROWS),
    }

    print("\nSaving files...")
    for name, df in datasets.items():
        save(df, name)

    print_summary(datasets)

    # Also dump a combined metadata JSON for the hackathon API
    meta = {
        "generated_at": datetime.now().isoformat(),
        "total_rows":   ROWS * 4,
        "tables": {
            name: {
                "rows":    len(df),
                "columns": list(df.columns),
            }
            for name, df in datasets.items()
        },
    }
    meta_path = OUTPUT_DIR / "metadata.json"
    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=2)
    print(f"  [OK]  metadata  >>  {meta_path}\n")


if __name__ == "__main__":
    main()
