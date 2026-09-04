# -*- coding: utf-8 -*-
"""
Railway Automatic Block Planning System
=========================================
Prioritization Engine  -  Criticality Score Calculator
-------------------------------------------------------
Inputs  : TMS.csv, SMMS.csv, TDMS.csv  (from generate_mock_data.py)
Outputs : master_backlog.csv  /  master_backlog.json
          criticality_report.txt

Scoring model (rule-based, 0-100 pts):
  Component A  Severity Score          35 pts max
  Component B  Overdue Score           30 pts max
  Component C  Safety Impact Score     25 pts max
  Component D  System Criticality       10 pts max

Optional Random Forest layer trains on the same feature set to
cross-validate the rule-based scores and expose feature importances.

Dependencies: pandas, scikit-learn (optional for RF)
    pip install pandas scikit-learn
"""

import json
import re
import warnings
from datetime import datetime
from pathlib import Path

import pandas as pd

warnings.filterwarnings("ignore")

# ─── Paths ───────────────────────────────────────────────────────────────────
DATA_DIR   = Path("mock_data")
OUTPUT_DIR = Path("mock_data")
NOW        = datetime.now()

# ─────────────────────────────────────────────────────────────────────────────
# SECTION 1 : Safety Impact Mapping
# Assigns an intrinsic safety risk weight (0-1) to each defect type.
# Based on RDSO / IR safety circulars (SPN/TC/49, SPN/C/48).
# ─────────────────────────────────────────────────────────────────────────────

SAFETY_WEIGHTS = {
    # TMS defects
    "Weld Fracture":            1.00,   # direct derailment risk
    "Rail Alignment Deviation": 0.95,
    "Buckling Risk":            1.00,   # catastrophic if missed
    "Crack in Rail Head":       0.95,
    "Broken Fish Plate":        0.90,
    "Gauge Widening":           0.90,
    "Joint Gap Excess":         0.75,
    "Missing Spike":            0.75,
    "Rail Wear (Lateral)":      0.70,
    "Rail Wear (Vertical)":     0.65,
    "Rail End Batter":          0.60,
    "Corrugation":              0.50,
    "Loose Sleeper":            0.55,
    "Ballast Voids":            0.50,
    "Surface Irregularity":     0.45,

    # SMMS defects
    "Point Machine Failure":        0.95,   # wrong-line running
    "Track Circuit Failure":        0.90,   # collision risk
    "Interlocking Failure":         0.95,
    "Axle Counter Failure":         0.85,
    "Block Instrument Failure":     0.80,
    "Level Crossing Gate Failure":  0.85,
    "Relay Contact Failure":        0.70,
    "Route Relay Failure":          0.75,
    "Panel Indication Failure":     0.65,
    "BPAC Failure":                 0.70,
    "Token Less Block (TLB) Failure": 0.80,
    "OFC Fibre Break":              0.55,
    "Cable Cut":                    0.60,
    "Signal Lamp Fused":            0.50,
    "Repeater Failure":             0.40,

    # TDMS defects
    "Pantograph Entanglement":   0.95,   # can cause derailment / OHE collapse
    "OHE Wire Break":            0.90,
    "Insulator Flashover":       0.85,
    "Section Insulator Damage":  0.80,
    "Mast Damage":               0.75,
    "Feeder Cable Fault":        0.70,
    "Booster Transformer Failure": 0.65,
    "Sub-Station Trip":          0.70,
    "Stagger Fault":             0.60,
    "Earthing Failure":          0.65,
    "Dropper Wire Break":        0.55,
    "Return Current Fault":      0.50,
    "OHE Height Deviation":      0.60,
    "Over-Speed Governor Fault": 0.45,
    "Contact Wire Wear Excess":  0.55,
}
DEFAULT_SAFETY = 0.50   # fallback for unknown defect types

# System-level criticality weight (0-1)
SYSTEM_CRITICALITY = {
    "TMS":  1.00,   # track failure -> derailment
    "SMMS": 0.90,   # signal failure -> collision
    "TDMS": 0.75,   # traction failure -> stranded / fire
}

# Repair-status urgency multiplier
STATUS_MULTIPLIER = {
    "Open":         1.20,
    "Deferred":     1.10,
    "Under Repair": 0.90,
    "Closed":       0.10,
    "In Progress":  0.85,
    "Escalated":    1.25,
    "Pending EB":   1.10,
}


# ─────────────────────────────────────────────────────────────────────────────
# SECTION 2 : Helper functions
# ─────────────────────────────────────────────────────────────────────────────

def parse_repair_hours(text: str) -> float:
    """Extract numeric hours from strings like '4.8 hrs'."""
    try:
        return float(re.findall(r"[\d.]+", str(text))[0])
    except (IndexError, ValueError):
        return 8.0   # assume 8 hrs if unparseable


def hours_since_reported(reported_date_str: str, ref_now: datetime = None) -> float:
    """Return elapsed hours from reported date to reference date."""
    try:
        dt = datetime.strptime(reported_date_str.strip(), "%Y-%m-%d %H:%M")
        target_now = ref_now if ref_now is not None else NOW
        return max((target_now - dt).total_seconds() / 3600, 0.0)
    except (ValueError, AttributeError):
        return 0.0


def overdue_ratio(elapsed_hrs: float, estimated_hrs: float) -> float:
    """
    Ratio of time elapsed vs. estimated repair window.
    = 1.0 when task is exactly at deadline.
    > 1.0 means overdue.
    Capped at 5.0 to prevent runaway scores.
    """
    if estimated_hrs <= 0:
        return 0.0
    return min(elapsed_hrs / estimated_hrs, 5.0)


# ─────────────────────────────────────────────────────────────────────────────
# SECTION 3 : Rule-Based Criticality Score
# ─────────────────────────────────────────────────────────────────────────────

def compute_criticality_score(row: pd.Series, ref_now: datetime = None) -> float:
    """
    Compute a 0-100 Criticality Score for a single maintenance record.

    Sub-scores
    ----------
    A. Severity Score     (0-35)
       Scales linearly: severity 1 -> 7 pts, severity 5 -> 35 pts
    B. Overdue Score      (0-30)
       30 * tanh(overdue_ratio / 2)   -- smooth saturation curve
    C. Safety Impact      (0-25)
       25 * safety_weight (from lookup)
    D. System Criticality (0-10)
       10 * system_weight
    E. Status Multiplier  (applied to composite A+B+C+D)
    """
    import math

    # A. Severity  [0-35]
    severity = float(row.get("Severity", 1))
    severity_score = (severity / 5.0) * 35.0

    # B. Overdue [0-30]
    elapsed   = hours_since_reported(str(row.get("Reported_Date", "")), ref_now)
    est_hours = parse_repair_hours(str(row.get("Estimated_Repair_Time", "8")))
    od_ratio  = overdue_ratio(elapsed, est_hours)
    overdue_score = 30.0 * math.tanh(od_ratio / 2.0)

    # C. Safety Impact [0-25]
    defect_type   = str(row.get("Defect_Type", ""))
    safety_weight = SAFETY_WEIGHTS.get(defect_type, DEFAULT_SAFETY)
    safety_score  = 25.0 * safety_weight

    # D. System Criticality [0-10]
    system        = str(row.get("Source_System", "TMS"))
    sys_weight    = SYSTEM_CRITICALITY.get(system, 0.75)
    system_score  = 10.0 * sys_weight

    # Composite before multiplier
    raw = severity_score + overdue_score + safety_score + system_score

    # E. Status multiplier
    status       = str(row.get("Repair_Status", "Open"))
    multiplier   = STATUS_MULTIPLIER.get(status, 1.0)
    final_score  = raw * multiplier

    return round(min(final_score, 100.0), 2)   # cap at 100


def assign_priority_band(score: float) -> str:
    if score >= 85:
        return "P1 - CRITICAL"
    elif score >= 65:
        return "P2 - HIGH"
    elif score >= 40:
        return "P3 - MEDIUM"
    else:
        return "P4 - LOW"


# ─────────────────────────────────────────────────────────────────────────────
# SECTION 4 : Data Loading & Normalisation
# ─────────────────────────────────────────────────────────────────────────────

def load_tms() -> pd.DataFrame:
    df = pd.read_csv(DATA_DIR / "TMS.csv")
    df["Source_System"]  = "TMS"
    df["Asset_ID"]       = df["Track_ID"]
    df["Asset_Type"]     = "Track Section"
    # Select and rename to canonical schema
    return df[[
        "Source_System", "Asset_ID", "Asset_Type",
        "Location", "Defect_Type", "Severity", "Severity_Label",
        "Reported_Date", "Estimated_Repair_Time", "Repair_Status", "Remarks",
    ]]


def load_smms() -> pd.DataFrame:
    df = pd.read_csv(DATA_DIR / "SMMS.csv")
    df["Source_System"]  = "SMMS"
    df["Asset_ID"]       = df["Signal_ID"]
    df["Asset_Type"]     = "Signal/Telecom Equipment"
    return df[[
        "Source_System", "Asset_ID", "Asset_Type",
        "Location", "Defect_Type", "Severity", "Severity_Label",
        "Reported_Date", "Estimated_Repair_Time", "Repair_Status", "Remarks",
    ]]


def load_tdms() -> pd.DataFrame:
    df = pd.read_csv(DATA_DIR / "TDMS.csv")
    df["Source_System"]  = "TDMS"
    df["Asset_ID"]       = df["Wire_Section_ID"]
    df["Asset_Type"]     = "OHE / Traction Equipment"
    # Map 'Power_Block_Required' into Remarks to preserve context
    df["Remarks"] = df.apply(
        lambda r: f"[Power Block: {r['Power_Block_Required']}] {r['Remarks']}",
        axis=1
    )
    return df[[
        "Source_System", "Asset_ID", "Asset_Type",
        "Location", "Defect_Type", "Severity", "Severity_Label",
        "Reported_Date", "Estimated_Repair_Time", "Repair_Status", "Remarks",
    ]]


def build_master_backlog(ref_now: datetime = None) -> pd.DataFrame:
    """Merge TMS + SMMS + TDMS into a single normalised DataFrame."""
    tms  = load_tms()
    smms = load_smms()
    tdms = load_tdms()
    master = pd.concat([tms, smms, tdms], ignore_index=True)

    if ref_now is None:
        try:
            parsed = pd.to_datetime(master["Reported_Date"], format="%Y-%m-%d %H:%M", errors="coerce")
            valid = parsed.dropna()
            if not valid.empty:
                ref_now = valid.max() + timedelta(hours=12)
            else:
                ref_now = NOW
        except Exception:
            ref_now = NOW

    # Derived feature columns
    master["Elapsed_Hours"] = master["Reported_Date"].apply(
        lambda x: round(hours_since_reported(str(x), ref_now), 1)
    )
    master["Est_Repair_Hours"] = master["Estimated_Repair_Time"].apply(
        lambda x: round(parse_repair_hours(str(x)), 1)
    )
    master["Overdue_Ratio"] = master.apply(
        lambda r: round(overdue_ratio(r["Elapsed_Hours"], r["Est_Repair_Hours"]), 2),
        axis=1
    )
    master["Safety_Weight"] = master["Defect_Type"].apply(
        lambda d: SAFETY_WEIGHTS.get(d, DEFAULT_SAFETY)
    )
    master["_ref_now"] = ref_now

    return master


# ─────────────────────────────────────────────────────────────────────────────
# SECTION 5 : Optional Random Forest Cross-Validator
# ─────────────────────────────────────────────────────────────────────────────

def run_random_forest(df: pd.DataFrame) -> pd.DataFrame:
    """
    Train a Random Forest Regressor on the feature set, using the
    rule-based Criticality_Score as a synthetic training label.

    Purpose: validates the rule-based weights and exposes feature
    importances that could refine the model over time.

    Returns the dataframe with an added 'RF_Score' column.
    """
    try:
        from sklearn.ensemble import RandomForestRegressor
        from sklearn.preprocessing import LabelEncoder
        from sklearn.model_selection import cross_val_score
        import numpy as np

        print("\n[Random Forest] Training cross-validator ...")

        le_system = LabelEncoder()
        le_defect = LabelEncoder()
        le_status = LabelEncoder()

        X = pd.DataFrame({
            "Severity":       df["Severity"].astype(float),
            "Elapsed_Hours":  df["Elapsed_Hours"],
            "Est_Repair_Hrs": df["Est_Repair_Hours"],
            "Overdue_Ratio":  df["Overdue_Ratio"],
            "Safety_Weight":  df["Safety_Weight"],
            "System":         le_system.fit_transform(df["Source_System"]),
            "Defect":         le_defect.fit_transform(df["Defect_Type"]),
            "Status":         le_status.fit_transform(df["Repair_Status"]),
        })

        y = df["Criticality_Score"].values

        rf = RandomForestRegressor(
            n_estimators=200,
            max_depth=8,
            min_samples_leaf=2,
            random_state=42,
            n_jobs=-1,
        )
        rf.fit(X, y)

        # Cross-validation R^2
        cv_scores = cross_val_score(rf, X, y, cv=5, scoring="r2")
        print(f"  Cross-val R^2 scores: {[round(s, 3) for s in cv_scores]}")
        print(f"  Mean R^2            : {cv_scores.mean():.3f}")

        df = df.copy()
        df["RF_Score"] = rf.predict(X).round(2)

        # Print feature importances
        importances = pd.Series(rf.feature_importances_, index=X.columns)
        importances = importances.sort_values(ascending=False)
        print("\n  Feature Importances (RF):")
        print("  " + "-" * 40)
        for feat, imp in importances.items():
            bar = "#" * int(imp * 40)
            print(f"  {feat:20s} | {bar} {imp:.3f}")

        return df

    except ImportError:
        print("[Random Forest] scikit-learn not installed; skipping RF layer.")
        df["RF_Score"] = df["Criticality_Score"]
        return df


# ─────────────────────────────────────────────────────────────────────────────
# SECTION 6 : Report Generator
# ─────────────────────────────────────────────────────────────────────────────

def generate_report(df: pd.DataFrame) -> str:
    lines = []
    sep = "=" * 72

    lines.append(sep)
    lines.append("  RAILWAY BLOCK PLANNING - MAINTENANCE CRITICALITY REPORT")
    lines.append(f"  Generated : {NOW.strftime('%Y-%m-%d %H:%M:%S')}")
    lines.append(f"  Total Tasks: {len(df)}")
    lines.append(sep)

    # Priority band summary
    lines.append("\n  PRIORITY BAND SUMMARY")
    lines.append("  " + "-" * 50)
    band_counts = df["Priority_Band"].value_counts().sort_index()
    for band, count in band_counts.items():
        bar = "#" * count
        lines.append(f"  {band:20s} | {bar} {count}")

    # System breakdown
    lines.append("\n  TASKS BY SOURCE SYSTEM")
    lines.append("  " + "-" * 50)
    sys_groups = df.groupby("Source_System")["Criticality_Score"]
    for system, group in sys_groups:
        lines.append(
            f"  {system:6s} | Count: {len(group):3d} | "
            f"Avg Score: {group.mean():5.1f} | "
            f"Max Score: {group.max():5.1f}"
        )

    # Top 20 most critical tasks
    lines.append("\n  TOP 20 MOST CRITICAL TASKS")
    lines.append("  " + "-" * 72)
    header = (
        f"  {'Rank':<5} {'Asset_ID':<18} {'System':<6} "
        f"{'Defect Type':<30} {'Sev':<4} {'Score':<7} {'Band'}"
    )
    lines.append(header)
    lines.append("  " + "-" * 72)

    top20 = df.head(20)
    for rank, (_, row) in enumerate(top20.iterrows(), 1):
        lines.append(
            f"  {rank:<5} {row['Asset_ID']:<18} {row['Source_System']:<6} "
            f"{row['Defect_Type']:<30} {int(row['Severity']):<4} "
            f"{row['Criticality_Score']:<7} {row['Priority_Band']}"
        )

    lines.append("\n" + sep + "\n")
    return "\n".join(lines)


# ─────────────────────────────────────────────────────────────────────────────
# SECTION 7 : Main Entrypoint
# ─────────────────────────────────────────────────────────────────────────────

def prioritize_maintenance(
    use_random_forest: bool = True,
    output_csv:  bool = True,
    output_json: bool = True,
) -> pd.DataFrame:
    """
    Main function — builds the Master Maintenance Backlog and scores every task.

    Parameters
    ----------
    use_random_forest : bool
        If True (and scikit-learn is installed), train a RF model to
        cross-validate the rule-based scores.
    output_csv / output_json : bool
        Write results to disk.

    Returns
    -------
    pd.DataFrame  -  Master backlog sorted by Criticality_Score DESC.
    """

    print("=" * 60)
    print("  RAILWAY MAINTENANCE PRIORITIZATION ENGINE")
    print("=" * 60)

    # Step 1: Build master backlog
    print("\n[1/5] Loading and merging TMS + SMMS + TDMS ...")
    master = build_master_backlog()
    print(f"      {len(master)} tasks loaded.")

    # Step 2: Compute rule-based criticality score
    print("[2/5] Computing rule-based Criticality Scores ...")
    master["Criticality_Score"] = master.apply(lambda r: compute_criticality_score(r, r.get("_ref_now")), axis=1)
    if "_ref_now" in master.columns:
        master = master.drop(columns=["_ref_now"])
    master["Priority_Band"]     = master["Criticality_Score"].apply(assign_priority_band)

    # Step 3: Optional RF layer
    if use_random_forest:
        print("[3/5] Running Random Forest cross-validator ...")
        master = run_random_forest(master)
    else:
        print("[3/5] Random Forest skipped.")
        master["RF_Score"] = master["Criticality_Score"]

    # Step 4: Sort by Criticality Score descending
    print("[4/5] Sorting by Criticality Score (highest first) ...")
    master = master.sort_values(
        by=["Criticality_Score", "Severity", "Overdue_Ratio"],
        ascending=[False, False, False]
    ).reset_index(drop=True)

    master.index += 1           # 1-based rank
    master.index.name = "Rank"

    # Step 5: Save outputs
    print("[5/5] Saving outputs ...")
    if output_csv:
        csv_path = OUTPUT_DIR / "master_backlog.csv"
        master.to_csv(csv_path)
        print(f"  [OK]  master_backlog.csv  >>  {csv_path}")

    if output_json:
        json_path = OUTPUT_DIR / "master_backlog.json"
        master.reset_index().to_json(json_path, orient="records", indent=2)
        print(f"  [OK]  master_backlog.json >>  {json_path}")

    # Generate and save text report
    report_text = generate_report(master)
    report_path = OUTPUT_DIR / "criticality_report.txt"
    with open(report_path, "w", encoding="utf-8") as f:
        f.write(report_text)
    print(f"  [OK]  criticality_report.txt >>  {report_path}")

    print("\n" + report_text)
    return master


# ─────────────────────────────────────────────────────────────────────────────
# SECTION 8 : Quick diagnostics (standalone usage)
# ─────────────────────────────────────────────────────────────────────────────

def diagnostics(df: pd.DataFrame) -> None:
    """Print quick diagnostic stats for verification."""
    print("\n  SCORE DISTRIBUTION DIAGNOSTICS")
    print("  " + "-" * 45)
    print(f"  Min  Score : {df['Criticality_Score'].min():.2f}")
    print(f"  Max  Score : {df['Criticality_Score'].max():.2f}")
    print(f"  Mean Score : {df['Criticality_Score'].mean():.2f}")
    print(f"  Std  Dev   : {df['Criticality_Score'].std():.2f}")
    print()
    print("  Severity vs Avg Score:")
    for sev, grp in df.groupby("Severity"):
        print(f"    Severity {sev} | Avg: {grp['Criticality_Score'].mean():.1f} "
              f"| n={len(grp)}")

    if "RF_Score" in df.columns:
        corr = df[["Criticality_Score", "RF_Score"]].corr().iloc[0, 1]
        print(f"\n  Rule-Based vs RF Correlation: {corr:.4f}")


if __name__ == "__main__":
    backlog = prioritize_maintenance(use_random_forest=True)
    diagnostics(backlog)
    print(f"\n  Done. {len(backlog)} tasks prioritized and saved to {OUTPUT_DIR}/")
