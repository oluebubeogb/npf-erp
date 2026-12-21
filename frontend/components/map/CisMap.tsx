'use client';

/**
 * CisTech Map for NPF — the same MapLibre map, controls, drawing tools and editable attribution as Safe Corridor.
 * Right: compass, zoom, my location, home, full screen (round white buttons).
 * Left: select, line, text, measure, area select, undo, redo, expand/collapse (vertical white panel).
 * Selected drawings get an attribute editor (label, colour, size read-out, delete).
 * Bottom-right: the Super Admin's attribution line (Platform → Map attribution), sanitised with the Safe Corridor allow-list.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MlMap, MapMouseEvent, StyleSpecification } from 'maplibre-gl';
import { runtimeConfig, type RuntimeConfig } from '@/lib/api';
import { CisAttributionControl } from '@/lib/map/attributionControl';
import { pointInPolygon, type LngLat } from '@/lib/map/geo';
import {
  PALETTE, addMeasurement, commit, describe, fmtArea, fmtDist, handlesFor, history, insertVertex, measureArea, measureFeatures, measureLine,
  moveVertex, newId, perimeter, redo, toGeoJSON, undo, type History, type Measurement, type TFeature,
} from '@/lib/map/mapTools';
import { Icon } from '../Icon';
import { MapMarkerStyleControl } from './MapMarkerStyleControl';

if (typeof window !== 'undefined') maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

export interface MapStation { id: string; name: string; officialCode: string; lat: number; lng: number; verified: boolean; active?: boolean; dutyPhone?: string | null; operationsManagerName?: string | null; operationsManagerPhone?: string | null; commandPhones?: string | null; commandContactLabel?: string | null; aor?: unknown }
export interface MapIncident { id: string; ref: string; lat: number | null; lng: number | null; priority: string; status: string; category: string }
export type StationMarkerStyle = 'circle' | 'elephant' | 'building';
export interface MapProps {
  stations?: MapStation[]; incidents?: MapIncident[];
  height?: number | string; className?: string;
  pick?: { lat: number; lng: number } | null; onPick?: (p: { lat: number; lng: number }) => void;
  onIncident?: (id: string) => void; onStation?: (id: string) => void;
  /** Fly here when it changes. */
  focus?: { lat: number; lng: number; zoom?: number } | null;
  /** Drawing tools (default: on for maps ≥ 400px tall without a pin picker). */
  tools?: boolean;
  /** When set, a finished Area select returns its ring (e.g. to save as a station's area of responsibility). */
  onArea?: (ring: LngLat[]) => void;
  /** A polygon to show (and edit with the tools), e.g. the current AOR. */
  initialArea?: LngLat[] | null;
  markerStyle?: StationMarkerStyle;
  onMarkerStyleChange?: (style: StationMarkerStyle) => void;
}

type Tool = 'select' | 'line' | 'text' | 'measure' | 'area';
const TOOLS: Array<{ id: Tool; label: string; key: string; icon: string }> = [
  { id: 'select', label: 'Select and edit', key: 'V', icon: 'select' },
  { id: 'line', label: 'Line', key: 'L', icon: 'line' },
  { id: 'text', label: 'Text label', key: 'T', icon: 'text' },
  { id: 'measure', label: 'Measure distance', key: 'D', icon: 'measure' },
  { id: 'area', label: 'Area select', key: 'A', icon: 'area' },
];
export const NIGERIA_BOUNDS: [[number, number], [number, number]] = [[2.6, 4.2], [14.7, 13.9]];
const NAVY = '#13174B', ROYAL = '#0E0E80', SOFT = '#7E91FF', YELLOW = '#FEFE0B', GREEN = '#008042';
const FONT = ['Noto Sans Regular'];
const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const EMPTY = fc([]);

function rasterStyle(tileUrl: string): StyleSpecification {
  return {
    version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { osm: { type: 'raster', tiles: [tileUrl], tileSize: 256, maxzoom: 19, attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>' } },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  };
}

function aorFeatures(stations: MapStation[]): GeoJSON.FeatureCollection {
  return fc(stations.filter((s) => s.aor && typeof s.aor === 'object').map((s) => ({ type: 'Feature', geometry: s.aor as GeoJSON.Geometry, properties: { id: s.id, name: s.name } })));
}
const stationFeatures = (st: MapStation[], markerStyle: StationMarkerStyle) => fc(st.map((s) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lng, s.lat] }, properties: { id: s.id, name: s.name, code: s.officialCode, verified: s.verified ? 1 : 0, markerStyle } })));
const incidentFeatures = (inc: MapIncident[]) => fc(inc.filter((i) => i.lat != null && i.lng != null).map((i) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [i.lng!, i.lat!] },
  properties: { id: i.id, ref: i.ref, priority: i.priority, status: i.status, category: i.category, done: ['RESOLVED', 'CLOSED'].includes(i.status) ? 1 : 0, hot: i.priority === 'P1' && !['RESOLVED', 'CLOSED', 'CANCELLED', 'DUPLICATE', 'FALSE_REPORT'].includes(i.status) ? 1 : 0 },
})));

interface AreaResult { ring: LngLat[]; stations: MapStation[]; incidents: MapIncident[] }

export function MapLibreMap(props: MapProps) {
  const { stations = [], incidents = [], height = 420, className = '', pick, onPick, focus, onArea, initialArea, markerStyle = 'circle' } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const [cfg, setCfg] = useState<RuntimeConfig | null>(null);
  const [ready, setReady] = useState(0);
  const [bearing, setBearing] = useState(0);
  const [full, setFull] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const toolsOn = props.tools ?? (!onPick && (typeof height !== 'number' || height >= 400));
  const [expanded, setExpanded] = useState(true);
  const [tool, setTool] = useState<Tool>('select');
  const [h, setH] = useState<History>(() => history(initialArea && initialArea.length >= 3 ? [{ id: newId(), kind: 'polygon', coords: initialArea, color: ROYAL, text: 'Area of responsibility' }] : []));
  const [live, setLive] = useState<TFeature[] | null>(null); // during a vertex drag
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<LngLat[]>([]);
  const [hover, setHover] = useState<LngLat | null>(null);
  const [measures, setMeasures] = useState<Measurement[]>([]);
  const [areaRes, setAreaRes] = useState<AreaResult | null>(null);
  const fitted = useRef(false);

  const S = useRef({ tool, draft, h, sel, stations, incidents, onPick, onIncident: props.onIncident, onStation: props.onStation, onArea, live });
  S.current = { tool, draft, h, sel, stations, incidents, onPick, onIncident: props.onIncident, onStation: props.onStation, onArea, live };

  const features = live ?? h.present;
  const selected = features.find((f) => f.id === sel) ?? null;

  useEffect(() => { runtimeConfig().then(setCfg).catch(() => setCfg({ wsUrl: '', styleUrl: '', tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', mapCenter: [9.0579, 7.4951], mapZoom: 12, mapProvider: 'maplibre' })); }, []);

  // ---- create the map once ----
  useEffect(() => {
    if (!cfg || !box.current) return;
    let fellBack = false, styled = false;
    const m = new maplibregl.Map({
      container: box.current, style: cfg.styleUrl || rasterStyle(cfg.tileUrl), center: [cfg.mapCenter[1], cfg.mapCenter[0]], zoom: cfg.mapZoom,
      attributionControl: false, dragRotate: true, pitchWithRotate: false, cooperativeGestures: false, maxPitch: 60,
    });
    m.addControl(new CisAttributionControl(), 'bottom-right');
    m.on('error', (e) => {
      if (!styled && !fellBack && cfg.styleUrl) { fellBack = true; m.setStyle(rasterStyle(cfg.tileUrl)); }
      else if (process.env.NODE_ENV !== 'production') console.warn('[map]', e.error?.message);
    });
    m.on('style.load', async () => { styled = true; await addStationMarkerImages(m); addLayers(m); setReady((r) => r + 1); });
    m.on('rotate', () => setBearing(m.getBearing()));
    setMap(m);
    const ro = new ResizeObserver(() => { m.resize(); setNarrow((wrap.current?.offsetWidth ?? 800) < 640); });
    if (wrap.current) ro.observe(wrap.current);
    return () => { ro.disconnect(); m.remove(); setMap(null); };
  }, [cfg]);

  useEffect(() => { if (narrow) setExpanded(false); }, [narrow]);

  // ---- data ----
  const set = useCallback((id: string, data: GeoJSON.FeatureCollection) => { (map?.getSource(id) as GeoJSONSource | undefined)?.setData(data); }, [map]);
  useEffect(() => { if (!ready) return; set('npf-aor', aorFeatures(stations)); set('npf-stations', stationFeatures(stations, markerStyle)); }, [ready, stations, markerStyle, set]);
  useEffect(() => { if (!ready) return; set('npf-incidents', incidentFeatures(incidents)); }, [ready, incidents, set]);
  useEffect(() => { if (!ready) return; set('npf-pick', pick ? fc([{ type: 'Feature', geometry: { type: 'Point', coordinates: [pick.lng, pick.lat] }, properties: {} }]) : EMPTY); }, [ready, pick, set]);
  useEffect(() => {
    if (!ready || !map) return;
    const g = toGeoJSON(features); g.features.forEach((f) => { (f.properties as Record<string, unknown>).sel = f.properties?.id === sel ? 1 : 0; });
    set('tk-features', g);
    set('tk-handles', tool === 'select' && selected ? handlesFor(selected, { zoom: map.getZoom(), project: (p) => map.project(p as [number, number]) }) : EMPTY);
  }, [ready, map, features, sel, selected, tool, set]);
  useEffect(() => {
    if (!ready) return;
    const cur = (tool === 'measure') && draft.length ? { kind: 'line' as const, pts: draft, done: false } : null;
    set('tk-measure', measureFeatures(measures, cur, hover, null));
    const d: GeoJSON.Feature[] = [];
    if ((tool === 'line' || tool === 'area') && draft.length) {
      const pts = hover ? [...draft, hover] : draft;
      if (tool === 'area' && pts.length >= 3) d.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] }, properties: {} });
      if (pts.length >= 2) d.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: tool === 'area' && pts.length >= 3 ? [...pts, pts[0]] : pts }, properties: {} });
      draft.forEach((p) => d.push({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} }));
    }
    set('tk-draft', fc(d));
  }, [ready, tool, draft, hover, measures, set]);
  useEffect(() => {
    if (!ready) return;
    const hits: GeoJSON.Feature[] = [];
    areaRes?.stations.forEach((s) => hits.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lng, s.lat] }, properties: {} }));
    areaRes?.incidents.forEach((i) => hits.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [i.lng!, i.lat!] }, properties: {} }));
    set('tk-hits', fc(hits));
  }, [ready, areaRes, set]);

  // first fit to the data
  const home = useCallback((animate = true) => {
    if (!map) return;
    const pts: LngLat[] = [...stations.map((s) => [s.lng, s.lat] as LngLat), ...incidents.filter((i) => i.lat != null).map((i) => [i.lng!, i.lat!] as LngLat)];
    if (pick) pts.push([pick.lng, pick.lat]);
    if (!pts.length) { map.fitBounds(NIGERIA_BOUNDS, { padding: 30, duration: animate ? 700 : 0, bearing: 0, pitch: 0 }); return; }
    const b = new maplibregl.LngLatBounds(pts[0], pts[0]); pts.forEach((p) => b.extend(p));
    map.fitBounds(b, { padding: 60, maxZoom: 14, duration: animate ? 700 : 0, bearing: 0, pitch: 0 });
  }, [map, stations, incidents, pick]);
  useEffect(() => {
    if (!ready || fitted.current || focus) return;
    if (stations.length || incidents.some((i) => i.lat != null) || pick || (initialArea && initialArea.length)) {
      fitted.current = true;
      if (initialArea && initialArea.length >= 3 && map) { const b = new maplibregl.LngLatBounds(initialArea[0], initialArea[0]); initialArea.forEach((p) => b.extend(p)); map.fitBounds(b, { padding: 50, duration: 0 }); }
      else home(false);
    }
  }, [ready, stations, incidents, pick, focus, initialArea, home, map]);
  useEffect(() => { if (map && focus) { fitted.current = true; map.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? 14, duration: 900 }); } }, [map, focus?.lat, focus?.lng, focus?.zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // P1 halo pulse (skipped when the user prefers reduced motion)
  useEffect(() => {
    if (!map || !ready || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const k = ((t - t0) % 1600) / 1600;
      if (map.getLayer('inc-halo')) { map.setPaintProperty('inc-halo', 'circle-radius', 12 + k * 14); map.setPaintProperty('inc-halo', 'circle-opacity', 0.45 * (1 - k)); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [map, ready]);

  // ---- editing helpers ----
  const change = useCallback((next: TFeature[]) => setH((x) => commit(x, next)), []);
  // AOR mode: report the polygon whenever it changes (draw, vertex drag, undo, delete).
  const lastArea = useRef<string>('');
  useEffect(() => {
    if (!onArea) return;
    const poly = h.present.find((f) => f.kind === 'polygon');
    const key = JSON.stringify(poly?.coords ?? null);
    if (key === lastArea.current) return;
    const first = lastArea.current === '';
    lastArea.current = key;
    if (!first) onArea(poly ? (poly.coords as LngLat[]) : []);
  }, [h.present, onArea]);
  const finish = useCallback(() => {
    const { tool: t, draft: d } = S.current;
    if (t === 'line' && d.length >= 2) { const f: TFeature = { id: newId(), kind: 'line', coords: d, color: ROYAL }; change([...S.current.h.present, f]); setSel(f.id); setTool('select'); }
    else if (t === 'measure' && d.length >= 2) setMeasures((l) => addMeasurement(l, { id: newId(), kind: 'line', pts: d }));
    else if (t === 'area' && d.length >= 3) {
      const ring = d;
      const f: TFeature = { id: newId(), kind: 'polygon', coords: ring, color: S.current.onArea ? ROYAL : SOFT, text: S.current.onArea ? 'Area of responsibility' : undefined };
      change([...(S.current.onArea ? S.current.h.present.filter((x) => x.kind !== 'polygon') : S.current.h.present), f]);
      setSel(f.id);
      if (!S.current.onArea) setAreaRes({ ring, stations: S.current.stations.filter((s) => pointInPolygon([s.lng, s.lat], ring)), incidents: S.current.incidents.filter((i) => i.lat != null && pointInPolygon([i.lng!, i.lat!], ring)) });
      setTool('select');
    }
    setDraft([]); setHover(null);
  }, [change]);
  const cancel = useCallback(() => { setDraft([]); setHover(null); }, []);
  const pickTool = (t: Tool) => { setDraft([]); setHover(null); setTool(t); if (t !== 'select') setAreaRes(null); };
  const removeSel = useCallback(() => { const id = S.current.sel; if (!id) return; change(S.current.h.present.filter((f) => f.id !== id)); setSel(null); }, [change]);
  const patchSel = (p: Partial<TFeature>) => { if (!sel) return; change(h.present.map((f) => (f.id === sel ? { ...f, ...p } : f))); };

  // ---- pointer ----
  useEffect(() => {
    if (!map) return;
    const interactive = ['npf-stations', 'npf-stations-icons', 'npf-incidents'];
    const drawn = ['tk-line', 'tk-fill', 'tk-text'];
    const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'npf-tip' });
    const layersAt = (e: MapMouseEvent, ids: string[]) => map.queryRenderedFeatures(e.point, { layers: ids.filter((l) => map.getLayer(l)) });
    const click = (e: MapMouseEvent) => {
      const s = S.current; const p: LngLat = [+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)];
      if (s.tool === 'line' || s.tool === 'measure' || s.tool === 'area') { setDraft((d) => [...d, p]); return; }
      if (s.tool === 'text') { const f: TFeature = { id: newId(), kind: 'text', coords: [p], color: NAVY, text: 'Label' }; change([...s.h.present, f]); setSel(f.id); setTool('select'); return; }
      const d = layersAt(e, drawn)[0];
      if (d) { setSel(String(d.properties?.id)); return; }
      setSel(null);
      const hit = layersAt(e, interactive)[0];
      if (hit?.layer.id === 'npf-incidents') { s.onIncident?.(String(hit.properties?.id)); return; }
      if (hit && ['npf-stations', 'npf-stations-icons'].includes(hit.layer.id)) {
        const st = s.stations.find((x) => x.id === hit.properties?.id);
        if (st) {
          if (s.onStation) s.onStation(st.id);
          const phone = st.operationsManagerPhone || st.dutyPhone || st.commandPhones || '--';
          const contact = `<div style="margin-top:5px;font-size:12px;color:#646D80">Operations manager: ${esc(st.operationsManagerName?.trim() || '--')} · ${esc(phone)}</div>`;
          new maplibregl.Popup({ offset: 14 }).setLngLat([st.lng, st.lat]).setHTML(
            `<div style="min-width:180px"><div style="font-weight:600;color:${NAVY}">${esc(st.name)}</div><div style="font-size:12px;color:#646D80">${esc(st.officialCode)}</div>` +
            `<div style="margin-top:6px;font-size:12px;font-weight:600;color:${st.verified ? GREEN : '#8A6100'}">${st.verified ? 'GPS verified' : 'GPS not verified'}</div>${contact}</div>`).addTo(map);
        }
        return;
      }
      if (s.onPick) s.onPick({ lat: p[1], lng: p[0] });
    };
    const dbl = (e: MapMouseEvent) => { if (S.current.tool !== 'select' && S.current.tool !== 'text') { e.preventDefault(); finish(); } };
    const move = (e: MapMouseEvent) => {
      const s = S.current;
      if (s.tool !== 'select' && s.tool !== 'text') { setHover([e.lngLat.lng, e.lngLat.lat]); map.getCanvas().style.cursor = 'crosshair'; tip.remove(); return; }
      if (s.tool === 'text') { map.getCanvas().style.cursor = 'text'; return; }
      const f = layersAt(e, ['tk-handle', ...drawn, ...interactive])[0];
      map.getCanvas().style.cursor = f ? 'pointer' : s.onPick ? 'crosshair' : '';
      if (f && (f.layer.id === 'npf-incidents' || f.layer.id === 'npf-stations')) {
        const pr = f.properties as Record<string, string>;
        tip.setLngLat(e.lngLat).setHTML(f.layer.id === 'npf-incidents'
          ? `<b>${esc(pr.ref)}</b> · ${esc(pr.priority)}<br><span style="color:#646D80">${esc(pr.category)}</span>`
          : `<b>${esc(pr.name)}</b><br><span style="color:#646D80">${esc(pr.code)}</span>`).addTo(map);
      } else tip.remove();
    };
    // vertex dragging
    let drag: { id: string; i: number } | null = null;
    const down = (e: MapMouseEvent) => {
      const s = S.current; if (s.tool !== 'select' || !s.sel) return;
      const hnd = layersAt(e, ['tk-handle', 'tk-handle-mid'])[0];
      if (!hnd) return;
      e.preventDefault();
      const i = Number(hnd.properties?.i), mid = Number(hnd.properties?.mid) === 1;
      let fs = s.h.present;
      if (mid) { fs = insertVertex(fs, s.sel, i, [e.lngLat.lng, e.lngLat.lat]); drag = { id: s.sel, i: i + 1 }; } else drag = { id: s.sel, i };
      setLive(fs); map.dragPan.disable();
    };
    const dragMove = (e: MapMouseEvent) => { if (!drag) return; const d = drag; setLive((fs) => moveVertex(fs ?? S.current.h.present, d.id, d.i, [+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)])); };
    const up = () => { if (!drag) return; drag = null; map.dragPan.enable(); const fs = S.current.live; if (fs) change(fs); setLive(null); };
    map.on('click', click); map.on('dblclick', dbl); map.on('mousemove', move); map.on('mousedown', down); map.on('mousemove', dragMove); map.on('mouseup', up);
    map.on('touchstart', down as never); map.on('touchmove', dragMove as never); map.on('touchend', up);
    map.on('mouseout', () => tip.remove());
    return () => { map.off('click', click); map.off('dblclick', dbl); map.off('mousemove', move); map.off('mousedown', down); map.off('mousemove', dragMove); map.off('mouseup', up); map.off('touchstart', down as never); map.off('touchmove', dragMove as never); map.off('touchend', up); tip.remove(); };
  }, [map, change, finish]);

  useEffect(() => { if (!map) return; if (tool === 'select' || tool === 'text') map.doubleClickZoom.enable(); else map.doubleClickZoom.disable(); }, [map, tool]);

  const onKey = (e: React.KeyboardEvent) => {
    const tgt = e.target as HTMLElement; if (/INPUT|TEXTAREA|SELECT/.test(tgt.tagName)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); setH((x) => (e.shiftKey ? redo(x) : undo(x))); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); setH(redo); return; }
    if (e.key === 'Escape') { if (draft.length) cancel(); else { setSel(null); setTool('select'); } return; }
    if (e.key === 'Enter' && draft.length) { finish(); return; }
    if (e.key === 'Backspace' && draft.length) { setDraft((d) => d.slice(0, -1)); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { removeSel(); return; }
    if (!toolsOn || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = TOOLS.find((x) => x.key.toLowerCase() === k); if (t) pickTool(t.id);
  };

  const toggleFull = () => {
    const el = wrap.current; if (!el) return;
    (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen()).catch(() => setFull((f) => !f));
  };
  useEffect(() => { const f = () => { setFull(!!document.fullscreenElement); setTimeout(() => map?.resize(), 50); }; document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, [map]);
  useEffect(() => { setTimeout(() => map?.resize(), 30); }, [full, map]);

  const locate = () => navigator.geolocation?.getCurrentPosition((g) => {
    const at: LngLat = [g.coords.longitude, g.coords.latitude];
    set('npf-me', fc([{ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: {} }]));
    map?.flyTo({ center: at, zoom: 14, duration: 800 });
  }, () => undefined, { enableHighAccuracy: true, timeout: 10000 });

  const drawing = tool !== 'select' && tool !== 'text';
  const hint = tool === 'line' ? 'Click to add points' : tool === 'measure' ? 'Click to measure' : tool === 'area' ? (onArea ? 'Click the corners of the area' : 'Click corners to select an area') : tool === 'text' ? 'Click where the label goes' : null;
  const draftInfo = useMemo(() => {
    if (tool === 'measure' || tool === 'line') return draft.length >= 2 ? fmtDist(measureLine(hover ? [...draft, hover] : draft)) : null;
    if (tool === 'area') return draft.length >= 3 ? fmtArea(measureArea(draft)) : null;
    return null;
  }, [tool, draft, hover]);

  const style: React.CSSProperties = full ? { position: 'fixed', inset: 0, zIndex: 1300, height: '100dvh', borderRadius: 0 } : { height };
  // Feature panels sit beside the left tool rail (top aligned with it, ~9 px gap). Rail: left-3 (12 px) + 6 px padding + 36 px button + 6 px = 60 px.
  // The rail keeps its width when collapsed, so the anchor is the same. Without tools the panel sits at the left edge. Phones: bottom sheet.
  const panelPos = `${toolsOn ? 'sm:left-[69px]' : 'sm:left-3'} sm:top-3 animate-from-rail max-sm:inset-x-0 max-sm:bottom-0 max-sm:!max-h-[60%] max-sm:w-full max-sm:rounded-b-none max-sm:rounded-t-3xl max-sm:pb-[calc(0.875rem+env(safe-area-inset-bottom))] max-sm:animate-sheet-up absolute`;
  const btn = 'grid h-10 w-10 place-items-center rounded-full bg-white text-gray-600 shadow-ctrl ring-1 ring-black/5 transition hover:text-royal active:scale-95';
  const tbtn = 'grid h-9 w-9 place-items-center rounded-xl transition';

  return (
    <div ref={wrap} tabIndex={0} onKeyDown={onKey} style={style}
      className={`cis-map relative w-full overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 outline-none focus-visible:ring-2 focus-visible:ring-soft ${className}`}>
      <div ref={box} className="absolute inset-0" />
      {!map && <div className="absolute inset-0 grid place-items-center"><div className="skeleton h-full w-full rounded-none" /></div>}

      {/* right-side controls */}
      <MapMarkerStyleControl value={markerStyle} onChange={props.onMarkerStyleChange} />
      <div className="absolute right-3 top-3 z-20 flex flex-col gap-2">
        <button className={btn} onClick={() => map?.easeTo({ bearing: 0, pitch: 0, duration: 400 })} data-tip="Face north" data-tip-side="left" aria-label="Compass: face north">
          <span style={{ transform: `rotate(${-bearing}deg)` }} className="transition-transform"><Icon name="compass" className="h-6 w-6 text-royal" /></span>
        </button>
        <div className="flex flex-col overflow-hidden rounded-full bg-white shadow-ctrl ring-1 ring-black/5">
          <button className="grid h-10 w-10 place-items-center text-gray-600 hover:text-royal" onClick={() => map?.zoomIn({ duration: 250 })} data-tip="Zoom in" data-tip-side="left" aria-label="Zoom in"><Icon name="plus" /></button>
          <span className="mx-2.5 h-px bg-gray-200" />
          <button className="grid h-10 w-10 place-items-center text-gray-600 hover:text-royal" onClick={() => map?.zoomOut({ duration: 250 })} data-tip="Zoom out" data-tip-side="left" aria-label="Zoom out"><Icon name="minus" /></button>
        </div>
        <button className={btn} onClick={locate} data-tip="My location" data-tip-side="left" aria-label="My location"><Icon name="locate" /></button>
        <button className={btn} onClick={() => home()} data-tip="Home view" data-tip-side="left" aria-label="Home view"><Icon name="home" /></button>
        <button className={btn} onClick={toggleFull} data-tip={full ? 'Exit full screen' : 'Full screen'} data-tip-side="left" aria-label="Full screen"><Icon name={full ? 'collapse' : 'fullscreen'} /></button>
      </div>

      {/* left drawing toolbar */}
      {toolsOn && (
        <div className="absolute left-3 top-3 z-20 flex flex-col gap-1 rounded-2xl bg-white p-1.5 shadow-ctrl ring-1 ring-black/5 transition-all" role="toolbar" aria-label="Map tools">
          {expanded && TOOLS.map((t) => (
            <button key={t.id} onClick={() => pickTool(t.id)} aria-pressed={tool === t.id} data-tip={`${t.label} (${t.key})`} data-tip-side="right" aria-label={t.label}
              className={`${tbtn} ${tool === t.id ? 'bg-green-50 text-green ring-1 ring-green/25' : 'text-gray-500 hover:bg-gray-100 hover:text-navy'}`}>
              <Icon name={t.icon} className="h-[18px] w-[18px]" />
            </button>
          ))}
          {expanded && <span className="mx-1.5 my-0.5 h-px bg-gray-200" />}
          {expanded && <button className={`${tbtn} text-gray-500 hover:bg-gray-100 hover:text-navy disabled:opacity-30`} disabled={!h.past.length} onClick={() => setH(undo)} data-tip="Undo (Ctrl Z)" data-tip-side="right" aria-label="Undo"><Icon name="undo" className="h-[18px] w-[18px]" /></button>}
          {expanded && <button className={`${tbtn} text-gray-500 hover:bg-gray-100 hover:text-navy disabled:opacity-30`} disabled={!h.future.length} onClick={() => setH(redo)} data-tip="Redo (Ctrl Y)" data-tip-side="right" aria-label="Redo"><Icon name="redo" className="h-[18px] w-[18px]" /></button>}
          <button className={`${tbtn} text-gray-500 hover:bg-gray-100 hover:text-navy`} onClick={() => setExpanded((x) => !x)} data-tip={expanded ? 'Collapse tools' : 'Map tools'} data-tip-side="right" aria-label={expanded ? 'Collapse tools' : 'Expand tools'} aria-expanded={expanded}>
            <Icon name={expanded ? 'collapse' : 'expand'} className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}

      {/* drawing hint */}
      {toolsOn && hint && (
        <div className="absolute left-1/2 top-3 z-20 flex max-w-[calc(100%-120px)] -translate-x-1/2 items-center gap-2 rounded-full bg-navy/95 py-1.5 pl-3.5 pr-1.5 text-xs text-white shadow-pop animate-fade-up">
          <span className="truncate">{hint}{draftInfo && <b className="ml-1.5 text-yellow">{draftInfo}</b>}</span>
          {drawing && draft.length > 0 && <button className="rounded-full bg-white/15 px-2.5 py-1 font-semibold hover:bg-white/25" onClick={cancel}>Cancel</button>}
          {drawing && draft.length >= (tool === 'area' ? 3 : 2) && <button className="rounded-full bg-yellow px-2.5 py-1 font-semibold text-ink hover:bg-yellow-600" onClick={finish}>Finish</button>}
          {tool === 'measure' && !draft.length && measures.length > 0 && <button className="rounded-full bg-white/15 px-2.5 py-1 font-semibold hover:bg-white/25" onClick={() => setMeasures([])}>Clear</button>}
        </div>
      )}

      {/* attribute editor for the selected drawing */}
      {selected && tool === 'select' && (
        <div className={`thin-scroll ${panelPos} z-20 max-h-[calc(100%-24px)] w-[min(300px,calc(100%-78px))] overflow-y-auto rounded-2xl bg-white p-3.5 shadow-pop ring-1 ring-black/5`}>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{selected.kind === 'text' ? 'Label' : selected.kind === 'polygon' ? 'Area' : 'Line'}</span>
            <span className="flex-1" />
            <button className="icon-btn h-8 w-8" onClick={removeSel} data-tip="Delete" aria-label="Delete drawing"><Icon name="trash" className="h-4 w-4" /></button>
            <button className="icon-btn h-8 w-8" onClick={() => setSel(null)} aria-label="Close"><Icon name="x" className="h-4 w-4" /></button>
          </div>
          <input className="input mb-2.5" value={selected.text ?? ''} placeholder={selected.kind === 'text' ? 'Label text' : 'Name (optional)'} autoFocus={selected.kind === 'text'}
            onChange={(e) => patchSel({ text: e.target.value.slice(0, 80) })} />
          <div className="mb-2 flex gap-1.5">{PALETTE.slice(0, 6).map((c) => (
            <button key={c} onClick={() => patchSel({ color: c })} aria-label={`Colour ${c}`} className={`h-6 w-6 rounded-full ring-2 ring-offset-1 transition ${selected.color === c ? 'ring-royal' : 'ring-transparent hover:ring-gray-300'}`} style={{ background: c }} />
          ))}</div>
          <div className="text-xs text-gray-500">{describe(selected)}</div>
        </div>
      )}

      {/* area select result */}
      {areaRes && tool === 'select' && !selected && !onArea && (
        <div className={`thin-scroll ${panelPos} z-20 max-h-[calc(100%-24px)] w-[min(320px,calc(100%-78px))] overflow-y-auto rounded-2xl bg-white p-3.5 shadow-pop ring-1 ring-black/5`}>
          <div className="mb-1 flex items-center"><div className="flex-1 text-sm font-semibold text-navy">Area selected</div><button className="icon-btn h-8 w-8" onClick={() => setAreaRes(null)} aria-label="Close"><Icon name="x" className="h-4 w-4" /></button></div>
          <div className="mb-2 text-xs text-gray-500">{fmtArea(measureArea(areaRes.ring))} · perimeter {fmtDist(perimeter(areaRes.ring))}</div>
          <div className="mb-2 flex gap-2"><span className="chip-blue">{areaRes.stations.length} station{areaRes.stations.length === 1 ? '' : 's'}</span><span className="chip-amber">{areaRes.incidents.length} incident{areaRes.incidents.length === 1 ? '' : 's'}</span></div>
          <div className="thin-scroll max-h-40 overflow-y-auto text-sm">
            {areaRes.incidents.map((i) => <button key={i.id} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-gray-50" onClick={() => props.onIncident?.(i.id)}><Icon name="siren" className="h-4 w-4 text-gray-400" /><span className="truncate">{i.ref} · {i.category}</span></button>)}
            {areaRes.stations.map((s) => <button key={s.id} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-gray-50" onClick={() => map?.flyTo({ center: [s.lng, s.lat], zoom: 15 })}><Icon name="station" className="h-4 w-4 text-gray-400" /><span className="truncate">{s.name}</span></button>)}
          </div>
        </div>
      )}
    </div>
  );
}

export default MapLibreMap;

function esc(s: unknown) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }

async function addStationMarkerImages(m: MlMap) {
  const colors = { verified: '#13174B', unverified: '#7E91FF' };
  const icons: Array<[string, 'elephant' | 'building', string]> = [
    ['station-elephant-v', 'elephant', colors.verified], ['station-elephant-u', 'elephant', colors.unverified],
    ['station-building-v', 'building', colors.verified], ['station-building-u', 'building', colors.unverified],
  ];
  await Promise.all(icons.map(([name, kind, color]) => new Promise<void>((resolve) => {
    if (m.hasImage(name)) { resolve(); return; }
    const glyphColor = color;
    const glyph = kind === 'elephant'
      ? `<path d="M10 36c0-11 8-19 19-19h5c10 0 17 7 17 17v2l6 5v7h-9v-8h-4v14h-9V43H28v11h-9V40h-4c-1 6-4 9-10 9v-9c3 0 5-2 5-4z" fill="${glyphColor}"/><path d="M23 23c-5 1-8 5-8 10 0 5 3 8 7 8 5 0 8-4 8-9 0-4-2-7-7-9z" fill="${glyphColor}"/><circle cx="38" cy="27" r="2" fill="#fff"/>`
      : `<path d="M10 51h44M16 49V27l16-11 16 11v22M27 49V35h10v14M22 29h2M42 29h2" fill="none" stroke="${glyphColor}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${glyph}</svg>`;
    const image = new Image();
    image.onload = () => { if (!m.hasImage(name)) m.addImage(name, image, { pixelRatio: 2 }); resolve(); };
    image.onerror = () => resolve();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  })));
}

function addLayers(m: MlMap) {
  const src = (id: string) => { if (!m.getSource(id)) m.addSource(id, { type: 'geojson', data: EMPTY }); };
  ['npf-aor', 'npf-stations', 'npf-incidents', 'npf-pick', 'npf-me', 'tk-features', 'tk-measure', 'tk-draft', 'tk-handles', 'tk-hits'].forEach(src);
  const L = (l: maplibregl.LayerSpecification) => { if (!m.getLayer(l.id)) m.addLayer(l); };
  L({ id: 'aor-fill', type: 'fill', source: 'npf-aor', paint: { 'fill-color': SOFT, 'fill-opacity': 0.1 } });
  L({ id: 'aor-line', type: 'line', source: 'npf-aor', paint: { 'line-color': ROYAL, 'line-width': 1.5, 'line-opacity': 0.7, 'line-dasharray': [3, 2] } });
  L({ id: 'tk-fill', type: 'fill', source: 'tk-features', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['==', ['get', 'sel'], 1], 0.22, 0.14] } });
  L({ id: 'tk-line', type: 'line', source: 'tk-features', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['==', ['get', 'sel'], 1], 4.5, 3] } });
  L({ id: 'tk-line-label', type: 'symbol', source: 'tk-features', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['has', 'text']], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'text'], 'text-size': 12.5, 'text-font': FONT, 'text-offset': [0, -0.9] }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });
  L({ id: 'tk-poly-label', type: 'symbol', source: 'tk-features', filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['has', 'text']], layout: { 'text-field': ['get', 'text'], 'text-size': 12.5, 'text-font': FONT }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });
  L({ id: 'tk-text', type: 'symbol', source: 'tk-features', filter: ['==', ['get', 'tool'], 'text'], layout: { 'text-field': ['get', 'text'], 'text-size': 15, 'text-font': FONT, 'text-allow-overlap': true }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#fff', 'text-halo-width': 2.4 } });
  L({ id: 'tk-draft-fill', type: 'fill', source: 'tk-draft', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': SOFT, 'fill-opacity': 0.14 } });
  L({ id: 'tk-draft-line', type: 'line', source: 'tk-draft', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ROYAL, 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
  L({ id: 'tk-draft-pt', type: 'circle', source: 'tk-draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4.5, 'circle-color': '#fff', 'circle-stroke-color': ROYAL, 'circle-stroke-width': 2 } });
  L({ id: 'tk-measure-line', type: 'line', source: 'tk-measure', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': NAVY, 'line-width': 2, 'line-dasharray': [3, 3] } });
  L({ id: 'tk-measure-pt', type: 'circle', source: 'tk-measure', filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'label']]], paint: { 'circle-radius': 3.5, 'circle-color': NAVY, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  L({ id: 'tk-measure-label', type: 'symbol', source: 'tk-measure', filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'label']], layout: { 'text-field': ['get', 'label'], 'text-size': 12.5, 'text-offset': [0, -1.3], 'text-font': FONT, 'text-allow-overlap': true }, paint: { 'text-color': NAVY, 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
  L({ id: 'tk-hits', type: 'circle', source: 'tk-hits', paint: { 'circle-radius': 15, 'circle-color': YELLOW, 'circle-opacity': 0.35, 'circle-stroke-color': '#D9D900', 'circle-stroke-width': 2 } });
  L({ id: 'npf-stations', type: 'circle', source: 'npf-stations', filter: ['==', ['get', 'markerStyle'], 'circle'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 5, 13, 8.5], 'circle-color': ['case', ['==', ['get', 'verified'], 1], NAVY, SOFT], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
  L({ id: 'npf-stations-icons', type: 'symbol', source: 'npf-stations', filter: ['in', ['get', 'markerStyle'], ['literal', ['elephant', 'building']]], layout: { 'icon-image': ['case', ['==', ['get', 'markerStyle'], 'elephant'], ['case', ['==', ['get', 'verified'], 1], 'station-elephant-v', 'station-elephant-u'], ['case', ['==', ['get', 'verified'], 1], 'station-building-v', 'station-building-u']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 6, 0.68, 13, 0.92], 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: { 'icon-opacity': 1 } });
  L({ id: 'npf-stations-label', type: 'symbol', source: 'npf-stations', minzoom: 12, layout: { 'text-field': ['get', 'name'], 'text-size': 12, 'text-font': FONT, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': NAVY, 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });
  L({ id: 'inc-halo', type: 'circle', source: 'npf-incidents', filter: ['==', ['get', 'hot'], 1], paint: { 'circle-radius': 16, 'circle-color': YELLOW, 'circle-opacity': 0.35 } });
  L({ id: 'npf-incidents', type: 'circle', source: 'npf-incidents', paint: {
    'circle-radius': ['case', ['==', ['get', 'priority'], 'P1'], 10, 7.5],
    'circle-color': ['case', ['==', ['get', 'done'], 1], GREEN, ['in', ['get', 'priority'], ['literal', ['P1', 'P2']]], YELLOW, SOFT],
    'circle-stroke-color': NAVY, 'circle-stroke-width': 3 } });
  L({ id: 'npf-pick', type: 'circle', source: 'npf-pick', paint: { 'circle-radius': 9, 'circle-color': GREEN, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
  L({ id: 'npf-me', type: 'circle', source: 'npf-me', paint: { 'circle-radius': 7, 'circle-color': '#2F6BFF', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
  L({ id: 'tk-handle-mid', type: 'circle', source: 'tk-handles', filter: ['==', ['get', 'mid'], 1], paint: { 'circle-radius': 4, 'circle-color': ROYAL, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5, 'circle-opacity': 0.85 } });
  L({ id: 'tk-handle', type: 'circle', source: 'tk-handles', filter: ['==', ['get', 'mid'], 0], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': ROYAL, 'circle-stroke-width': 2 } });
}
