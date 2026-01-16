// ==========================
// NYC Taxi Mobility Explorer
// ==========================
const GEOJSON_PATH = "taxi_zones.geojson";  // This now loads local GeoJSON
const DATA_PATH = "preagg.csv"; // produced by preaggregate.py

const svg = d3.select("#mapSvg");
const tooltip = d3.select("#tooltip");

// UI elements
const hourSlider = document.getElementById("hourSlider");
const hourValue = document.getElementById("hourValue");
const dowSelect = document.getElementById("dowSelect");
const monthSelect = document.getElementById("monthSelect");

// Info card elements
const zoneNameEl = document.getElementById("zoneName");
const tripsValEl = document.getElementById("tripsVal");
const distValEl  = document.getElementById("distVal");
const fareValEl  = document.getElementById("fareVal");

// Canvas size (match CSS)
const width = 520;
const height = 660;
svg.attr("viewBox", `0 0 ${width} ${height}`);

// Helpers
const fmtInt = d3.format(",");
const fmt1 = d3.format(".1f");
const fmt2 = d3.format(".2f");

function normalizeDayName(s){
  const map = {
    mon:"Monday", monday:"Monday",
    tue:"Tuesday", tuesday:"Tuesday",
    wed:"Wednesday", wednesday:"Wednesday",
    thu:"Thursday", thursday:"Thursday",
    fri:"Friday", friday:"Friday",
    sat:"Saturday", saturday:"Saturday",
    sun:"Sunday", sunday:"Sunday",
  };
  if(!s) return s;
  const k = String(s).trim().toLowerCase();
  return map[k] || s;
}

function monthOrder(name){
  const months = [
    "January","February","March","April","May","June",
    "July","August","September","October","November","December"
  ];
  const idx = months.indexOf(name);
  return idx === -1 ? 999 : idx;
}

// Helper function to load GeoJSON from local file
async function loadGeoJSON() {
  const geo = await d3.json(GEOJSON_PATH);

  if (!geo || geo.type !== "FeatureCollection" || !Array.isArray(geo.features)) {
    console.error("Bad GeoJSON:", geo);
    throw new Error("taxi_zones.geojson must be a valid GeoJSON FeatureCollection.");
  }

  return geo;
}

// Try to extract a stable zone key from geojson feature
function getFeatureKey(f){
  const p = f.properties || {};
  const candidates = [
    p.location_id, p.LocationID, p.locationid, p.OBJECTID, p.objectid, p.zone_id, p.zoneid
  ];
  for (const c of candidates){
    if (c !== undefined && c !== null && String(c).trim() !== ""){
      return String(parseInt(c, 10));
    }
  }
  if (p.zone) return String(p.zone);
  if (p.name) return String(p.name);
  return null;
}

function getFeatureName(f){
  const p = f.properties || {};
  return p.zone || p.Zone || p.name || p.neighborhood || "Unknown Zone";
}

// Global state
let geoFeatures = [];
let dataRows = [];

// Current filters
const state = {
  hour: parseInt(hourSlider.value, 10),
  day: "All",
  month: "All"
};

// Load and initialize
Promise.all([
  loadGeoJSON(),
  d3.csv(DATA_PATH, d => ({
    Hours: +d["Hours"],
    "Day of week": normalizeDayName(d["Day of week"]),
    Month: d["Month"],
    Location: String(parseInt(d["Location"], 10)),
    "Total Trips": +d["Total Trips"],
    "Avg Distance": +d["Avg Distance"],
    "Avg Fare & Tip": +d["Avg Fare & Tip"]
  }))
]).then(([geojson, rows]) => {
  geoFeatures = geojson.features;
  dataRows = rows;

  setupDropdowns(rows);
  drawMap(geoFeatures);

  wireEvents();
  render();
}).catch(err => {
  console.error(err);
  alert("Failed to load data/geometry. Check console for details.");
});

function setupDropdowns(rows){
  const days = Array.from(new Set(rows.map(r => r["Day of week"]))).sort((a,b) => {
    const order = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
    return order.indexOf(a) - order.indexOf(b);
  });

  const months = Array.from(new Set(rows.map(r => r.Month))).sort((a,b) => monthOrder(a) - monthOrder(b));

  dowSelect.innerHTML = "";
  monthSelect.innerHTML = "";

  const addOpt = (sel, value, label) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    sel.appendChild(o);
  };

  addOpt(dowSelect, "All", "Day of Week");
  days.forEach(d => addOpt(dowSelect, d, d));

  addOpt(monthSelect, "All", "Month");
  months.forEach(m => addOpt(monthSelect, m, m));
}

function wireEvents(){
  hourSlider.addEventListener("input", () => {
    state.hour = parseInt(hourSlider.value, 10);
    hourValue.textContent = state.hour;
    render();
  });

  dowSelect.addEventListener("change", () => {
    state.day = dowSelect.value;
    render();
  });

  monthSelect.addEventListener("change", () => {
    state.month = monthSelect.value;
    render();
  });
}

let pathGen;
let zonesSelection;

function drawMap(features){
  const projection = d3.geoMercator();

  const fc = { type: "FeatureCollection", features };
  projection.fitSize([width, height], fc);

  pathGen = d3.geoPath(projection);

  zonesSelection = svg
    .append("g")
    .attr("class", "zones")
    .selectAll("path")
    .data(features)
    .join("path")
    .attr("class", "zone")
    .attr("d", pathGen)
    .attr("fill", "#cfe2f3")
    .on("mousemove", (event, d) => {
      const name = getFeatureName(d);
      const key = getFeatureKey(d);

      const v = currentMetricsByZone().get(key);

      tooltip
        .style("opacity", 1)
        .html(buildTooltipHTML(name, v))
        .style("left", `${event.offsetX + 14}px`)
        .style("top", `${event.offsetY + 14}px`);
    })
    .on("mouseleave", () => {
      tooltip.style("opacity", 0);
    })
    .on("click", (event, d) => {
      const name = getFeatureName(d);
      const key = getFeatureKey(d);
      const v = currentMetricsByZone().get(key);

      updateInfoCard(name, v);
    });

  updateInfoCard("Hover a zone", null);
}

function buildTooltipHTML(name, v){
  if(!v){
    return `<div style="font-weight:700; font-size:14px; margin-bottom:6px;">${name}</div>
            <div style="color:#555;">No trips for current filters</div>`;
  }
  return `
    <div style="font-weight:800; font-size:14px; margin-bottom:6px;">${name}</div>
    <div><b>Total Trips:</b> ${fmtInt(v.trips)}</div>
    <div><b>Avg Distance:</b> ${fmt1(v.avgDist)} miles</div>
    <div><b>Avg Fare & Tip:</b> $${fmt2(v.avgFareTip)}</div>
  `;
}

function updateInfoCard(name, v){
  zoneNameEl.textContent = name;

  if(!v){
    tripsValEl.textContent = "—";
    distValEl.textContent  = "—";
    fareValEl.textContent  = "—";
    return;
  }

  tripsValEl.textContent = fmtInt(v.trips);
  distValEl.textContent  = `${fmt1(v.avgDist)} miles`;
  fareValEl.textContent  = `$${fmt2(v.avgFareTip)}`;
}

// Filter rows according to current UI state
function filteredRows(){
  return dataRows.filter(r => {
    if (r.Hours !== state.hour) return false;
    if (state.day !== "All" && r["Day of week"] !== state.day) return false;
    if (state.month !== "All" && r.Month !== state.month) return false;
    return true;
  });
}

// Build zone->metrics map for current filter
function currentMetricsByZone(){
  const rows = filteredRows();
  const map = new Map();

  for (const r of rows){
    const key = r.Location;
    if(!map.has(key)){
      map.set(key, { trips:0, distSum:0, fareSum:0 });
    }
    const acc = map.get(key);
    acc.trips += r["Total Trips"];
    acc.distSum += r["Avg Distance"] * r["Total Trips"];
    acc.fareSum += r["Avg Fare & Tip"] * r["Total Trips"];
  }

  // Convert sums to weighted averages
  const out = new Map();
  for (const [k, acc] of map.entries()){
    const avgDist = acc.trips ? acc.distSum / acc.trips : 0;
    const avgFareTip = acc.trips ? acc.fareSum / acc.trips : 0;
    out.set(k, { trips: acc.trips, avgDist, avgFareTip });
  }
  return out;
}

function render(){
  hourValue.textContent = state.hour;

  const zoneMap = currentMetricsByZone();

  // For choropleth, color based on trips
  const trips = Array.from(zoneMap.values()).map(d => d.trips);
  const maxTrips = d3.max(trips) || 1;

  // blue scale similar to screenshot
  const color = d3.scaleSequential()
    .domain([0, maxTrips])
    .interpolator(d3.interpolateBlues);

  zonesSelection
    .transition()
    .duration(250)
    .attr("fill", d => {
      const key = getFeatureKey(d);
      const v = zoneMap.get(key);
      if(!v) return "#d9e7f5"; // pale blue when no data
      return color(v.trips);
    });
}
