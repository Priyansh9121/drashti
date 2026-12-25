import type { DeviceOp } from '../../../shared/phones/network-api';

/*
 * The API's requests for files between Drashti and a phone (Session 54, D3 and D4). Since alpha.23 every one is refused
 * to a phone in the phone rule's words (shared/phones/phone-rule.ts), before its body is read, and a Stage device never had
 * them: they stay listed so that a page or a script of before hears why, and not that there is no such request.
 */

/** An upload's id, as an earlier Drashti gave them (a UUID). */
const UPLOAD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

interface UploadRoute {
  method: 'GET' | 'POST';
  path: string;
  op: DeviceOp;
  args?: (body: Record<string, unknown>, params: Record<string, string>) => unknown;
  param?: RegExp;
}

export const UPLOAD_ROUTES: readonly UploadRoute[] = [
  { method: 'GET', path: '/api/v1/shared', op: 'shared' },
  {
    method: 'GET',
    path: '/api/v1/shared/:id/items',
    op: 'shared.items',
    args: (_b, p) => ({ playlistId: p['id'] }),
  },
  { method: 'GET', path: '/api/v1/uploads', op: 'uploads' },
  { method: 'POST', path: '/api/v1/uploads', op: 'upload' },
  { method: 'GET', path: '/api/v1/uploads/:id', op: 'upload.status', param: UPLOAD_ID_PATTERN },
  { method: 'POST', path: '/api/v1/uploads/:id/piece', op: 'upload.piece', param: UPLOAD_ID_PATTERN },
  { method: 'POST', path: '/api/v1/uploads/:id/cancel', op: 'upload.cancel', param: UPLOAD_ID_PATTERN },
];
