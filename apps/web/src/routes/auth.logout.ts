/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { redirect } from 'react-router';
import { getAuth } from '@/lib/auth/adapters.server';
import type { Route } from './+types/auth.logout';

/** POST only, so a link or image can't sign someone out. */
export function action({ request }: Route.ActionArgs) {
  return getAuth().logout(request);
}
export const loader = () => redirect('/');
