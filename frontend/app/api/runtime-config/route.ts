/** Runtime (not build-time) public settings, so Coolify env changes need no rebuild. */
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({
    wsUrl: process.env.PUBLIC_API_URL || '',
    tileUrl: process.env.MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    tileAttribution: process.env.MAP_TILE_ATTRIBUTION || '&copy; OpenStreetMap contributors',
    mapCenter: [parseFloat(process.env.MAP_CENTER_LAT || '9.0579'), parseFloat(process.env.MAP_CENTER_LNG || '7.4951')],
    mapZoom: parseInt(process.env.MAP_ZOOM || '12', 10),
  }, { headers: { 'cache-control': 'no-store' } });
}
