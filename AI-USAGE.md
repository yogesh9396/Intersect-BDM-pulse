# AI Usage Log

## Tools Used
- Gemini: Data inspection, CSV normalization script (clean-data.cjs), React/Tailwind UI & engines (src/App.jsx), Dockerfile, and documentation.

## What AI helped with
- Identifying data quality issues across the 4 CSV files (Madras/Chennai, mixed dates, COD vs numeric credit days, missing visit durations).
- Building the 100m Haversine proximity check (46 Same-Wall outlets), Route Engine, Visit Trust Score Engine, and Manager Exception Radar.

## Where AI was wrong & how I caught it
- Initial PowerShell commands used bash && chaining and inline double quotes, causing parser errors on Windows PowerShell.
- Fixed by running locally, catching the error, and switching to standalone files created via PowerShell here-strings.
