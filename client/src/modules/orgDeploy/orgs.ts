import type { Org } from '@/lib/types';

export const isConnected = (org: Org) => !org.connectedStatus || org.connectedStatus.toLowerCase() === 'connected';
