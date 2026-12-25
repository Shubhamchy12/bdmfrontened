// Product Master table styles (grey header, Excel-style gridlines, centred bold cells).
// Shared by ProductManagement.jsx and the quotation product browser so both tables match.
// Render with: <style>{PM_TABLE_CSS}</style> inside an element that has the "pm-compact" class.
export const PM_TABLE_CSS = `
          /* ═══ Compact product table — navy header + boxed values ═══ */
          .table-wrap.pm-compact { max-height: calc(100vh - 230px); overflow-y: auto; }
          .pm-compact table { border-collapse: separate; border-spacing: 0; }
          .pm-compact td, .pm-compact th { text-overflow: ellipsis; }

          .pm-compact thead th {
            padding: 9px 12px !important;
            background: #333333 !important;
            color: #FFFFFF !important;
            font-size: 10px; font-weight: 800; letter-spacing: .6px;
            border: none !important;
            position: sticky; top: 0; z-index: 2;
          }
          .pm-compact thead th:first-child { border-radius: 10px 0 0 10px; }
          .pm-compact thead th:last-child  { border-radius: 0 10px 10px 0; }

          /* each row is one full-width box with a black border */
          .pm-compact tbody tr {
            background: #F7F9FC;
            transition: box-shadow .13s, transform .06s;
          }
          .pm-compact tbody tr:hover { box-shadow: 0 4px 14px rgba(1,21,45,.14); transform: translateY(-1px); }
          /* Excel-style gridlines on every cell — Arial, regular, centered, black text */
          .pm-compact td {
            padding: 4px 10px; font-size: 12px; line-height: 1.2;
            font-family: Arial, Helvetica, sans-serif; font-weight: 400;
            text-align: center !important; color: #000 !important;
            white-space: nowrap; vertical-align: middle;
            background: #fff !important;
            border-right: 1px solid #C7CFDA !important;
            border-bottom: 1px solid #C7CFDA !important;
            overflow: hidden;
          }
          /* force EVERY element inside a cell to dark-black bold Arial */
          .pm-compact td, .pm-compact td * {
            color: #000 !important;
            font-family: Arial, Helvetica, sans-serif !important;
            font-weight: 700 !important;
            font-size: 13.5px !important;
            -webkit-font-smoothing: antialiased;
          }
          .pm-compact td .pm-box, .pm-compact td .pm-name, .pm-compact td .pm-code,
          .pm-compact td .pm-val, .pm-compact td .pm-idx, .pm-compact td .pm-status, .pm-compact td .pm-stack, .pm-compact td .pm-spec {
            justify-content: center; align-items: center; text-align: center; margin: 0 auto;
          }
          /* smaller "x" separator in the Size value (e.g. 600x1200x9MM) */
          .pm-compact td .pm-x { font-size: 12px !important; font-weight: 800 !important; color: #000 !important; margin: 0 !important; }
          .pm-compact td .pm-box.pm-size { gap: 0 !important; }
          .pm-compact th { font-family: Arial, Helvetica, sans-serif; text-align: center !important; }
          .pm-compact td:first-child { border-left: 1px solid #C7CFDA !important; }
          .pm-compact tbody tr:first-child td { border-top: 1px solid #C7CFDA !important; }
          /* round only the outer corners of the whole table body */
          .pm-compact tbody tr:first-child td:first-child { border-top-left-radius: 10px; }
          .pm-compact tbody tr:first-child td:last-child  { border-top-right-radius: 10px; }
          .pm-compact tbody tr:last-child td:first-child  { border-bottom-left-radius: 10px; }
          .pm-compact tbody tr:last-child td:last-child   { border-bottom-right-radius: 10px; }
          .pm-compact tbody tr:hover td { background: #FFF8F3 !important; }
          /* header gridlines to match the Excel grid */
          .pm-compact thead th { border-right: 1px solid rgba(255,255,255,.18) !important; }
          .pm-compact thead th:last-child { border-right: none !important; }

          /* Excel look: plain text in cells, gridlines do the separating */
          .pm-box, .pm-box.sm, .pm-box.brand, .pm-box.owner, .pm-spec, .pm-code, .pm-val, .pm-name {
            display: inline-flex; align-items: center; gap: 4px;
            padding: 0; border: none; background: none;
            font-size: 12px; font-weight: 600; color: #1E2D4A;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
          }
          .pm-stack { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
          .pm-compact .pm-thumb { width: 30px !important; height: 30px !important; border-radius: 4px !important; border: 1px solid #CBD5E1; }

          .pm-code { font-family: monospace; font-weight: 700; color: #000; }
          .pm-val { flex-direction: column; align-items: center; gap: 1px; }
          .pm-idx { justify-content: center; min-width: 20px; font-weight: 700; color: #64748B; }

          /* status — colored text so Active/Inactive stands out */
          .pm-status { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; }
          .pm-status.on  { color:#059669; }
          .pm-status.off { color:#DC2626; }

          /* status toggle button — Discontinue (active) / Continue (inactive) */
          .pm-compact td .pm-toggle {
            display:inline-flex; align-items:center; gap:5px; cursor:pointer;
            padding:5px 12px; border-radius:7px; font-size:11.5px !important; font-weight:800 !important;
            font-family: Arial, Helvetica, sans-serif !important; border:1px solid;
          }
          .pm-compact td .pm-toggle.on  { background:#FEF2F2 !important; color:#DC2626 !important; border-color:#FCA5A5 !important; }
          .pm-compact td .pm-toggle.off { background:#ECFDF5 !important; color:#059669 !important; border-color:#6EE7B7 !important; }
          .pm-compact td .pm-toggle.on *,  .pm-compact td .pm-toggle.on svg  { color:#DC2626 !important; }
          .pm-compact td .pm-toggle.off *, .pm-compact td .pm-toggle.off svg { color:#059669 !important; }
          .pm-compact td .pm-toggle:disabled { opacity:.6; cursor:default; }

          /* smaller row checkboxes */
          .pm-compact td input[type="checkbox"],
          .pm-compact thead th input[type="checkbox"] { width: 13px; height: 13px; cursor: pointer; }
        `
