# Intersect Field Pulse (BDM-First Visit Companion)

## What this solves
A mobile-first, zero-backend field tool built **for the BDM first** across 12 Tamil Nadu territories (820 outlets, 6 months of billing, 3 months of visit history).

- **Smart Priority Beat:** Ranks outlets by At Risk, VIP, Active, and Quiet.
- **Smart Route Optimizer (Haversine GPS):** Auto-sequences top 12 priority stops by nearest GPS distance.
- **Visit Trust Score Engine (0-100):** Flags quick (<5 min) check-ins, missing durations, zero-billing repeat visits, and Same-Wall clusters (46 outlets within 100m).
- **Counter Prep + Dynamic 5-Point Checklist:** Shows last month vs previous month billing, 6-month trend, credit days, and one-tap verification (Counter QR, Shop Photo, Owner OK).
- **Dual View (BDM & Manager Radar) + Offline Sim:** Revenue-at-Risk heatmap, low-trust exception feed, and localStorage offline sync queue.

## Run locally
npm install && npm run dev

## Run with Docker
docker build -t intersect-bdm-pulse . && docker run -p 8080:80 intersect-bdm-pulse

## Architecture
Zero-backend client-side SPA (React + Vite + Tailwind) with build-time CSV normalization (clean-data.cjs -> src/data/appData.json).
