const fs = require('fs');
function parseCSV(text) {
  const lines = text.replace(/\r/g, '').trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim());
  return lines.slice(1).map(line => {
    const vals = []; let cur = '', inQ = false;
    for (let ch of line) {
      if (ch === '"') inQ = !inQ;
      else if (ch === ',' && !inQ) { vals.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    vals.push(cur.trim());
    const obj = {};
    headers.forEach((h, i) => obj[h] = (vals[i] ?? '').replace(/^"|"$/g, '').trim());
    return obj;
  });
}
function normTown(t) {
  const s = (t || '').trim().toLowerCase();
  if (s === 'madras' || s === 'chennai') return 'Chennai';
  if (s.includes('madurai')) return 'Madurai';
  if (s.includes('coimbatore') || s === 'cbe' || s === 'kovai') return 'Coimbatore';
  if (s.includes('trichy') || s.includes('tiruchi')) return 'Trichy';
  if (s.includes('salem')) return 'Salem';
  if (s.includes('erode')) return 'Erode';
  if (s.includes('tirunelveli') || s === 'nellai') return 'Tirunelveli';
  if (s.includes('thanjavur') || s === 'tanjore') return 'Thanjavur';
  if (s.includes('vellore')) return 'Vellore';
  if (s.includes('karur')) return 'Karur';
  if (s.includes('tiruppur') || s === 'tirupur') return 'Tiruppur';
  if (s.includes('tuticorin') || s.includes('thoothukudi')) return 'Thoothukudi';
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Unknown';
}
function normCredit(c) {
  const s = (c || '').toString().toLowerCase();
  if (!s || s === '0' || s.includes('cod') || s.includes('cash')) return 0;
  const m = s.match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}
function normDate(d) {
  if (!d) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const m = d.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return m[3] + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0');
  return d;
}

const bdms = parseCSV(fs.readFileSync('data/bdms.csv','utf8')).map(b => ({
  code: b['BDM Code'], name: b['Name'], territory: normTown(b['Territory']),
  phone: (b['Phone']||'').replace(/\D/g,''), joined: normDate(b['Joined'])
}));

const billingRaw = parseCSV(fs.readFileSync('data/billing-monthly.csv','utf8'));
const billingByOutlet = {};
const allMonths = new Set();
billingRaw.forEach(r => {
  const c = r['Outlet Code']; const m = r['Month'];
  if (!c || !m) return;
  allMonths.add(m);
  if (!billingByOutlet[c]) billingByOutlet[c] = {};
  billingByOutlet[c][m] = { units: Number(r['Units']) || 0, value: Number(r['Value']) || 0 };
});
const months = Array.from(allMonths).sort();
const lastMonth = months[months.length - 1];
const prevMonth = months[months.length - 2];

const visitsRaw = parseCSV(fs.readFileSync('data/visit-log.csv','utf8'));
const visitsByOutlet = {};
visitsRaw.forEach(v => {
  const c = v['Outlet Code'];
  if (!c) return;
  if (!visitsByOutlet[c]) visitsByOutlet[c] = [];
  visitsByOutlet[c].push({
    id: v['Visit ID'], bdmCode: v['BDM Code'], bdmName: v['BDM Name'],
    date: normDate(v['Visit Date']), checkIn: v['Check In'],
    duration: Number(v['Duration (mins)']) || null,
    purpose: v['Purpose'] || 'Routine visit', remarks: v['Remarks'] || ''
  });
});
Object.keys(visitsByOutlet).forEach(k => {
  visitsByOutlet[k].sort((a,b) => (b.date||'').localeCompare(a.date||''));
});

const outlets = parseCSV(fs.readFileSync('data/outlets.csv','utf8')).map(o => {
  const code = o['Outlet Code'];
  const bill = billingByOutlet[code] || {};
  const lastVal = bill[lastMonth]?.value || 0;
  const prevVal = bill[prevMonth]?.value || 0;
  const total6m = Object.values(bill).reduce((s,x)=>s+x.value, 0);
  const activeMonths = Object.values(bill).filter(x=>x.value>0).length;
  const momPct = prevVal > 0 ? Math.round(((lastVal - prevVal) / prevVal) * 100) : (lastVal > 0 ? 100 : 0);
  let segment = 'Quiet';
  if (lastVal >= 500000) segment = 'VIP';
  else if (lastVal > 0) segment = 'Active';
  else if (prevVal > 0 || total6m > 0) segment = 'At Risk';
  let priorityScore = 0;
  if (segment === 'At Risk') priorityScore = 100 + Math.min(total6m/50000, 50);
  else if (segment === 'VIP') priorityScore = 80 + (momPct < 0 ? 20 : 0);
  else if (segment === 'Active') priorityScore = 50 + (momPct < 0 ? 25 : 0);
  else priorityScore = 20;
  return {
    code, name: o['Outlet Name'], type: o['Type'] || 'General Trade',
    town: normTown(o['Town']), owner: o['Owner Name'] || 'Owner',
    phone: (o['Phone']||'').replace(/\D/g,''), onboarded: normDate(o['Onboarded']),
    creditDays: normCredit(o['Credit Days']),
    lat: parseFloat(o['Latitude']) || null, lng: parseFloat(o['Longitude']) || null,
    status: (o['Status']||'').toLowerCase().includes('inact') ? 'Inactive' : 'Active',
    billing: bill, lastVal, prevVal, total6m, activeMonths, momPct, segment,
    priorityScore: Math.round(priorityScore),
    recentVisits: (visitsByOutlet[code] || []).slice(0, 5),
    visitCount: (visitsByOutlet[code] || []).length
  };
});

for (let i=0; i<outlets.length; i++) {
  outlets[i].nearbyCount = 0;
  outlets[i].nearbyCodes = [];
  if (!outlets[i].lat || !outlets[i].lng) continue;
  for (let j=0; j<outlets.length; j++) {
    if (i===j || !outlets[j].lat || !outlets[j].lng) continue;
    const dLat = (outlets[i].lat - outlets[j].lat) * 111000;
    const dLng = (outlets[i].lng - outlets[j].lng) * 111000 * Math.cos(outlets[i].lat * Math.PI/180);
    if (Math.hypot(dLat, dLng) <= 100) {
      outlets[i].nearbyCount++;
      outlets[i].nearbyCodes.push(outlets[j].code);
    }
  }
}

fs.writeFileSync('src/data/appData.json', JSON.stringify({ months, lastMonth, prevMonth, bdms, outlets }, null, 2));
console.log('BDMs:', bdms.length, 'Outlets:', outlets.length, 'Months:', months.join(','), 'Same-wall flagged:', outlets.filter(o=>o.nearbyCount>0).length);
