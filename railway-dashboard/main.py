from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import random

app = FastAPI(title="RailSync AI Operations API")

# This allows your React frontend to talk to this Python backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

schedule = [
    { "id": 1, "type": "TMS (Track)", "location": "Sector 4 - Alpha", "time": "02:00 - 05:00", "priority": "High", "status": "Scheduled" },
    { "id": 2, "type": "SMMS (Signal)", "location": "Sector 4 - Alpha", "time": "02:00 - 05:00", "priority": "Medium", "status": "Piggybacked" },
    { "id": 3, "type": "TDMS (OHE Wire)", "location": "Sector 9 - Beta", "time": "09:00 - 11:30", "priority": "Critical", "status": "Pending Approval" },
    { "id": 4, "type": "TMS (Track)", "location": "Sector 12 - Delta", "time": "14:00 - 16:00", "priority": "Low", "status": "Scheduled" },
    { "id": 5, "type": "TDMS (Electrical)", "location": "Sector 12 - Delta", "time": "14:00 - 16:00", "priority": "Low", "status": "Piggybacked" }
]

stats = {
    "downtimeSaved": "428 Hours",
    "moneySaved": "₹ 8.7 Cr",
    "activeBlocks": 12,
    "criticalAlerts": 2,
}

@app.get("/api/health")
def health():
    return {"status": "operational", "service": "railsync-api"}

@app.get("/api/stats")
def get_stats():
    return stats

@app.get("/api/schedule")
def get_schedule():
    return schedule

@app.post("/api/simulate-delay")
def simulate_delay():
    stats["criticalAlerts"] = min(stats["criticalAlerts"] + 1, 9)
    stats["activeBlocks"] += 1
    for task in schedule:
        if task["status"] == "Scheduled":
            task["status"] = "Re-optimized"
            break
    return {"stats": stats, "schedule": schedule, "message": "Delay absorbed and schedule re-optimized"}

@app.post("/api/schedule/{task_id}/approve")
def approve_task(task_id: int):
    task = next((item for item in schedule if item["id"] == task_id), None)
    if task is None:
        raise HTTPException(status_code=404, detail="Schedule task not found")
    if task["status"] != "Pending Approval":
        raise HTTPException(status_code=409, detail="Task is not awaiting approval")
    task["status"] = "Approved"
    stats["criticalAlerts"] = max(stats["criticalAlerts"] - 1, 0)
    return {"task": task, "stats": stats}