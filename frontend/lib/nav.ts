import type { Role } from './api';

export interface NavItem { href: string; label: string; icon: string; roles?: Role[]; keywords: string; mobile?: boolean; group: 'Operations' | 'Organisation' | 'Oversight' | 'Account' }
const OPS: Role[] = ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'DISPATCHER', 'OFFICER', 'AUDITOR'];

export const NAV: NavItem[] = [
  { href: '/', label: 'Overview', icon: 'overview', keywords: 'dashboard home summary today stats', mobile: true, group: 'Operations' },
  { href: '/incidents', label: 'Incidents', icon: 'siren', roles: OPS, keywords: 'alerts emergencies cases reports dispatch board new alert', mobile: true, group: 'Operations' },
  { href: '/map', label: 'Map', icon: 'map', keywords: 'gis location gps live map cistech', mobile: true, group: 'Operations' },
  { href: '/notifications', label: 'Alerts', icon: 'bell', keywords: 'notifications inbox messages bell unread', group: 'Operations' },
  { href: '/stations', label: 'Stations', icon: 'station', keywords: 'divisions police posts precincts registry gps aor', group: 'Organisation' },
  { href: '/personnel', label: 'Personnel', icon: 'officers', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'DISPATCHER', 'AUDITOR'], keywords: 'officers cops staff men force number rank next of kin', group: 'Organisation' },
  { href: '/rosters', label: 'Duty rosters', icon: 'calendar', keywords: 'shifts on duty schedule roster', group: 'Organisation' },
  { href: '/hierarchy', label: 'Hierarchy', icon: 'hierarchy', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'AUDITOR'], keywords: 'zones commands area commands structure org chart formations', group: 'Organisation' },
  { href: '/users', label: 'Users', icon: 'usercog', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'AUDITOR'], keywords: 'accounts logins access roles lock unlock', group: 'Organisation' },
  { href: '/escalation', label: 'Escalation', icon: 'escalation', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'AUDITOR'], keywords: 'timers escalate overdue chain of command rules', group: 'Oversight' },
  { href: '/platform', label: 'Platform access', icon: 'shield', roles: ['SUPER_ADMIN', 'AUDITOR'], keywords: 'mode direct audited zone entry super admin map attribution settings', group: 'Oversight' },
  { href: '/integrations', label: 'Partner integrations', icon: 'shield', roles: ['SUPER_ADMIN'], keywords: 'external platform api incidents partner credentials token integration', group: 'Oversight' },
  { href: '/audit', label: 'Audit log', icon: 'audit', roles: ['SUPER_ADMIN', 'AUDITOR', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'], keywords: 'logs trail history tamper verify chain', group: 'Oversight' },
  { href: '/security', label: 'Security', icon: 'lock', keywords: '2fa two factor two-step authenticator otp recovery codes backup codes password settings', group: 'Account' },
  { href: '/session', label: 'My device', icon: 'device', keywords: 'session device phone signed in one device', group: 'Account' },
  { href: '/docs', label: 'User guide', icon: 'book', keywords: 'docs documentation help guide manual how to faq support', group: 'Account' },
];

export const visibleNav = (role: Role) => NAV.filter((n) => !n.roles || n.roles.includes(role));
