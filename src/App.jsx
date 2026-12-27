import React, { useState, useMemo, useEffect } from 'react';
import appData from './data/appData.json';
import {
  MapPin, Phone, TrendingUp, TrendingDown, AlertTriangle, CheckCircle2,
  ShieldCheck, ShieldAlert, ChevronLeft, Camera, QrCode, UserCheck, Search,
  IndianRupee, Store, CheckSquare, Square, Route, Navigation, Activity,
  LayoutDashboard, Smartphone, WifiOff, RefreshCw, Flame, Clock, Sparkles
} from 'lucide-react';

const STORAGE_KEY = 'intersect_bdm_pulse_visits_v2';

// --- ENGINE 1: Haversine GPS Distance Engine (meters) ---
const distMeters = (a, b) => {
  if (!a?.lat || !a?.lng || !b?.lat || !b?.lng) return null;
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
};

const formatDist = (m) => {
  if (m === null || m === undefined) return 'N/A';
  if (m < 1000) return `${m}m`;
  return `${(m / 1000).toFixed(1)} km`;
};

// --- ENGINE 2: Visit Anomaly & Trust Score Engine ---
const computeTrustProfile = (outlet) => {
  const visits = outlet.recentVisits || [];
  let score = 100;
  const flags = [];

  if (outlet.nearbyCount > 0) {
    score -= 18;
    flags.push(`Same-wall cluster (${outlet.nearbyCount} within 100m)`);
  }
  const ghostVisits = visits.filter((v) => v.duration !== null && v.duration > 0 && v.duration < 5).length;
  if (ghostVisits > 0) {
    score -= ghostVisits * 15;
    flags.push(`${ghostVisits} quick (<5 min) check-in${ghostVisits > 1 ? 's' : ''}`);
  }
  const noDuration = visits.filter((v) => !v.duration).length;
  if (noDuration > 0) {
    score -= noDuration * 8;
    flags.push(`${noDuration} log${noDuration > 1 ? 's' : ''} missing duration`);
  }
  if (outlet.visitCount >= 2 && outlet.lastVal === 0 && outlet.prevVal === 0) {
    score -= 15;
    flags.push('Repeated visits with ₹0 billing');
  }
  score = Math.max(15, Math.min(100, score));
  const level = score >= 80 ? 'High' : score >= 55 ? 'Medium' : 'Low';
  return { score, level, flags };
};

// --- ENGINE 3: Greedy Nearest-Neighbor Smart Route Optimizer ---
const buildSmartRoute = (outlets) => {
  const pool = [...outlets]
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 12); // Top 12 priority stops for the day
  if (pool.length === 0) return [];
  const route = [{ ...pool[0], legDist: 0 }];
  const remaining = pool.slice(1);

  while (remaining.length > 0) {
    const curr = route[route.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((cand, i) => {
      const d = distMeters(curr, cand);
      const effective = d === null ? 999999 : d;
      if (effective < bestDist) {
        bestDist = effective;
        bestIdx = i;
      }
    });
    const next = remaining.splice(bestIdx, 1)[0];
    route.push({ ...next, legDist: bestDist === 999999 ? null : bestDist });
  }
  return route;
};

const getChecklistForOutlet = (outlet) => {
  const type = (outlet.type || '').toLowerCase();
  if (outlet.segment === 'At Risk' || outlet.segment === 'Quiet') {
    return [
      { id: 'c1', label: 'Confirm reason for gap in billing' },
      { id: 'c2', label: 'Check competitor stock & pricing on counter' },
      { id: 'c3', label: 'Resolve pending credit / service issues' },
      { id: 'c4', label: 'Pitch starter / reactivation scheme' },
      { id: 'c5', label: 'Lock next follow-up date with owner' },
    ];
  }
  if (type.includes('premium') || type.includes('apr') || type.includes('mono')) {
    return [
      { id: 'c1', label: 'Review MoM sell-out vs target' },
      { id: 'c2', label: 'Audit demo unit & Apple branding display' },
      { id: 'c3', label: 'Check high-demand SKU stockout risks' },
      { id: 'c4', label: 'Confirm pending payment / credit cycle' },
      { id: 'c5', label: 'Book next week replenishment order' },
    ];
  }
  if (type.includes('large') || type.includes('lfr') || type.includes('chain')) {
    return [
      { id: 'c1', label: 'Reconcile multi-counter stock levels' },
      { id: 'c2', label: 'Review finance / EMI scheme uptake' },
      { id: 'c3', label: 'Track promoter attendance & pitch quality' },
      { id: 'c4', label: 'Collect overdue invoices' },
      { id: 'c5', label: 'Confirm next allocation PO' },
    ];
  }
  return [
    { id: 'c1', label: 'Share last month billing vs previous month' },
    { id: 'c2', label: 'Check what is holding back iPhone sales' },
    { id: 'c3', label: 'Agree on 1 support action from our side' },
    { id: 'c4', label: 'Collect pending payment / confirm COD' },
    { id: 'c5', label: 'Capture next order commitment' },
  ];
};

const formatINR = (val) => {
  if (!val) return '₹0';
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} Cr`;
  if (val >= 100000) return `₹${(val / 100000).toFixed(2)} L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(1)}K`;
  return `₹${val}`;
};

const segmentStyle = {
  'At Risk': 'bg-red-100 text-red-700 border-red-200',
  'VIP': 'bg-amber-100 text-amber-800 border-amber-200',
  'Active': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  'Quiet': 'bg-slate-100 text-slate-600 border-slate-200',
};

const trustBadge = {
  High: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200',
  Low: 'bg-red-50 text-red-700 border-red-200',
};

export default function App() {
  const [viewMode, setViewMode] = useState('BDM'); // 'BDM' | 'MANAGER'
  const [beatTab, setBeatTab] = useState('PRIORITY'); // 'PRIORITY' | 'ROUTE'
  const [selectedBdmCode, setSelectedBdmCode] = useState(appData.bdms[0]?.code || '');
  const [selectedOutlet, setSelectedOutlet] = useState(null);
  const [segmentFilter, setSegmentFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [offlineMode, setOfflineMode] = useState(false);

  const [savedVisits, setSavedVisits] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  // Check-in form state
  const [checkedItems, setCheckedItems] = useState({});
  const [verifyMethod, setVerifyMethod] = useState('QR');
  const [verified, setVerified] = useState(false);
  const [orderAmount, setOrderAmount] = useState('');
  const [paymentCollected, setPaymentCollected] = useState(false);
  const [note, setNote] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedVisits));
  }, [savedVisits]);

  const enrichedOutlets = useMemo(() => {
    return appData.outlets.map((o) => ({
      ...o,
      trust: computeTrustProfile(o),
    }));
  }, []);

  const activeBdm = useMemo(
    () => appData.bdms.find((b) => b.code === selectedBdmCode) || appData.bdms[0],
    [selectedBdmCode]
  );

  const territoryOutlets = useMemo(() => {
    return enrichedOutlets
      .filter((o) => o.town === activeBdm?.territory)
      .sort((a, b) => b.priorityScore - a.priorityScore);
  }, [enrichedOutlets, activeBdm]);

  const smartRoute = useMemo(() => buildSmartRoute(territoryOutlets), [territoryOutlets]);
  const totalRouteMeters = useMemo(
    () => smartRoute.reduce((s, r) => s + (r.legDist || 0), 0),
    [smartRoute]
  );

  const filteredOutlets = useMemo(() => {
    return territoryOutlets.filter((o) => {
      if (segmentFilter !== 'All' && o.segment !== segmentFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          o.name.toLowerCase().includes(q) ||
          o.code.toLowerCase().includes(q) ||
          o.owner.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [territoryOutlets, segmentFilter, searchQuery]);

  // Manager Radar Aggregates across all 12 territories
  const managerStats = useMemo(() => {
    const byTerritory = {};
    let totalRevAtRisk = 0;
    let totalSameWall = 0;
    let totalLowTrust = 0;

    enrichedOutlets.forEach((o) => {
      if (!byTerritory[o.town]) {
        byTerritory[o.town] = {
          town: o.town,
          outlets: 0,
          atRisk: 0,
          revAtRisk: 0,
          sameWall: 0,
          lowTrust: 0,
          lastBilling: 0,
        };
      }
      const t = byTerritory[o.town];
      t.outlets++;
      t.lastBilling += o.lastVal;
      if (o.segment === 'At Risk') {
        t.atRisk++;
        const riskVal = o.prevVal || Math.round(o.total6m / Math.max(o.activeMonths, 1));
        t.revAtRisk += riskVal;
        totalRevAtRisk += riskVal;
      }
      if (o.nearbyCount > 0) {
        t.sameWall++;
        totalSameWall++;
      }
      if (o.trust.level === 'Low') {
        t.lowTrust++;
        totalLowTrust++;
      }
    });

    const territories = Object.values(byTerritory).sort((a, b) => b.revAtRisk - a.revAtRisk);
    const anomalies = enrichedOutlets
      .filter((o) => o.trust.level === 'Low' || (o.nearbyCount > 0 && o.segment === 'At Risk'))
      .sort((a, b) => a.trust.score - b.trust.score)
      .slice(0, 8);

    return { totalRevAtRisk, totalSameWall, totalLowTrust, territories, anomalies };
  }, [enrichedOutlets]);

  const bdmStats = useMemo(() => {
    const atRisk = territoryOutlets.filter((o) => o.segment === 'At Risk').length;
    const sameWall = territoryOutlets.filter((o) => o.nearbyCount > 0).length;
    const loggedToday = savedVisits.filter((v) => v.bdmCode === activeBdm?.code).length;
    return { total: territoryOutlets.length, atRisk, sameWall, loggedToday };
  }, [territoryOutlets, savedVisits, activeBdm]);

  const pendingSyncCount = savedVisits.filter((v) => !v.synced).length;

  const openOutlet = (outlet) => {
    setSelectedOutlet(outlet);
    setCheckedItems({});
    setVerifyMethod(outlet.nearbyCount > 0 ? 'QR' : 'Photo');
    setVerified(false);
    setOrderAmount('');
    setPaymentCollected(false);
    setNote('');
  };

  const handleSaveVisit = () => {
    const checklist = getChecklistForOutlet(selectedOutlet);
    const completedCount = checklist.filter((i) => checkedItems[i.id]).length;
    const newVisit = {
      id: `LV-${Date.now()}`,
      bdmCode: activeBdm.code,
      bdmName: activeBdm.name,
      outletCode: selectedOutlet.code,
      outletName: selectedOutlet.name,
      date: new Date().toISOString().slice(0, 10),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      checklistDone: `${completedCount}/${checklist.length}`,
      verifyMethod,
      verified,
      orderAmount: Number(orderAmount) || 0,
      paymentCollected,
      note,
      synced: !offlineMode,
    };
    setSavedVisits([newVisit, ...savedVisits]);
    setToast(
      offlineMode
        ? `Saved offline for ${selectedOutlet.name} (queued for sync)`
        : `Verified visit synced for ${selectedOutlet.name}`
    );
    setSelectedOutlet(null);
    setTimeout(() => setToast(''), 3000);
  };

  const syncQueueNow = () => {
    setSavedVisits((prev) => prev.map((v) => ({ ...v, synced: true })));
    setToast(`Synced ${pendingSyncCount} offline visit log(s) to HQ`);
    setTimeout(() => setToast(''), 3000);
  };

  // --- VIEW: Outlet Detail / Counter Prep + Trust Verification ---
  if (selectedOutlet) {
    const checklist = getChecklistForOutlet(selectedOutlet);
    const maxMonthVal = Math.max(
      ...appData.months.map((m) => selectedOutlet.billing[m]?.value || 0),
      1
    );
    const outletSavedVisits = savedVisits.filter((v) => v.outletCode === selectedOutlet.code);
    const needsSameWallVerify = selectedOutlet.nearbyCount > 0;
    const trust = selectedOutlet.trust || computeTrustProfile(selectedOutlet);

    return (
      <div className="min-h-screen bg-slate-50 pb-24">
        <div className="sticky top-0 z-20 bg-slate-900 text-white px-4 py-3 flex items-center gap-3 shadow-md">
          <button
            onClick={() => setSelectedOutlet(null)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold text-base truncate">{selectedOutlet.name}</h1>
            <p className="text-xs text-slate-300 truncate">
              {selectedOutlet.code} • {selectedOutlet.type} • {selectedOutlet.town}
            </p>
          </div>
          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${segmentStyle[selectedOutlet.segment]}`}>
            {selectedOutlet.segment}
          </span>
        </div>

        <div className="max-w-lg mx-auto p-4 space-y-4">
          {/* Trust & Anomaly Engine Card */}
          <div className={`rounded-2xl p-4 border shadow-sm ${trustBadge[trust.level]}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {trust.level === 'High' ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : (
                  <ShieldAlert className="w-5 h-5" />
                )}
                <span className="text-sm font-bold">Visit Trust Score: {trust.score}/100</span>
              </div>
              <span className="text-[11px] font-bold uppercase">{trust.level}</span>
            </div>
            {trust.flags.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs">
                {trust.flags.map((f, idx) => (
                  <li key={idx} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {f}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs mt-1.5">Clean visit history. Standard verification applies.</p>
            )}
          </div>

          {/* Counter Prep Card */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Counter Prep</p>
                <p className="text-sm font-semibold text-slate-800 mt-0.5">{selectedOutlet.owner}</p>
                <p className="text-xs text-slate-500">
                  Credit: {selectedOutlet.creditDays === 0 ? 'COD' : `${selectedOutlet.creditDays} days`}
                </p>
              </div>
              <a
                href={`tel:${selectedOutlet.phone}`}
                className="flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-semibold"
              >
                <Phone className="w-3.5 h-3.5" /> Call
              </a>
            </div>

            <div className="grid grid-cols-3 gap-2 mt-4">
              <div className="bg-slate-50 rounded-xl p-2.5">
                <p className="text-[11px] text-slate-500">{appData.lastMonth}</p>
                <p className="text-sm font-bold text-slate-900">{formatINR(selectedOutlet.lastVal)}</p>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5">
                <p className="text-[11px] text-slate-500">{appData.prevMonth}</p>
                <p className="text-sm font-bold text-slate-900">{formatINR(selectedOutlet.prevVal)}</p>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5">
                <p className="text-[11px] text-slate-500">MoM Trend</p>
                <p className={`text-sm font-bold flex items-center gap-0.5 ${selectedOutlet.momPct >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                  {selectedOutlet.momPct >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                  {selectedOutlet.momPct}%
                </p>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-[11px] text-slate-500 mb-2">6-Month Billing Trend</p>
              <div className="flex items-end gap-1.5 h-16">
                {appData.months.map((m) => {
                  const val = selectedOutlet.billing[m]?.value || 0;
                  const hPct = Math.max((val / maxMonthVal) * 100, val > 0 ? 12 : 4);
                  return (
                    <div key={m} className="flex-1 flex flex-col items-center gap-1">
                      <div
                        className={`w-full rounded-t-md ${val > 0 ? 'bg-slate-900' : 'bg-slate-200'}`}
                        style={{ height: `${hPct}%` }}
                        title={`${m}: ${formatINR(val)}`}
                      />
                      <span className="text-[10px] text-slate-500">{m.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* One-Tap Same-Wall Proof */}
          <div className={`rounded-2xl p-4 border shadow-sm ${needsSameWallVerify ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'}`}>
            <p className="text-sm font-semibold text-slate-900">
              {needsSameWallVerify
                ? `Same-Wall Verification Required (${selectedOutlet.nearbyCount} nearby)`
                : 'Verify Storefront Check-In'}
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              {needsSameWallVerify
                ? `GPS overlaps with ${selectedOutlet.nearbyCodes.slice(0, 3).join(', ')}. Tap to lock proof.`
                : 'One-tap proof builds trust with zero extra typing.'}
            </p>
            <div className="grid grid-cols-3 gap-2 mt-3">
              {[
                { id: 'QR', label: 'Counter QR', icon: QrCode },
                { id: 'Photo', label: 'Shop Photo', icon: Camera },
                { id: 'Owner OK', label: 'Owner OTP', icon: UserCheck },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = verifyMethod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setVerifyMethod(opt.id); setVerified(true); }}
                    className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-medium transition ${
                      active && verified
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{active && verified ? 'Verified ✓' : opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic 5-Item Checklist */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">5-Point Counter Checklist</p>
                <p className="text-xs text-slate-500">Dynamic for {selectedOutlet.type} • {selectedOutlet.segment}</p>
              </div>
              <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full">
                {Object.values(checkedItems).filter(Boolean).length}/5
              </span>
            </div>
            <div className="space-y-2">
              {checklist.map((item) => {
                const done = !!checkedItems[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCheckedItems((p) => ({ ...p, [item.id]: !p[item.id] }))}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition ${
                      done ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    {done ? <CheckSquare className="w-5 h-5 text-emerald-600 shrink-0" /> : <Square className="w-5 h-5 text-slate-400 shrink-0" />}
                    <span className="text-sm font-medium">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Outcome Log */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
            <p className="text-sm font-semibold text-slate-900">Quick Outcome</p>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="number"
                  placeholder="Next order value (₹)"
                  value={orderAmount}
                  onChange={(e) => setOrderAmount(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={() => setPaymentCollected((p) => !p)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                  paymentCollected ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-700 border-slate-300'
                }`}
              >
                {paymentCollected ? 'Paid ✓' : 'Payment?'}
              </button>
            </div>
            <input
              type="text"
              placeholder="1-line note (e.g. Owner needs iPhone 16 Pro stock)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          {/* History */}
          {(outletSavedVisits.length > 0 || selectedOutlet.recentVisits.length > 0) && (
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Recent Visits</p>
              <div className="space-y-2">
                {outletSavedVisits.map((v) => (
                  <div key={v.id} className="text-xs bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                    <div className="flex justify-between font-semibold text-emerald-800">
                      <span>Today • {v.time} {!v.synced ? '(Offline Queue)' : '(Synced)'}</span>
                      <span>{v.verifyMethod} {v.verified ? '✓' : ''}</span>
                    </div>
                    <p className="text-emerald-700 mt-0.5">
                      Checklist {v.checklistDone} • Order {formatINR(v.orderAmount)} {v.note ? `• ${v.note}` : ''}
                    </p>
                  </div>
                ))}
                {selectedOutlet.recentVisits.slice(0, 3).map((v) => (
                  <div key={v.id} className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <div className="flex justify-between font-medium text-slate-700">
                      <span>{v.date} • {v.checkIn}</span>
                      <span className={v.duration && v.duration < 5 ? 'text-red-600 font-bold' : ''}>
                        {v.duration ? `${v.duration} min` : 'Missing duration'}
                      </span>
                    </div>
                    <p className="text-slate-500 mt-0.5">{v.purpose} {v.remarks ? `— ${v.remarks}` : ''}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 p-3 shadow-lg">
          <div className="max-w-lg mx-auto">
            <button
              onClick={handleSaveVisit}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition"
            >
              <CheckCircle2 className="w-5 h-5" />
              {offlineMode ? 'Save to Offline Queue' : 'Save & Verify Visit Log'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      {/* Unified Header with Dual View Switcher */}
      <div className="bg-slate-900 text-white px-4 pt-4 pb-5 shadow-md">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <p className="text-[11px] text-emerald-400 font-semibold uppercase tracking-wider flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Intersect Field Pulse
              </p>
              <h1 className="text-xl font-bold mt-0.5">
                {viewMode === 'BDM' ? "BDM Smart Beat" : "Manager Exception Radar"}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setOfflineMode((o) => !o)}
                className={`flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl border transition ${
                  offlineMode
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
                title="Simulate rural low-network mode"
              >
                <WifiOff className="w-3.5 h-3.5" />
                {offlineMode ? 'Offline Sim' : 'Online'}
              </button>

              <div className="flex bg-slate-800 p-0.5 rounded-xl border border-slate-700">
                <button
                  onClick={() => setViewMode('BDM')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    viewMode === 'BDM' ? 'bg-white text-slate-900' : 'text-slate-300'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" /> BDM
                </button>
                <button
                  onClick={() => setViewMode('MANAGER')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    viewMode === 'MANAGER' ? 'bg-white text-slate-900' : 'text-slate-300'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" /> Manager
                </button>
              </div>
            </div>
          </div>

          {viewMode === 'BDM' ? (
            <>
              <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 px-2.5 py-1.5 rounded-xl">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                  <select
                    value={selectedBdmCode}
                    onChange={(e) => { setSelectedBdmCode(e.target.value); setSegmentFilter('All'); }}
                    className="bg-transparent text-xs font-semibold text-white focus:outline-none"
                  >
                    {appData.bdms.map((b) => (
                      <option key={b.code} value={b.code} className="text-slate-900">
                        {b.name} ({b.territory})
                      </option>
                    ))}
                  </select>
                </div>

                {pendingSyncCount > 0 && (
                  <button
                    onClick={syncQueueNow}
                    className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-1.5 rounded-xl"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Sync {pendingSyncCount} Pending
                  </button>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2 mt-4">
                <div className="bg-slate-800/80 rounded-xl p-2.5 text-center">
                  <p className="text-lg font-bold">{bdmStats.total}</p>
                  <p className="text-[10px] text-slate-400">Outlets</p>
                </div>
                <div className="bg-red-950/60 border border-red-800/50 rounded-xl p-2.5 text-center">
                  <p className="text-lg font-bold text-red-300">{bdmStats.atRisk}</p>
                  <p className="text-[10px] text-red-200/80">At Risk</p>
                </div>
                <div className="bg-amber-950/60 border border-amber-800/50 rounded-xl p-2.5 text-center">
                  <p className="text-lg font-bold text-amber-300">{bdmStats.sameWall}</p>
                  <p className="text-[10px] text-amber-200/80">Same-Wall</p>
                </div>
                <div className="bg-emerald-950/60 border border-emerald-800/50 rounded-xl p-2.5 text-center">
                  <p className="text-lg font-bold text-emerald-300">{bdmStats.loggedToday}</p>
                  <p className="text-[10px] text-emerald-200/80">Logged</p>
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-3 gap-2 mt-4">
              <div className="bg-red-950/60 border border-red-800/50 rounded-xl p-3">
                <p className="text-[10px] text-red-200/80 uppercase">Revenue at Risk</p>
                <p className="text-lg font-bold text-red-300 mt-0.5">{formatINR(managerStats.totalRevAtRisk)}</p>
              </div>
              <div className="bg-amber-950/60 border border-amber-800/50 rounded-xl p-3">
                <p className="text-[10px] text-amber-200/80 uppercase">Same-Wall Outlets</p>
                <p className="text-lg font-bold text-amber-300 mt-0.5">{managerStats.totalSameWall}</p>
              </div>
              <div className="bg-slate-800 border border-slate-700 rounded-xl p-3">
                <p className="text-[10px] text-slate-300 uppercase">Low-Trust Flags</p>
                <p className="text-lg font-bold text-white mt-0.5">{managerStats.totalLowTrust}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div className="max-w-3xl mx-auto px-4 mt-3">
          <div className="bg-emerald-600 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {toast}
          </div>
        </div>
      )}

      {/* --- MANAGER EXCEPTION RADAR --- */}
      {viewMode === 'MANAGER' ? (
        <div className="max-w-3xl mx-auto px-4 mt-5 space-y-5">
          {/* Territory Bleeding Heatmap */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-red-500" /> Revenue-at-Risk by Territory
              </h2>
              <span className="text-[11px] text-slate-500">12 TN Markets</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-100">
                    <th className="py-2 pr-2">Territory</th>
                    <th className="py-2 px-2">Outlets</th>
                    <th className="py-2 px-2">At Risk</th>
                    <th className="py-2 px-2">Same-Wall</th>
                    <th className="py-2 pl-2 text-right">Rev. at Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {managerStats.territories.map((t) => (
                    <tr key={t.town} className="border-b border-slate-50 hover:bg-slate-50">
                      <td className="py-2.5 pr-2 font-semibold text-slate-800">{t.town}</td>
                      <td className="py-2.5 px-2 text-slate-600">{t.outlets}</td>
                      <td className="py-2.5 px-2 font-semibold text-red-600">{t.atRisk}</td>
                      <td className="py-2.5 px-2 text-amber-700">{t.sameWall}</td>
                      <td className="py-2.5 pl-2 text-right font-bold text-slate-900">{formatINR(t.revAtRisk)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Anomaly & Fraud Exception Feed */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5 mb-3">
              <Activity className="w-4 h-4 text-amber-600" /> Top Visit Trust Exceptions
            </h2>
            <div className="space-y-2.5">
              {managerStats.anomalies.map((o) => (
                <button
                  key={o.code}
                  onClick={() => openOutlet(o)}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-slate-400 bg-slate-50 transition flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{o.name} <span className="text-xs font-normal text-slate-500">({o.town})</span></p>
                    <p className="text-xs text-red-700 mt-0.5">{o.trust.flags.join(' • ')}</p>
                  </div>
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${trustBadge[o.trust.level]}`}>
                    Trust {o.trust.score}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* --- BDM SMART BEAT --- */
        <div className="max-w-3xl mx-auto px-4 mt-4 space-y-3">
          {/* Sub-Tabs: Priority List vs GPS Smart Route */}
          <div className="grid grid-cols-2 gap-2 bg-slate-200/70 p-1 rounded-xl">
            <button
              onClick={() => setBeatTab('PRIORITY')}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                beatTab === 'PRIORITY' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Flame className="w-3.5 h-3.5" /> Priority Beat
            </button>
            <button
              onClick={() => setBeatTab('ROUTE')}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                beatTab === 'ROUTE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Route className="w-3.5 h-3.5" /> Smart Route ({formatDist(totalRouteMeters)})
            </button>
          </div>

          {beatTab === 'ROUTE' ? (
            <div className="space-y-2.5">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-emerald-600" />
                  Auto-sequenced top 12 priority stops by nearest GPS
                </span>
                <span className="font-bold">{formatDist(totalRouteMeters)} total</span>
              </div>

              {smartRoute.map((o, idx) => (
                <button
                  key={o.code}
                  onClick={() => openOutlet(o)}
                  className="w-full text-left bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200 hover:border-slate-400 transition flex items-center gap-3"
                >
                  <div className="w-8 h-8 rounded-full bg-slate-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {idx + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-semibold text-sm text-slate-900 truncate">{o.name}</h2>
                      {o.nearbyCount > 0 && (
                        <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-md">
                          Same-Wall
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {idx === 0 ? 'Start here (Highest Priority)' : `${formatDist(o.legDist)} from Stop ${idx}`} • {o.type}
                    </p>
                  </div>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${segmentStyle[o.segment]}`}>
                    {o.segment}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search outlet name, code or owner..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-white text-sm border border-slate-200 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {['All', 'At Risk', 'VIP', 'Active', 'Quiet'].map((seg) => (
                  <button
                    key={seg}
                    onClick={() => setSegmentFilter(seg)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                      segmentFilter === seg
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {seg}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {filteredOutlets.map((o) => (
                  <button
                    key={o.code}
                    onClick={() => openOutlet(o)}
                    className="w-full text-left bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200 hover:border-slate-400 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h2 className="font-semibold text-sm text-slate-900 truncate">{o.name}</h2>
                          {o.nearbyCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-md">
                              <AlertTriangle className="w-2.5 h-2.5" /> Same-Wall
                            </span>
                          )}
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${trustBadge[o.trust.level]}`}>
                            Trust {o.trust.score}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {o.code} • {o.type} • {o.owner}
                        </p>
                      </div>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${segmentStyle[o.segment]}`}>
                        {o.segment}
                      </span>
                    </div>

                    <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-slate-800">
                          {appData.lastMonth.slice(5)}: {formatINR(o.lastVal)}
                        </span>
                        <span className={`font-semibold flex items-center gap-0.5 ${o.momPct >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {o.momPct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          {o.momPct}%
                        </span>
                      </div>
                      <span className="text-slate-500 flex items-center gap-1">
                        <Store className="w-3 h-3" /> {o.visitCount} visits
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
