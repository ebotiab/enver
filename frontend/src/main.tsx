import '@fontsource-variable/atkinson-hyperlegible-next'
import '@fontsource-variable/bricolage-grotesque'
import { QueryClientProvider } from '@tanstack/react-query'
import { Analytics } from '@vercel/analytics/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'

import { queryClient } from './api/client'
import { App } from './App'
import { ErrorBoundary } from './app/ErrorBoundary'
import './index.css'
import { registerServiceWorker } from './offline/register'
import { RequireSignIn } from './RequireSignIn'
import { startTelemetry } from './telemetry'

startTelemetry()
registerServiceWorker()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* Sign-in until someone is signed in, then the app (src/RequireSignIn.tsx). */}
      <RequireSignIn>
        <ErrorBoundary>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ErrorBoundary>
      </RequireSignIn>
    </QueryClientProvider>
    {/* Vercel Web Analytics: no cookies; it only counts on Vercel and does nothing locally. */}
    <Analytics />
  </StrictMode>,
)
