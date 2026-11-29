/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { getAuth } from '@/lib/auth/adapters.server';
import type { Route } from './+types/auth.callback';

export function loader({ request }: Route.LoaderArgs) {
  return getAuth().callback(request);
}
