// The screens and their URLs. Each area is one screen with tabs (`?v=…`); see app/areas.ts.
import { Navigate, Route, Routes } from 'react-router'

import { Shell } from './app/Shell'
import { AgendaPage } from './features/agenda/AgendaPage'
import { FinancePage } from './features/finance/FinancePage'
import { MealsPage } from './features/meals/MealsPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { TodayPage } from './features/today/TodayPage'
import { TrainingPage } from './features/training/TrainingPage'

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<TodayPage />} />
        <Route path="agenda" element={<AgendaPage />} />
        <Route path="deporte" element={<TrainingPage />} />
        <Route path="comida" element={<MealsPage />} />
        <Route path="dinero" element={<FinancePage />} />
        <Route path="ajustes" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
