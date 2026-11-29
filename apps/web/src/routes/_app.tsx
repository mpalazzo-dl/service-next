/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { Eye, X } from 'lucide-react';
import { Outlet, useRouteLoaderData } from 'react-router';
import { Assistant } from '@/components/assistant/assistant';
import { EnhancedChat } from '@/components/assistant/enhanced-chat';
import { Footer } from '@/components/app-shell/footer';
import { Header } from '@/components/app-shell/header';
import { useConfig } from '@/lib/config';

function PreviewBar() {
  const root = useRouteLoaderData('root') as { preview: boolean };
  if (!root?.preview) return null;
  return (
    <div className="bg-foreground text-background flex items-center justify-center gap-3 px-4 py-1.5 text-xs">
      <Eye className="size-3.5" />
      <span>Preview — showing draft content from Contentful</span>
      <a href="/resource/cf-preview/exit" className="inline-flex items-center gap-1 underline underline-offset-2">
        <X className="size-3" /> Exit
      </a>
    </div>
  );
}

export default function AppLayout() {
  const config = useConfig();
  return (
    <>
      <a href="#main" className="focus:bg-background sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:p-2">
        Skip to content
      </a>
      <PreviewBar />
      <Header />
      <main id="main">
        <Outlet />
      </main>
      <Footer />
      {config.chat ? <EnhancedChat config={config.chat} /> : config.features.assistant && <Assistant />}
    </>
  );
}
