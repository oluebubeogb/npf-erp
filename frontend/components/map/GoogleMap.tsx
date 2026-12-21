'use client';

import { useEffect, useRef, useState } from 'react';
import type { MapProps } from './CisMap';
import type { RuntimeConfig } from '@/lib/api';
import { MapMarkerStyleControl } from './MapMarkerStyleControl';
import type { StationMarkerStyle } from './CisMap';

declare global { interface Window { google?: any } }

let googleReady: Promise<void> | null = null;
function loadGoogleMaps(key: string): Promise<void> {
  if (window.google?.maps) return Promise.resolve();
  if (!googleReady) googleReady = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps]');
    if (existing) { existing.addEventListener('load', () => resolve(), { once: true }); existing.addEventListener('error', () => reject(new Error('Google Maps failed to load')), { once: true }); return; }
    const script = document.createElement('script');
    script.dataset.googleMaps = 'true';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly`;
    script.async = true; script.defer = true;
    script.onload = () => resolve(); script.onerror = () => reject(new Error('Google Maps failed to load. Check the API key and Maps JavaScript API settings.'));
    document.head.appendChild(script);
  });
  return googleReady;
}

/** Google Maps renderer for operational overlays and editable area boundaries. */
export default function GoogleMap({ props, config }: { props: MapProps; config: RuntimeConfig }) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markers = useRef<any[]>([]);
  const areaPolygon = useRef<any>(null);
  const [error, setError] = useState('');
  const [mapReady, setMapReady] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const drawPoints = useRef<Array<{ lat: number; lng: number }>>([]);

  useEffect(() => {
    let disposed = false;
    loadGoogleMaps(config.googleMapsApiKey || '').then(() => {
      if (disposed || !host.current) return;
      const g = window.google.maps;
      const map = new g.Map(host.current, { center: { lat: config.mapCenter[0], lng: config.mapCenter[1] }, zoom: config.mapZoom,
        mapTypeControl: true, streetViewControl: false, fullscreenControl: true, gestureHandling: 'greedy' });
      mapRef.current = map;
      setMapReady((n) => n + 1);
      map.addListener('click', (e: any) => {
        if (!e.latLng) return;
        const point = { lat: e.latLng.lat(), lng: e.latLng.lng() };
        if (props.onPick) { props.onPick(point); return; }
        if (drawing) {
          drawPoints.current.push(point);
          if (drawPoints.current.length >= 3) {
            props.onArea?.(drawPoints.current.map((p) => [p.lng, p.lat]));
            setDrawing(false); drawPoints.current = [];
          }
        }
      });
      if (props.initialArea?.length) {
        areaPolygon.current = new g.Polygon({ map, paths: props.initialArea.map(([lng, lat]) => ({ lat, lng })),
          editable: Boolean(props.onArea), fillColor: '#0E0E80', fillOpacity: 0.16, strokeColor: '#0E0E80', strokeWeight: 2 });
        if (props.onArea) {
          const save = () => props.onArea?.(areaPolygon.current.getPath().getArray().map((p: any) => [p.lng(), p.lat()]));
          g.event.addListener(areaPolygon.current.getPath(), 'set_at', save);
          g.event.addListener(areaPolygon.current.getPath(), 'insert_at', save);
          g.event.addListener(areaPolygon.current.getPath(), 'remove_at', save);
        }
      }
    }).catch((e) => { if (!disposed) setError(e.message || 'Unable to load Google Maps'); });
    return () => { disposed = true; markers.current.forEach((m) => m.setMap(null)); areaPolygon.current?.setMap(null); mapRef.current = null; };
  }, [config.googleMapsApiKey]);

  useEffect(() => {
    const map = mapRef.current; if (!map || !window.google) return;
    const g = window.google.maps;
    markers.current.forEach((m) => m.setMap(null)); markers.current = [];
    const bounds = new g.LatLngBounds(); let count = 0;
    const add = (position: { lat: number; lng: number }, title: string, color: string, onClick?: () => void, stationStyle?: StationMarkerStyle) => {
      const svg = stationStyle === 'elephant'
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M10 36c0-11 8-19 19-19h5c10 0 17 7 17 17v2l6 5v7h-9v-8h-4v14h-9V43H28v11h-9V40h-4c-1 6-4 9-10 9v-9c3 0 5-2 5-4z" fill="${color}"/><path d="M23 23c-5 1-8 5-8 10 0 5 3 8 7 8 5 0 8-4 8-9 0-4-2-7-7-9z" fill="${color}"/><circle cx="38" cy="27" r="2" fill="white"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M10 51h44M16 49V27l16-11 16 11v22M27 49V35h10v14M22 29h2M42 29h2" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      const icon = stationStyle && stationStyle !== 'circle'
        ? { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize: new g.Size(40, 40), anchor: new g.Point(20, 20) }
        : { path: g.SymbolPath.CIRCLE, scale: 8, fillColor: color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 };
      const marker = new g.Marker({ map, position, title, label: !stationStyle || stationStyle === 'circle' ? { text: title.slice(0, 1), color: '#fff' } : undefined, icon });
      if (onClick) marker.addListener('click', onClick);
      markers.current.push(marker); bounds.extend(position); count++;
    };
    props.stations?.forEach((s) => {
      const phone = s.operationsManagerPhone || s.dutyPhone || s.commandPhones;
      const contact = ` · Operations manager: ${s.operationsManagerName?.trim() || '--'} · ${phone || '--'}`;
      add({ lat: s.lat, lng: s.lng }, `${s.name}${contact}${s.verified ? '' : ' · GPS unverified'}`, s.verified ? '#13174B' : '#7E91FF', () => props.onStation?.(s.id), props.markerStyle ?? 'circle');
    });
    props.incidents?.filter((i) => i.lat != null && i.lng != null).forEach((i) => add({ lat: i.lat!, lng: i.lng! }, `${i.ref} · ${i.priority}`, i.priority === 'P1' ? '#13174B' : '#0E0E80', () => props.onIncident?.(i.id)));
    if (props.pick) add(props.pick, 'Selected location', '#FEA500');
    if (!props.focus && count) map.fitBounds(bounds, 48);
  }, [mapReady, props.stations, props.incidents, props.pick, props.markerStyle]);

  useEffect(() => { if (mapRef.current && props.focus) { mapRef.current.panTo({ lat: props.focus.lat, lng: props.focus.lng }); mapRef.current.setZoom(props.focus.zoom ?? 14); } }, [props.focus?.lat, props.focus?.lng, props.focus?.zoom]);

  return <div className={`cis-map relative w-full overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 ${props.className || ''}`} style={{ height: props.height ?? 420 }}>
    <div ref={host} className="h-full w-full" />
    <MapMarkerStyleControl value={props.markerStyle ?? 'circle'} onChange={props.onMarkerStyleChange} />
    {(props.onArea || props.tools) && <button type="button" className="absolute left-3 top-3 z-10 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-navy shadow" onClick={() => { drawPoints.current = []; setDrawing((v) => !v); }}>{drawing ? 'Cancel area' : props.onArea ? 'Draw area' : 'Select area'}</button>}
    {drawing && <div className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-white px-3 py-2 text-xs shadow">Click at least three corners to save the area</div>}
    {error && <div className="absolute inset-x-3 bottom-3 rounded-lg bg-white p-3 text-sm text-red-700 shadow">{error}</div>}
  </div>;
}
