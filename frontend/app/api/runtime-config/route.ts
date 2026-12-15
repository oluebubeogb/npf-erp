/** Runtime (not build-time) public settings, so Coolify env changes need no rebuild. */
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({
    mapProvider: process.env.MAP_PROVIDER === 'google' && process.env.GOOGLE_MAPS_API_KEY ? 'google' : 'maplibre',
    googleMapsApiKey: process.env.MAP_PROVIDER === 'google' ? process.env.GOOGLE_MAPS_API_KEY || '' : '',
    wsUrl: process.env.PUBLIC_API_URL || '',
    styleUrl: process.env.MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty',
    tileUrl: process.env.MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    mapCenter: [parseFloat(process.env.MAP_CENTER_LAT || '9.0579'), parseFloat(process.env.MAP_CENTER_LNG || '7.4951')],
    mapZoom: parseInt(process.env.MAP_ZOOM || '12', 10),
  }, { headers: { 'cache-control': 'no-store' } });
}
