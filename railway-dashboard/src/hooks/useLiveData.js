import { useState, useEffect, useCallback } from 'react';

const INITIAL_STATS = {
  downtimeSaved: '428 Hours',
  moneySaved: '₹ 8.7 Cr',
  activeBlocks: 12,
  criticalAlerts: 2,
  piggybackHoursSaved: '36.5 Hrs',
  efficiencyScore: 94,
};

const INITIAL_SCHEDULE = [
  {
    id: 1,
    type: 'TMS (Track)',
    department: 'Engineering',
    location: 'Sector 4 - Alpha',
    corridor: 'Main Line Delhi-Ghaziabad (KM 12-18)',
    time: '02:00 - 05:00',
    priority: 'High',
    status: 'Scheduled',
    crew: 'Track Machine Unit 4',
    piggybackedWith: 2,
    piggybackSavings: '3.0 hrs',
  },
  {
    id: 2,
    type: 'SMMS (Signal)',
    department: 'S&T',
    location: 'Sector 4 - Alpha',
    corridor: 'Main Line Delhi-Ghaziabad (KM 12-18)',
    time: '02:00 - 05:00',
    priority: 'Medium',
    status: 'Piggybacked',
    crew: 'Signal Maintenance Team B',
    piggybackedWith: 1,
    piggybackSavings: '3.0 hrs co-located',
  },
  {
    id: 3,
    type: 'TDMS (OHE Wire)',
    department: 'Electrical',
    location: 'Sector 9 - Beta',
    corridor: 'Sahibabad - Ghaziabad Fast Corridor',
    time: '09:00 - 11:30',
    priority: 'Critical',
    status: 'Pending Approval',
    crew: 'Tower Wagon Crew #2',
    piggybackedWith: null,
    piggybackSavings: 'Approval overdue by 25m',
  },
  {
    id: 4,
    type: 'TMS (Track)',
    department: 'Engineering',
    location: 'Sector 12 - Delta',
    corridor: 'Hazrat Nizamuddin - Okhla Bypass',
    time: '14:00 - 16:30',
    priority: 'Low',
    status: 'Scheduled',
    crew: 'Deep Screening Gang 7',
    piggybackedWith: 5,
    piggybackSavings: '2.5 hrs',
  },
  {
    id: 5,
    type: 'TDMS (Electrical)',
    department: 'Electrical',
    location: 'Sector 12 - Delta',
    corridor: 'Hazrat Nizamuddin - Okhla Bypass',
    time: '14:00 - 16:30',
    priority: 'Low',
    status: 'Piggybacked',
    crew: 'Sub-station Inspection Unit',
    piggybackedWith: 4,
    piggybackSavings: '2.5 hrs co-located',
  },
  {
    id: 6,
    type: 'SMMS (Interlocking)',
    department: 'S&T',
    location: 'Sector 2 - Central',
    corridor: 'New Delhi Yard Junction Points',
    time: '01:00 - 03:30',
    priority: 'High',
    status: 'Scheduled',
    crew: 'Electronic Interlocking Div',
    piggybackedWith: null,
    piggybackSavings: 'Standalone night block',
  },
  {
    id: 7,
    type: 'TDMS (OHE Inspection)',
    department: 'Electrical',
    location: 'Sector 7 - Gamma',
    corridor: 'Tughlakabad Freight Corridor',
    time: '18:00 - 20:30',
    priority: 'Medium',
    status: 'Scheduled',
    crew: 'TRD Section 3',
    piggybackedWith: null,
    piggybackSavings: 'Scheduled twilight slot',
  },
];

export default function useLiveData() {
  const [stats, setStats] = useState(INITIAL_STATS);
  const [schedule, setSchedule] = useState(INITIAL_SCHEDULE);
  const [weather, setWeather] = useState({ temperature: 28.5, windspeed: 12.4, status: 'Clear Track Conditions' });
  const [holidayTraffic, setHolidayTraffic] = useState({ traffic_surge_factor: 1.45, total_holidays: 18 });
  const [lastSynced, setLastSynced] = useState('Live · Synced');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [statsRes, scheduleRes, weatherRes, holidayRes] = await Promise.all([
        fetch('http://localhost:8000/api/stats'),
        fetch('http://localhost:8000/api/schedule'),
        fetch('http://localhost:8000/api/weather/telemetry'),
        fetch('http://localhost:8000/api/holidays/traffic'),
      ]);
      if (!statsRes.ok || !scheduleRes.ok) throw new Error('Live API unavailable');
      const sData = await statsRes.json();
      const schData = await scheduleRes.json();
      setStats((prev) => ({ ...prev, ...sData }));
      setSchedule(schData);

      if (weatherRes.ok) {
        const wData = await weatherRes.json();
        setWeather(wData);
      }
      if (holidayRes.ok) {
        const hData = await holidayRes.json();
        setHolidayTraffic(hData);
      }

      setLastSynced('Connected to Backend');
    } catch {
      setLastSynced('Local Matrix Mode');
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const simulateDelay = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const response = await fetch('http://localhost:8000/api/simulate-delay', { method: 'POST' });
      if (response.ok) {
        const data = await response.json();
        setStats((prev) => ({ ...prev, ...data.stats }));
        setSchedule(data.schedule);
        setLastSynced('Delay absorbed via AI');
        return data;
      }
    } catch {
      // Backend not running - simulate locally
    }

    await new Promise((resolve) => setTimeout(resolve, 400));
    setStats((prev) => ({
      ...prev,
      criticalAlerts: Math.min(prev.criticalAlerts + 1, 6),
      activeBlocks: prev.activeBlocks + 1,
      downtimeSaved: `${parseInt(prev.downtimeSaved) + 8} Hours`,
    }));

    setSchedule((prev) => {
      const copy = [...prev];
      const targetIdx = copy.findIndex((t) => t.status === 'Scheduled');
      if (targetIdx !== -1) {
        copy[targetIdx] = {
          ...copy[targetIdx],
          status: 'Piggybacked',
          time: '03:30 - 06:00',
          piggybackSavings: 'Re-synchronized by RailSync AI (+30m absorbed)',
        };
      }
      return copy;
    });

    setLastSynced('Delay absorbed · Schedule Re-optimized');
    setIsRefreshing(false);
    return {
      message: '12-min freight train delay absorbed! Maintenance window dynamically shifted without conflict.',
    };
  }, []);

  const approveTask = useCallback(async (taskId) => {
    try {
      const response = await fetch(`http://localhost:8000/api/schedule/${taskId}/approve`, { method: 'POST' });
      if (response.ok) {
        const data = await response.json();
        setStats((prev) => ({ ...prev, ...data.stats }));
        setSchedule((current) => (current ?? []).map((task) => (task.id === taskId ? data.task : task)));
        return data.task;
      }
    } catch {
      // Offline fallback
    }

    setStats((prev) => ({
      ...prev,
      criticalAlerts: Math.max(prev.criticalAlerts - 1, 0),
      downtimeSaved: `${parseInt(prev.downtimeSaved) + 4} Hours`,
      moneySaved: '₹ 8.9 Cr',
    }));

    setSchedule((current) =>
      current.map((task) =>
        task.id === taskId
          ? { ...task, status: 'Approved', priority: 'High' }
          : task
      )
    );

    return { id: taskId, status: 'Approved' };
  }, []);

  useEffect(() => {
    let mounted = true;
    const fetchInitial = async () => {
      try {
        const [statsRes, scheduleRes, weatherRes, holidayRes] = await Promise.all([
          fetch('http://localhost:8000/api/stats'),
          fetch('http://localhost:8000/api/schedule'),
          fetch('http://localhost:8000/api/weather/telemetry'),
          fetch('http://localhost:8000/api/holidays/traffic'),
        ]);
        if (mounted && statsRes.ok && scheduleRes.ok) {
          const sData = await statsRes.json();
          const schData = await scheduleRes.json();
          setStats((prev) => ({ ...prev, ...sData }));
          setSchedule(schData);

          if (weatherRes.ok) setWeather(await weatherRes.json());
          if (holidayRes.ok) setHolidayTraffic(await holidayRes.json());

          setLastSynced('Connected to Backend');
        }
      } catch {
        if (mounted) {
          setLastSynced('Local Matrix Mode');
        }
      }
    };

    fetchInitial();
    return () => {
      mounted = false;
    };
  }, []);

  return {
    stats,
    schedule,
    weather,
    holidayTraffic,
    lastSynced,
    isRefreshing,
    refresh,
    simulateDelay,
    approveTask,
  };
}